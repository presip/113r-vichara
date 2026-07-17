# Vichara Web App

Browser-based player/host client — the "no install needed" way to join a
game on the LAN, per `../docs/01-architecture.md`. Requires account login
(unlike the mobile/TV guest-nickname join), backed by the same
PostgreSQL-backed accounts as the host server.

**Status: functional.** Full guest join → lobby → play → reveal → leaderboard →
final-standings loop works end-to-end (`Play.tsx`), host account
login/registration and quiz bank creation work (`HostDashboard.tsx`), and a
public no-login "Present" big-screen view stands in for the not-yet-built TV
app. Still missing: editing/deleting existing quiz banks (create/list only),
and QR code rendering for share links (shown as plain URLs today).

## Setup

```
npm install
npm run dev
```
Only create a `.env` if you need `VITE_API_BASE_URL` (see comment in that file) —
not needed when using the dev proxy, which is the default.

Runs on `http://<your-lan-ip>:5173` (bound to all interfaces so other
devices on the LAN can reach it) and proxies `/api` and `/ws` to the host
server on port 8000 — run that first (see `../server/README.md`).

## Layout

```
src/
  main.tsx / App.tsx    Routing + AuthProvider wiring; RequireAuth/RequireHost/RequireAdmin guards
  state/AuthContext.tsx  Login/logout/register, JWT in localStorage, hydrates user via /api/auth/me
  lib/api.ts             REST client for the host server
  lib/ws.ts               WebSocket client for live gameplay
  lib/avatar.ts, colors.ts  DiceBear avatar generation (bundled/offline) + color palette
  components/ColorAvatarPicker.tsx  Shared color/avatar picker (Join + Register)
  components/Banner.tsx              App icon + wordmark, shown on every non-gameplay page (not Play/Present)
  pages/
    Login.tsx / Register.tsx  Account auth — self-registration always creates a plain player
    Join.tsx                    Guest PIN + nickname entry (no login), QR/URL deep-links here
    Lobby.tsx                    Waiting room, live roster, hands off to Play.tsx on game start
    Play.tsx                     In-game: question, options, timer, reveal, leaderboard, your rank
    Present.tsx                  Public, unauthenticated big-screen view (stands in for the TV app)
    HostDashboard.tsx            Quiz bank create/list + create-game + live host/presenter controls
    AdminPanel.tsx                Admin-only: list users, grant/revoke host access
```

## Next steps (not in this pass)

- Quiz bank edit/delete UI (server has no PUT/DELETE yet either).
- Actual QR code rendering for share links (currently plain URLs/text).
- Duplicate-nickname handling and a real reconnect/resume experience in `Play.tsx`/`Lobby.tsx`.
- Wire up logged-in (non-guest, non-host) player accounts once the server links them to a `GamePlayer`.
