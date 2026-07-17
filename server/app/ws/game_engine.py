"""
Game state machine: owns transitions between lobby / question_active /
answers_locked / reveal / leaderboard / finished for a single game
session, plus the scoring rule.

Each engine creates its own short-lived DB sessions per operation rather
than borrowing one from whichever WebSocket connection triggered a call —
that's what lets the auto-lock timer (a background asyncio task with no
associated request) persist results on its own.
"""
import asyncio
from datetime import datetime, timezone

from sqlmodel import select

from app.database import async_session_factory
from app.models.game import GamePlayer, GameSession, GameStatus, PlayerAnswer
from app.models.quiz import Question
from app.ws.connection_manager import manager
from app.ws.protocol import GameStateName, ServerMessageType, WsMessage


class GameEngine:
    """One instance per live GameSession, kept in `active_games` below."""

    def __init__(self, game_id: int) -> None:
        self.game_id = game_id
        self.state = GameStateName.LOBBY
        self.questions: list[Question] = []
        self.current_question_index = -1
        self.question_started_at: datetime | None = None
        # connection_id -> game_player_id, populated by the WS router as
        # players connect/disconnect (guests only have a connection_id,
        # not a stable identity across reconnects — good enough for now).
        self.connection_to_player: dict[str, int] = {}
        # question_id -> {game_player_id: (option_index, response_time_ms)}
        self.answers: dict[int, dict[int, tuple[int, int]]] = {}
        self._lock_task: asyncio.Task | None = None

    async def start(self) -> None:
        """Host-triggered: lobby -> question_active for question 0."""
        if self.state != GameStateName.LOBBY:
            raise ValueError("Game has already started")

        async with async_session_factory() as session:
            game = await session.get(GameSession, self.game_id)
            if game is None:
                raise ValueError("Game not found")

            result = await session.exec(
                select(Question)
                .where(Question.quiz_bank_id == game.quiz_bank_id)
                .order_by(Question.order_index)
            )
            self.questions = list(result.all())
            if not self.questions:
                raise ValueError("This quiz bank has no questions yet")

            game.status = GameStatus.QUESTION_ACTIVE
            game.current_question_index = 0
            session.add(game)
            await session.commit()

        self.current_question_index = 0
        await self._broadcast_question()

    async def next_question(self) -> None:
        """Advance to the next question, or finish the game if none left."""
        if self.current_question_index + 1 >= len(self.questions):
            await self._finish_game()
            return

        self.current_question_index += 1
        async with async_session_factory() as session:
            game = await session.get(GameSession, self.game_id)
            if game is not None:
                game.status = GameStatus.QUESTION_ACTIVE
                game.current_question_index = self.current_question_index
                session.add(game)
                await session.commit()

        await self._broadcast_question()

    async def end_game(self) -> None:
        """Host-triggered early end, regardless of questions remaining."""
        await self._finish_game()

    async def receive_answer(self, connection_id: str, option_index: int | None) -> None:
        """
        Record a player's answer with a server-side timestamp. Ignore if
        the player already answered this question or if answers are locked.
        """
        if self.state != GameStateName.QUESTION_ACTIVE:
            raise PermissionError("Answers aren't open right now")
        if option_index is None:
            raise ValueError("Missing option_index")

        game_player_id = self.connection_to_player.get(connection_id)
        if game_player_id is None:
            raise PermissionError("Not recognized as a joined player")

        question = self.questions[self.current_question_index]
        answers_for_q = self.answers.setdefault(question.id, {})
        if game_player_id in answers_for_q:
            return  # already answered this question — no changing it

        assert self.question_started_at is not None
        response_time_ms = int(
            (datetime.now(timezone.utc) - self.question_started_at).total_seconds() * 1000
        )
        answers_for_q[game_player_id] = (option_index, response_time_ms)

        await manager.send_to(
            self.game_id, connection_id, WsMessage(type=ServerMessageType.ANSWER_RECEIVED)
        )

        # Kahoot-style early lock: once every connected player has answered,
        # don't make everyone wait out the rest of the timer.
        if self.connection_to_player and len(answers_for_q) >= len(self.connection_to_player):
            await self.lock_answers_and_reveal()

    async def lock_answers_and_reveal(self) -> None:
        """
        Timer expired (or everyone answered): compute correctness + points,
        broadcast REVEAL, per-player YOUR_RESULT, then LEADERBOARD.
        """
        if self.state != GameStateName.QUESTION_ACTIVE:
            return  # already locked (e.g. timer fired after early lock)

        # Only cancel the auto-lock timer if THIS call isn't running inside
        # that very timer task — when the timer legitimately expires, it
        # calls this method directly, so self._lock_task IS the currently
        # running task. Cancelling your own running task schedules a
        # CancelledError at the next `await`, which silently aborted this
        # entire method (no DB write, no broadcasts, state stuck forever
        # at ANSWERS_LOCKED) any time nobody answered before time ran out.
        if self._lock_task is not None and self._lock_task is not asyncio.current_task():
            self._lock_task.cancel()
        self._lock_task = None

        self.state = GameStateName.ANSWERS_LOCKED
        question = self.questions[self.current_question_index]
        answers_for_q = self.answers.get(question.id, {})
        distribution = [0] * len(question.options)
        per_player_result: dict[int, dict] = {}

        async with async_session_factory() as session:
            for game_player_id, (option_index, response_time_ms) in answers_for_q.items():
                is_correct = option_index == question.correct_option_index
                points = self.score_for_answer(
                    is_correct, response_time_ms, question.time_limit_seconds * 1000
                )
                if 0 <= option_index < len(distribution):
                    distribution[option_index] += 1

                player = await session.get(GamePlayer, game_player_id)
                new_total = player.total_score + points if player else points
                if player is not None:
                    player.total_score = new_total
                    session.add(player)

                session.add(
                    PlayerAnswer(
                        game_session_id=self.game_id,
                        game_player_id=game_player_id,
                        question_id=question.id,
                        selected_option_index=option_index,
                        is_correct=is_correct,
                        response_time_ms=response_time_ms,
                        points_awarded=points,
                    )
                )
                per_player_result[game_player_id] = {
                    "is_correct": is_correct,
                    "points_awarded": points,
                    "total_score": new_total,
                }

            game = await session.get(GameSession, self.game_id)
            if game is not None:
                game.status = GameStatus.REVEAL
                session.add(game)
            await session.commit()

        self.state = GameStateName.REVEAL
        await manager.broadcast(
            self.game_id,
            WsMessage(
                type=ServerMessageType.REVEAL,
                payload={
                    "correct_option_index": question.correct_option_index,
                    "distribution": distribution,
                },
            ),
        )

        # Players who didn't answer at all still get a (0-point) result.
        for connection_id, game_player_id in list(self.connection_to_player.items()):
            result = per_player_result.get(
                game_player_id, {"is_correct": False, "points_awarded": 0, "total_score": None}
            )
            await manager.send_to(
                self.game_id,
                connection_id,
                WsMessage(type=ServerMessageType.YOUR_RESULT, payload=result),
            )

        await self._broadcast_leaderboard()

    def _question_payload(self) -> dict:
        question = self.questions[self.current_question_index]
        return {
            "question_index": self.current_question_index,
            "total_questions": len(self.questions),
            "text": question.text,
            "options": question.options,
            "time_limit_seconds": question.time_limit_seconds,
            "image_url": question.image_url,
        }

    async def send_catch_up(self, connection_id: str) -> None:
        """
        Bring a newly-(re)connected client up to speed on already-live
        state. Needed because e.g. the web app's Lobby page hands off to a
        brand new Play page (a fresh WebSocket connection) right as a
        question goes live — that connection would otherwise never see
        the QUESTION broadcast that already fired on the old one.
        TODO: only covers QUESTION_ACTIVE; a refresh during REVEAL/
        LEADERBOARD still won't catch up until the next question.
        """
        if self.state == GameStateName.QUESTION_ACTIVE and self.questions:
            await manager.send_to(
                self.game_id,
                connection_id,
                WsMessage(type=ServerMessageType.QUESTION, payload=self._question_payload()),
            )

    async def _broadcast_question(self) -> None:
        question = self.questions[self.current_question_index]
        self.question_started_at = datetime.now(timezone.utc)
        self.answers[question.id] = {}
        self.state = GameStateName.QUESTION_ACTIVE

        await manager.broadcast(
            self.game_id,
            WsMessage(type=ServerMessageType.QUESTION, payload=self._question_payload()),
        )

        if self._lock_task is not None:
            self._lock_task.cancel()
        self._lock_task = asyncio.create_task(self._auto_lock(question.time_limit_seconds))

    async def _auto_lock(self, delay_seconds: int) -> None:
        try:
            await asyncio.sleep(delay_seconds)
            await self.lock_answers_and_reveal()
        except asyncio.CancelledError:
            pass

    async def _broadcast_leaderboard(self) -> None:
        self.state = GameStateName.LEADERBOARD
        async with async_session_factory() as session:
            result = await session.exec(
                select(GamePlayer)
                .where(GamePlayer.game_session_id == self.game_id)
                .order_by(GamePlayer.total_score.desc())
            )
            players = list(result.all())

        leaderboard = [
            {"nickname": p.nickname, "score": p.total_score, "color": p.color, "avatar_seed": p.avatar_seed}
            for p in players[:5]
        ]
        await manager.broadcast(
            self.game_id,
            WsMessage(type=ServerMessageType.LEADERBOARD, payload={"leaderboard": leaderboard}),
        )

        # The broadcast above only carries the top 5 — every player still
        # needs their OWN rank/score even if they're not on it, so unicast
        # that separately rather than trying to cram everyone into one
        # broadcast payload.
        total_players = len(players)
        for rank, player in enumerate(players, start=1):
            connection_id = self._connection_for_player(player.id)
            if connection_id is None:
                continue
            await manager.send_to(
                self.game_id,
                connection_id,
                WsMessage(
                    type=ServerMessageType.YOUR_STANDING,
                    payload={
                        "rank": rank,
                        "total_score": player.total_score,
                        "total_players": total_players,
                    },
                ),
            )

    def _connection_for_player(self, game_player_id: int) -> str | None:
        for connection_id, pid in self.connection_to_player.items():
            if pid == game_player_id:
                return connection_id
        return None

    async def _finish_game(self) -> None:
        if self._lock_task is not None:
            self._lock_task.cancel()
            self._lock_task = None

        self.state = GameStateName.FINISHED
        async with async_session_factory() as session:
            game = await session.get(GameSession, self.game_id)
            if game is not None:
                game.status = GameStatus.FINISHED
                game.finished_at = datetime.now(timezone.utc)
                session.add(game)

            result = await session.exec(
                select(GamePlayer)
                .where(GamePlayer.game_session_id == self.game_id)
                .order_by(GamePlayer.total_score.desc())
            )
            players = list(result.all())
            await session.commit()

        standings = [
            {"nickname": p.nickname, "score": p.total_score, "color": p.color, "avatar_seed": p.avatar_seed}
            for p in players
        ]
        await manager.broadcast(
            self.game_id,
            WsMessage(type=ServerMessageType.FINAL_RESULTS, payload={"standings": standings}),
        )

        total_players = len(players)
        for rank, player in enumerate(players, start=1):
            connection_id = self._connection_for_player(player.id)
            if connection_id is None:
                continue
            await manager.send_to(
                self.game_id,
                connection_id,
                WsMessage(
                    type=ServerMessageType.YOUR_STANDING,
                    payload={
                        "rank": rank,
                        "total_score": player.total_score,
                        "total_players": total_players,
                    },
                ),
            )

    @staticmethod
    def score_for_answer(is_correct: bool, response_time_ms: int, time_limit_ms: int) -> int:
        """
        Kahoot-style scoring: fixed max per question, decaying by how much
        of the time window was used. Placeholder formula — tune in a later
        pass along with any streak-bonus rule.
        """
        if not is_correct:
            return 0
        base_points = 1000
        speed_fraction = max(0.0, 1 - (response_time_ms / time_limit_ms))
        return int(base_points * (0.5 + 0.5 * speed_fraction))


# game_id -> GameEngine, for whichever games are currently live on this
# process. TODO: same multi-worker caveat as ConnectionManager.
active_games: dict[int, GameEngine] = {}
