const TELEGRAM_LIMIT = 4096;
const SAFE_LIMIT = 4000; // Leave margin for safety

/**
 * Split long text into chunks that fit Telegram's 4096 char limit.
 * Tries to split at natural boundaries: code blocks, paragraphs, newlines.
 */
export function chunkMessage(text, limit = SAFE_LIMIT) {
  if (text.length <= limit) return [text];

  const chunks = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= limit) {
      chunks.push(remaining);
      break;
    }

    let splitAt = limit;

    // Try to split at code block boundary (```)
    const codeBlockEnd = remaining.lastIndexOf("\n```\n", limit);
    if (codeBlockEnd > limit * 0.3) {
      splitAt = codeBlockEnd + 4; // Include the closing ```\n
    } else {
      // Try to split at double newline (paragraph boundary)
      const paraBreak = remaining.lastIndexOf("\n\n", limit);
      if (paraBreak > limit * 0.3) {
        splitAt = paraBreak + 2;
      } else {
        // Try to split at single newline
        const lineBreak = remaining.lastIndexOf("\n", limit);
        if (lineBreak > limit * 0.3) {
          splitAt = lineBreak + 1;
        }
        // Otherwise force split at limit
      }
    }

    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt);
  }

  return chunks;
}

/**
 * Truncate text for streaming preview (avoid hitting Telegram limits).
 */
export function truncateForPreview(text, limit = 3900) {
  if (text.length <= limit) return text;
  return text.slice(0, limit) + "\n\n... (streaming)";
}

/**
 * Format a status/info message.
 */
export function formatStatus(session) {
  if (!session) return "No active session.";

  const lines = [
    `Session: \`${session.session_id || "none"}\``,
    `Work dir: \`${session.work_dir}\``,
    `Model: \`${session.model || "default"}\``,
    `Cost: $${(session.total_cost_usd || 0).toFixed(4)}`,
    `Tokens: ${session.total_input_tokens || 0} in / ${session.total_output_tokens || 0} out`,
    `Turns: ${session.total_turns || 0}`,
    `Last active: ${session.last_activity ? new Date(session.last_activity * 1000).toISOString() : "never"}`,
  ];
  return lines.join("\n");
}

/**
 * Format cost/usage info.
 */
export function formatCost(session) {
  if (!session) return "No active session.";

  return [
    `Total cost: $${(session.total_cost_usd || 0).toFixed(4)}`,
    `Input tokens: ${session.total_input_tokens || 0}`,
    `Output tokens: ${session.total_output_tokens || 0}`,
    `Turns: ${session.total_turns || 0}`,
  ].join("\n");
}

/**
 * Format the help message listing all available commands.
 */
export function formatHelp() {
  return [
    "*Telegram Claude Bridge*",
    "",
    "Send any message to interact with Claude Code\\.",
    "",
    "*Commands \\(mirrors Claude Code\\):*",
    "/clear \\- Clear session, start fresh",
    "/compact \\- Compact conversation context",
    "/cost \\- Show token usage and cost",
    "/model \\<name\\> \\- Switch model",
    "/status \\- Show session info",
    "/resume \\<id\\> \\- Resume a session",
    "/init \\- Initialize project CLAUDE\\.md",
    "/plan \\- Enable plan mode for next message",
    "/help \\- Show this help",
    "",
    "*Bridge commands:*",
    "/workdir \\<path\\> \\- Change working directory",
    "/cancel \\- Abort current execution",
    "",
    "*Shortcuts:*",
    "`!command` \\- Run bash command directly",
  ].join("\n");
}
