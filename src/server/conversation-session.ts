/**
 * One OpenClaw session per client conversation.
 *
 * Without a session_id, every chat call starts a new, empty OpenClaw session.
 * Clients such as ChatGPT rarely pass one. ChatGPT does send a stable, opaque
 * id for the current conversation in the request `_meta` (`openai/session`).
 * When a session prefix is configured, chat calls without a session_id are
 * routed to `<prefix>:<hash of that id>`, so each client conversation keeps
 * its own context. Calls without the id use `<prefix>` itself.
 *
 * One server can serve several agents: give each instance an `agentId` and put
 * `{agent}` in the prefix, for example `agent:{agent}:chatgpt`.
 */

import { createHash } from 'node:crypto';

/** `_meta` key under which ChatGPT sends an opaque id of the current conversation. */
export const OPENAI_SESSION_META_KEY = 'openai/session';

const CHAT_TOOLS = new Set(['openclaw_chat', 'openclaw_chat_async']);

export const AGENT_PLACEHOLDER = '{agent}';

/** The prefix for one call: `{agent}` becomes the target instance's agent id. */
export function sessionPrefixFor(
  template: string | undefined,
  agentId: string | undefined
): string | undefined {
  if (!template?.includes(AGENT_PLACEHOLDER)) {
    return template;
  }
  return agentId ? template.replaceAll(AGENT_PLACEHOLDER, agentId) : undefined;
}

/** Session key for a client conversation: `<prefix>:<first 16 hex chars of sha256(id)>`. */
export function conversationSessionId(
  prefix: string,
  meta: Record<string, unknown> | undefined
): string {
  const conversation = meta?.[OPENAI_SESSION_META_KEY];
  if (typeof conversation !== 'string' || conversation === '') {
    return prefix;
  }
  const digest = createHash('sha256').update(conversation).digest('hex').slice(0, 16);
  return `${prefix}:${digest}`;
}

/**
 * Add a session_id to chat tool input that has none. Other tools, input that
 * already names a session, invalid input and an unset prefix pass unchanged.
 */
export function withConversationSession(
  toolName: string,
  input: unknown,
  prefix: string | undefined,
  meta: Record<string, unknown> | undefined
): unknown {
  if (!prefix || !CHAT_TOOLS.has(toolName)) {
    return input;
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return input;
  }
  if ((input as Record<string, unknown>).session_id !== undefined) {
    return input;
  }
  return { ...input, session_id: conversationSessionId(prefix, meta) };
}
