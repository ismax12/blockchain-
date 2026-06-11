# Telegram Bot

The Telegram bot is a thin interface over the same backend REST API used
by the web frontend. It does not read contracts or RAG chunks directly.

## Wallet Linking

Each Telegram user links a wallet once:

1. In Telegram, send `/link`.
2. The bot creates a short-lived one-time code and replies with a local URL:
   `http://localhost:3000/telegram-link.html?code=<code>`.
3. Open the page, connect MetaMask, and sign:
   `Link Telegram account to wallet <address> for Decentralised Academic Assistant. Code: <code>`
4. The backend recovers the signer with viem, verifies it matches the
   submitted wallet address, consumes the code, and stores:
   `user:<telegram user id> -> walletAddress`.
5. Later bot commands mint a normal backend session token for that linked
   wallet and call `/api/announcements` or `/api/chat` with `Bearer <token>`.

Links are stored in memory and persisted locally at
`backend/data/telegram-links.json`. The `backend/data/` directory is ignored
by git.

## Configuration

Add these to `backend/.env`:

```env
BOT_TOKEN=123456789:ABCdef-replace-with-yours
TELEGRAM_BOT_SECRET=replace-with-a-long-random-string
TELEGRAM_API_BASE=http://127.0.0.1:3001
TELEGRAM_LINK_BASE_URL=http://localhost:3000/telegram-link.html
```

Serve the frontend at `http://localhost:3000` or adjust
`TELEGRAM_LINK_BASE_URL` to wherever `frontend/telegram-link.html` is served.

The old demo fallback remains available:

```env
TELEGRAM_DEMO_MODE=true
TELEGRAM_DEMO_SECRET=replace-with-a-long-random-string
TELEGRAM_DEMO_ADDRESS=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
```

Normal linked mode does not require `TELEGRAM_DEMO_ADDRESS`.

## Commands

| Command | Behavior |
|---|---|
| `/start` | Intro and link prompt |
| `/help` | Command list |
| `/link` | Create a one-time wallet-link URL |
| `/whoami` | Show linked wallet, role, and group |
| `/unlink` | Remove this Telegram user's linked wallet |
| `/status` | Backend health plus linked identity |
| `/announcements` | Calls `GET /api/announcements` as the linked wallet |
| `/chat <question>` | Calls `POST /api/chat` as the linked wallet |

If `/announcements` or `/chat` is used before linking, the bot asks the user
to run `/link` first.

## Permission Flow

For `/chat when is the final exam?`:

1. Bot calls `POST /api/auth/telegram-linked-session` with
   `x-telegram-bot-secret` and `telegramId`.
2. Backend looks up the linked wallet.
3. Backend reads role and group from `RoleManager`.
4. Backend creates a normal session token.
5. Bot calls `POST /api/chat` with that bearer token.
6. The existing backend permission filter decides which chunks are visible.

So a linked studentA wallet sees GROUP_A announcements, while a linked
studentB wallet sees GROUP_B plus broadcast only. No `.env` switching or bot
restart is needed.
