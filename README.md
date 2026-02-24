# Telegram Claude Bridge

A lightweight bridge that connects Telegram Bot to a local Claude Code CLI, allowing you to remotely control Claude Code through Telegram messages.

## Architecture

```
Telegram App ←→ Telegram Bot API ←→ grammy Bot (local)
                                        ↓
                                   Claude Agent SDK
                                   query({ prompt, options })
                                        ↓
                                   Claude Code (local)
                                   Read/Write/Edit/Bash/Grep/...
```

## Features

- **Remote Claude Code control** — Send messages to your Telegram bot, Claude Code executes locally
- **Streaming replies** — Real-time progressive message updates as Claude works
- **Session persistence** — SQLite-backed session mapping, conversations survive restarts
- **Claude Code command mirroring** — Telegram commands mirror Claude Code's built-in `/` commands
- **Smart message chunking** — Handles Telegram's 4096 character limit with intelligent splitting
- **Auth whitelist** — Only specified Telegram user IDs can interact
- **No API key needed** — Uses Claude CLI's existing Max subscription OAuth session

## Prerequisites

- Node.js >= 22
- Claude Code CLI installed and authenticated (`claude` command available)
- A Telegram bot token (from [@BotFather](https://t.me/BotFather))

## Quick Start

```bash
# Install dependencies
npm install

# Create .env from template
cp .env.example .env

# Edit .env with your values:
#   TELEGRAM_BOT_TOKEN=your_bot_token
#   TELEGRAM_USER_ID=your_telegram_user_id
#   WORK_DIR=/path/to/default/workdir

# Start the bridge
npm start

# Or dev mode (auto-restart on file changes)
npm run dev
```

## Commands

Commands mirror Claude Code's built-in slash commands:

| Command | Claude Code Equiv | Description |
|---------|-------------------|-------------|
| `/clear` | `/clear` | Clear session, start fresh |
| `/compact [focus]` | `/compact` | Compact conversation context |
| `/cost` | `/cost` | Show token usage and cost |
| `/model <name>` | `/model` | Switch AI model |
| `/status` | `/status` | Show session info |
| `/resume <id>` | `/resume` | Resume a previous session |
| `/init` | `/init` | Initialize project CLAUDE.md |
| `/plan` | `/plan` | Enable plan mode for next message |
| `/help` | `/help` | Show help |
| `/workdir <path>` | *(bridge only)* | Change working directory |
| `/cancel` | *(Ctrl+C)* | Abort current execution |
| `!command` | `! bash` | Run bash command directly |

## Project Structure

```
src/
├── index.js            # Entry point, env validation, bot startup
├── bot.js              # grammy bot, command handlers, message routing
├── claude.js           # Claude Agent SDK wrapper, streaming, session resume
├── sessions.js         # SQLite session persistence
├── stream-reply.js     # Telegram streaming reply (progressive edit)
└── formatter.js        # Message chunking, status/cost/help formatting
```

## Authentication

This bridge does **not** require an Anthropic API key. It uses the `@anthropic-ai/claude-code` SDK which spawns the `claude` CLI as a subprocess, inheriting your existing Max subscription OAuth session. Make sure the bridge runs under the same OS user that has Claude CLI authenticated.

## License

MIT
