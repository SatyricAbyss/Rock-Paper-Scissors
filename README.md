# Rock Paper Scissors / Arena

A complete Vite rewrite of the original 2022 browser game. No registration, external fonts, analytics or user database.

## Run locally

Requires Node.js 22.12+ (Node 24 LTS recommended).
    
    npm install
    npm run dev

Open the Vite URL (normally http://localhost:5173). To test multiplayer, open two separate browser tabs, click Find an opponent in both and submit moves. To test on other devices on your trusted LAN, use `npm run dev -- --host 0.0.0.0`.

## Production

    npm install
    npm run check
    npm start

`npm run check` runs tests then builds Vite. The Node service serves the compiled UI and WebSocket API on one port (default 3000). Set `PORT` to the platform's assigned port. Set `PUBLIC_ORIGIN` to the externally visible origin, e.g. https://rps.example.com, when behind a reverse proxy; otherwise the server validates the origin against the Host header. TLS and WebSocket upgrade support must be configured at the reverse proxy. `GET /api/health` is the health endpoint. Do not deploy the static dist directory alone if online mode is required.

Deploy as a single long-running Node instance. Anonymous matchmaking state lives in memory; no database or account is required. Restarts and disconnects end affected matches, and horizontal scaling requires shared matchmaking infrastructure. Matchmaking expires after five minutes, and rounds after 45 seconds. No player data is persisted server-side. The only browser storage used is an optional theme preference. Existing legacy scores are intentionally not imported; each match has independent scores.

## Game rules

First to five wins, draws tracked separately. Online players receive generated display names; no name or account input. Moves are immutable and the opponent's choice remains private until both players lock in. Both players must be ready before the next round starts. Computer mode uses unbiased random moves and does not require the game API once the frontend has loaded.

## Architecture

- `src/`: Vite UI, responsive Material Design-inspired styling and accessible game controls.
- `shared/game.js`: game rules shared by client and server.
- `server/lobby.js`: authoritative matchmaking, match state and round validation.
- `server/index.js`: Node HTTP/static serving and WebSocket transport, origin validation, payload/rate limits, heartbeat and expiry.
- `test/`: rules, matchmaking and real WebSocket integration coverage.

### Headless API

Connect to `/api/play` using WebSocket with the configured browser Origin. The server sends a `state` message with an anonymous name. Send JSON objects:
- `{"type":"queue"}` — enter matchmaking.
- `{"type":"leave"}` — leave queue or match.
- `{"type":"move","matchId":"...","round":1,"move":"rock"}` — lock a move.
- `{"type":"ready","matchId":"...","round":1}` — advance once both players are ready.

Snapshots contain status (idle, queued, match), the current player's perspective of scores, phase, round, deadline and match ID. Opponent moves are null until reveal; server rejects stale, invalid and duplicate moves. No client-supplied scores or identity are accepted.

Original source is preserved in Git history.
