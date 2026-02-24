import { Bot } from "grammy";
import { runClaude } from "./claude.js";
import {
  getSession,
  saveSession,
  updateSessionId,
  updateWorkDir,
  updateModel,
  addUsage,
  resetSession,
} from "./sessions.js";
import { formatStatus, formatCost, formatHelp } from "./formatter.js";
import { StreamReply } from "./stream-reply.js";

// Per-user state: active abort controllers and processing locks
const activeJobs = new Map(); // userId → { abortController, processing }

/**
 * Create and configure the Telegram bot.
 */
export function createBot(token) {
  const bot = new Bot(token);
  const allowedUsers = (process.env.TELEGRAM_USER_ID || "")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter(Boolean);

  // --- Auth middleware ---
  bot.use(async (ctx, next) => {
    const userId = ctx.from?.id;
    if (allowedUsers.length > 0 && !allowedUsers.includes(userId)) {
      await ctx.reply("Unauthorized. Your user ID is not in the allowlist.");
      return;
    }
    await next();
  });

  // --- /help ---
  bot.command("help", async (ctx) => {
    await ctx.reply(formatHelp(), { parse_mode: "MarkdownV2" });
  });

  bot.command("start", async (ctx) => {
    await ctx.reply(formatHelp(), { parse_mode: "MarkdownV2" });
  });

  // --- /clear ---
  bot.command("clear", async (ctx) => {
    const userId = ctx.from.id;
    resetSession(userId);
    await ctx.reply("Session cleared. Next message starts a fresh conversation.");
  });

  // --- /status ---
  bot.command("status", async (ctx) => {
    const session = getSession(ctx.from.id);
    await ctx.reply(formatStatus(session), { parse_mode: "Markdown" });
  });

  // --- /cost ---
  bot.command("cost", async (ctx) => {
    const session = getSession(ctx.from.id);
    await ctx.reply(formatCost(session));
  });

  // --- /model <name> ---
  bot.command("model", async (ctx) => {
    const modelName = ctx.match?.trim();
    if (!modelName) {
      const session = getSession(ctx.from.id);
      await ctx.reply(`Current model: \`${session?.model || "default"}\`\n\nUsage: /model <name>\nExample: /model claude-sonnet-4-5-20250514`, { parse_mode: "Markdown" });
      return;
    }
    const userId = ctx.from.id;
    const session = getSession(userId);
    if (!session) {
      saveSession(userId, null, process.env.WORK_DIR);
    }
    updateModel(userId, modelName);
    await ctx.reply(`Model switched to: \`${modelName}\``, { parse_mode: "Markdown" });
  });

  // --- /workdir <path> ---
  bot.command("workdir", async (ctx) => {
    const newDir = ctx.match?.trim();
    if (!newDir) {
      const session = getSession(ctx.from.id);
      await ctx.reply(`Current work dir: \`${session?.work_dir || process.env.WORK_DIR || "/root/ai-space"}\`\n\nUsage: /workdir /path/to/dir`, { parse_mode: "Markdown" });
      return;
    }
    const userId = ctx.from.id;
    const session = getSession(userId);
    if (!session) {
      saveSession(userId, null, newDir);
    } else {
      updateWorkDir(userId, newDir);
    }
    await ctx.reply(`Work directory changed to: \`${newDir}\``, { parse_mode: "Markdown" });
  });

  // --- /resume [id] ---
  bot.command("resume", async (ctx) => {
    const targetSessionId = ctx.match?.trim();
    if (!targetSessionId) {
      await ctx.reply("Usage: /resume <session_id>\n\nProvide the session ID to resume.");
      return;
    }
    const userId = ctx.from.id;
    const session = getSession(userId);
    if (!session) {
      saveSession(userId, targetSessionId, process.env.WORK_DIR);
    } else {
      updateSessionId(userId, targetSessionId);
    }
    await ctx.reply(`Session resumed: \`${targetSessionId}\``, { parse_mode: "Markdown" });
  });

  // --- /init ---
  bot.command("init", async (ctx) => {
    // Forward as a prompt to Claude
    await handleUserMessage(bot, ctx, "Initialize this project with a CLAUDE.md guide file. Create the file if it doesn't exist.");
  });

  // --- /compact [focus] ---
  bot.command("compact", async (ctx) => {
    const focus = ctx.match?.trim();
    const prompt = focus
      ? `Please compact the conversation context, focusing on: ${focus}`
      : "Please compact the conversation context to free up space while preserving key information.";
    await handleUserMessage(bot, ctx, prompt);
  });

  // --- /plan ---
  bot.command("plan", async (ctx) => {
    await ctx.reply("Plan mode enabled for next message. Send your request and Claude will create a plan before executing.");
    // Store plan mode flag
    const userId = ctx.from.id;
    if (!activeJobs.has(userId)) {
      activeJobs.set(userId, {});
    }
    activeJobs.get(userId).planMode = true;
  });

  // --- /cancel ---
  bot.command("cancel", async (ctx) => {
    const userId = ctx.from.id;
    const job = activeJobs.get(userId);
    if (job?.abortController) {
      job.abortController.abort();
      await ctx.reply("Cancelling current execution...");
    } else {
      await ctx.reply("No active execution to cancel.");
    }
  });

  // --- Regular messages (and !command shortcut) ---
  bot.on("message:text", async (ctx) => {
    let text = ctx.message.text;

    // Handle !command shortcut (bash execution)
    if (text.startsWith("!")) {
      const cmd = text.slice(1).trim();
      if (cmd) {
        text = `Run this bash command and show the output: \`${cmd}\``;
      }
    }

    await handleUserMessage(bot, ctx, text);
  });

  return bot;
}

/**
 * Handle a user message: call Claude and stream the response.
 */
async function handleUserMessage(bot, ctx, prompt) {
  const userId = ctx.from.id;

  // Check if already processing
  const existingJob = activeJobs.get(userId);
  if (existingJob?.processing) {
    await ctx.reply("Still processing previous request. Use /cancel to abort it.");
    return;
  }

  // Get or create session
  let session = getSession(userId);
  if (!session) {
    saveSession(userId, null, process.env.WORK_DIR || "/root/ai-space");
    session = getSession(userId);
  }

  // Setup abort controller
  const abortController = new AbortController();
  const job = activeJobs.get(userId) || {};
  job.abortController = abortController;
  job.processing = true;
  const planMode = job.planMode || false;
  job.planMode = false; // Reset plan mode after use
  activeJobs.set(userId, job);

  // Setup streaming reply
  const stream = new StreamReply(bot, ctx.chat.id);

  // Send "thinking" indicator
  await ctx.api.sendChatAction(ctx.chat.id, "typing");

  try {
    const result = await runClaude({
      prompt,
      sessionId: session.session_id || undefined,
      workDir: session.work_dir,
      model: session.model || undefined,
      planMode,
      onText: (text) => stream.update(text),
      onToolUse: (tool, input) => {
        // Send typing action to show activity
        ctx.api.sendChatAction(ctx.chat.id, "typing").catch(() => {});
      },
      abortController,
    });

    // Update session with new session ID
    if (result.sessionId && result.sessionId !== session.session_id) {
      updateSessionId(userId, result.sessionId);
    }

    // Accumulate usage
    addUsage(userId, {
      costUsd: result.cost,
      inputTokens: result.usage?.input_tokens || 0,
      outputTokens: result.usage?.output_tokens || 0,
      turns: result.turns,
    });

    // Send final response
    await stream.finalize(result.result);

  } catch (err) {
    console.error("Error handling message:", err);
    await stream.finalize(`[Error] ${err.message}`);
  } finally {
    job.processing = false;
    job.abortController = null;
  }
}
