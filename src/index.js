import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { initDb } from "./sessions.js";
import { createBot } from "./bot.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Validate required env vars
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!TELEGRAM_BOT_TOKEN) {
  console.error("Error: TELEGRAM_BOT_TOKEN is not set.");
  console.error("Create a .env file from .env.example and fill in your bot token.");
  process.exit(1);
}

const TELEGRAM_USER_ID = process.env.TELEGRAM_USER_ID;
if (!TELEGRAM_USER_ID) {
  console.warn("Warning: TELEGRAM_USER_ID is not set. Bot will accept messages from anyone!");
}

// Initialize SQLite database
const dbPath = join(dirname(__dirname), "sessions.db");
initDb(dbPath);
console.log("Database initialized:", dbPath);

// Create and start bot
const bot = createBot(TELEGRAM_BOT_TOKEN);

// Graceful shutdown
function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down...`);
  bot.stop();
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// Start polling
console.log("Starting Telegram Claude Bridge...");
console.log("Work directory:", process.env.WORK_DIR || "/root/ai-space");
console.log("Allowed users:", TELEGRAM_USER_ID || "(all)");

bot.start({
  onStart: (info) => {
    console.log(`Bot started: @${info.username} (${info.id})`);
    console.log("Waiting for messages...");
  },
});
