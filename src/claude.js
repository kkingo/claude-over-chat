import { query } from "@anthropic-ai/claude-code";

const DEFAULT_ALLOWED_TOOLS = [
  "Read", "Write", "Edit", "Bash", "Grep", "Glob",
  "WebSearch", "WebFetch",
];

/**
 * Run Claude Code via the Agent SDK.
 *
 * @param {object} params
 * @param {string} params.prompt - User message
 * @param {string} [params.sessionId] - Session to resume (undefined = new)
 * @param {string} [params.workDir] - Working directory
 * @param {string} [params.model] - Model name override
 * @param {boolean} [params.planMode] - Enable plan mode
 * @param {(text: string) => void} [params.onText] - Streaming text callback
 * @param {(tool: string, input: any) => void} [params.onToolUse] - Tool use notification
 * @param {AbortController} [params.abortController] - For cancellation
 * @returns {Promise<{result: string, sessionId: string, cost: number, turns: number, duration: number, usage: object}>}
 */
export async function runClaude({
  prompt,
  sessionId,
  workDir,
  model,
  planMode = false,
  onText,
  onToolUse,
  abortController,
}) {
  const options = {
    cwd: workDir || process.env.WORK_DIR || "/root/ai-space",
    allowedTools: DEFAULT_ALLOWED_TOOLS,
    permissionMode: "bypassPermissions",
    allowDangerouslySkipPermissions: true,
    maxTurns: 25,
  };

  if (sessionId) {
    options.resume = sessionId;
  }
  if (model) {
    options.model = model;
  }
  if (planMode) {
    options.permissionMode = "plan";
  }
  if (abortController) {
    options.abortController = abortController;
  }

  let resultSessionId = sessionId;
  let resultText = "";
  let totalCost = 0;
  let totalTurns = 0;
  let duration = 0;
  let usage = {};
  let accumulatedText = "";

  try {
    for await (const msg of query({ prompt, options })) {
      if (msg.type === "system" && msg.subtype === "init") {
        resultSessionId = msg.session_id;
      }

      if (msg.type === "assistant" && msg.message?.content) {
        for (const block of msg.message.content) {
          // Stream text blocks
          if (block.type === "text" && block.text) {
            accumulatedText += block.text;
            if (onText) onText(accumulatedText);
          }
          // Notify about tool usage
          if (block.type === "tool_use" && onToolUse) {
            onToolUse(block.name, block.input);
          }
        }
      }

      if (msg.type === "result") {
        if (msg.subtype === "success") {
          resultText = msg.result || accumulatedText;
          totalCost = msg.total_cost_usd || 0;
          totalTurns = msg.num_turns || 0;
          duration = msg.duration_ms || 0;
          usage = msg.usage || {};
        } else {
          // Error result
          const errorMsg = msg.errors?.join("\n") || `Error: ${msg.subtype}`;
          resultText = `[Claude Error] ${errorMsg}`;
          totalCost = msg.total_cost_usd || 0;
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError" || abortController?.signal?.aborted) {
      resultText = "[Cancelled] Claude execution was cancelled.";
    } else {
      resultText = `[Error] ${err.message}`;
    }
  }

  return {
    result: resultText,
    sessionId: resultSessionId,
    cost: totalCost,
    turns: totalTurns,
    duration,
    usage,
  };
}
