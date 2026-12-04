import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';

import {
  OPENAI_SESSION_META_KEY,
  conversationSessionId,
  sessionPrefixFor,
  withConversationSession,
} from '../../server/conversation-session.js';

const PREFIX = 'agent:main:chatgpt';
const hash = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16);

describe('conversationSessionId', () => {
  it('maps a client conversation id to <prefix>:<hash>', () => {
    expect(conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: 'conv-1' })).toBe(
      `${PREFIX}:${hash('conv-1')}`
    );
  });

  it('keeps one conversation on one session and separates others', () => {
    const a1 = conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: 'a' });
    const a2 = conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: 'a' });
    const b = conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: 'b' });
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
  });

  it('falls back to the prefix without a usable conversation id', () => {
    expect(conversationSessionId(PREFIX, undefined)).toBe(PREFIX);
    expect(conversationSessionId(PREFIX, {})).toBe(PREFIX);
    expect(conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: '' })).toBe(PREFIX);
    expect(conversationSessionId(PREFIX, { [OPENAI_SESSION_META_KEY]: 42 })).toBe(PREFIX);
  });
});

describe('withConversationSession', () => {
  const meta = { [OPENAI_SESSION_META_KEY]: 'conv-1' };

  it('adds a session_id to chat calls without one', () => {
    for (const tool of ['openclaw_chat', 'openclaw_chat_async']) {
      expect(withConversationSession(tool, { message: 'hi' }, PREFIX, meta)).toEqual({
        message: 'hi',
        session_id: `${PREFIX}:${hash('conv-1')}`,
      });
    }
  });

  it('keeps an explicit session_id', () => {
    const input = { message: 'hi', session_id: 'agent:main:main' };
    expect(withConversationSession('openclaw_chat', input, PREFIX, meta)).toBe(input);
  });

  it('changes nothing without a prefix', () => {
    const input = { message: 'hi' };
    expect(withConversationSession('openclaw_chat', input, undefined, meta)).toBe(input);
  });

  it('changes nothing for other tools', () => {
    const input = { session_id: undefined };
    expect(withConversationSession('openclaw_task_list', input, PREFIX, meta)).toBe(input);
  });

  it('leaves invalid input to the tool validation', () => {
    expect(withConversationSession('openclaw_chat', 'text', PREFIX, meta)).toBe('text');
    expect(withConversationSession('openclaw_chat', null, PREFIX, meta)).toBe(null);
  });
});

describe('sessionPrefixFor', () => {
  it('puts the agent id in place of {agent}', () => {
    expect(sessionPrefixFor('agent:{agent}:chatgpt', 'moss')).toBe('agent:moss:chatgpt');
  });

  it('keeps a prefix without {agent}', () => {
    expect(sessionPrefixFor(PREFIX, 'moss')).toBe(PREFIX);
    expect(sessionPrefixFor(PREFIX, undefined)).toBe(PREFIX);
    expect(sessionPrefixFor(undefined, 'moss')).toBeUndefined();
  });

  it('gives no prefix when {agent} has no agent id', () => {
    expect(sessionPrefixFor('agent:{agent}:chatgpt', undefined)).toBeUndefined();
  });
});
