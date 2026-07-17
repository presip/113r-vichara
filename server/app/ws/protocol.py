"""
Message envelope + state machine shared by every client (TV, mobile,
web). Server is the single source of truth; clients just render whatever
state gets broadcast.

State machine:
    lobby -> question_active -> answers_locked -> reveal -> leaderboard
           -> (next question_active, or) -> finished
"""
from enum import Enum
from typing import Any

from pydantic import BaseModel


class GameStateName(str, Enum):
    LOBBY = "lobby"
    QUESTION_ACTIVE = "question_active"
    ANSWERS_LOCKED = "answers_locked"
    REVEAL = "reveal"
    LEADERBOARD = "leaderboard"
    FINISHED = "finished"


class ClientMessageType(str, Enum):
    JOIN = "join"                # {pin, nickname, token?}
    SUBMIT_ANSWER = "submit_answer"  # {option_index}
    HOST_START = "host_start"
    HOST_NEXT_QUESTION = "host_next_question"
    HOST_SKIP = "host_skip"
    HOST_END_GAME = "host_end_game"
    PING = "ping"


class ServerMessageType(str, Enum):
    LOBBY_UPDATE = "lobby_update"        # roster of joined players
    QUESTION = "question"                # question payload + duration
    ANSWER_RECEIVED = "answer_received"  # ack to the answering player only
    REVEAL = "reveal"                    # correct answer + distribution (broadcast)
    YOUR_RESULT = "your_result"          # this player's own correctness/points (unicast)
    LEADERBOARD = "leaderboard"          # ranked player scores (top N, broadcast)
    YOUR_STANDING = "your_standing"      # this player's own rank/score (unicast)
    FINAL_RESULTS = "final_results"
    ERROR = "error"
    PONG = "pong"


class WsMessage(BaseModel):
    type: str
    payload: dict[str, Any] = {}
