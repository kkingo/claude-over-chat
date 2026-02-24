import { chunkMessage, truncateForPreview } from "./formatter.js";

const THROTTLE_MS = 1500;
const MIN_INITIAL_CHARS = 30;

/**
 * Manages streaming a Claude response to Telegram by progressively editing a message.
 */
export class StreamReply {
  constructor(bot, chatId) {
    this.bot = bot;
    this.chatId = chatId;
    this.messageId = null;
    this.lastUpdateTime = 0;
    this.lastSentText = "";
    this.pendingUpdate = null;
  }

  /**
   * Update the streaming preview with new accumulated text.
   * Throttled to avoid Telegram API rate limits.
   */
  async update(text) {
    if (text.length < MIN_INITIAL_CHARS) return;

    const now = Date.now();
    const preview = truncateForPreview(text);

    // Throttle updates
    if (now - this.lastUpdateTime < THROTTLE_MS) {
      // Schedule a pending update for when throttle expires
      if (!this.pendingUpdate) {
        this.pendingUpdate = setTimeout(() => {
          this.pendingUpdate = null;
          this._sendUpdate(truncateForPreview(text));
        }, THROTTLE_MS - (now - this.lastUpdateTime));
      }
      return;
    }

    await this._sendUpdate(preview);
  }

  async _sendUpdate(text) {
    if (text === this.lastSentText) return;
    this.lastSentText = text;
    this.lastUpdateTime = Date.now();

    try {
      if (!this.messageId) {
        const msg = await this.bot.api.sendMessage(this.chatId, text);
        this.messageId = msg.message_id;
      } else {
        await this.bot.api.editMessageText(this.chatId, this.messageId, text);
      }
    } catch (err) {
      // Ignore "message is not modified" and other non-critical errors
      if (!err.message?.includes("not modified")) {
        console.error("Stream update error:", err.message);
      }
    }
  }

  /**
   * Send the final complete response. Deletes the preview and sends chunked final messages.
   */
  async finalize(fullText) {
    // Clear any pending throttled update
    if (this.pendingUpdate) {
      clearTimeout(this.pendingUpdate);
      this.pendingUpdate = null;
    }

    // Delete the streaming preview message
    if (this.messageId) {
      try {
        await this.bot.api.deleteMessage(this.chatId, this.messageId);
      } catch {
        // Ignore delete failures
      }
      this.messageId = null;
    }

    // Send final response in chunks
    if (!fullText || fullText.trim().length === 0) {
      await this.bot.api.sendMessage(this.chatId, "(no response)");
      return;
    }

    const chunks = chunkMessage(fullText);
    for (const chunk of chunks) {
      try {
        await this.bot.api.sendMessage(this.chatId, chunk);
      } catch (err) {
        console.error("Failed to send chunk:", err.message);
        // Try sending without formatting as fallback
        try {
          await this.bot.api.sendMessage(this.chatId, chunk);
        } catch {
          // Give up on this chunk
        }
      }
    }
  }

  /**
   * Send a tool use notification (e.g., "Using: Bash(npm test)")
   */
  async notifyToolUse(toolName, input) {
    let detail = "";
    if (toolName === "Bash" && input?.command) {
      detail = `: \`${input.command.slice(0, 100)}\``;
    } else if ((toolName === "Read" || toolName === "Edit" || toolName === "Write") && input?.file_path) {
      detail = `: \`${input.file_path}\``;
    } else if (toolName === "Grep" && input?.pattern) {
      detail = `: \`${input.pattern}\``;
    }
    // Tool notifications are sent as edits to the current streaming message
    // to avoid flooding the chat with separate messages
  }
}
