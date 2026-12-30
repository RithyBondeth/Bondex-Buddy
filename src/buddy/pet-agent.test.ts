import { describe, expect, it } from 'vitest';
import { groupWorkingAgents } from './pet-agent';
import type { AgentKind, AgentSession } from './model';

function session(agent: AgentKind, id: string, project: string): AgentSession {
  return {
    agent,
    session: id,
    project,
    status: 'working',
    activity: 'Thinking',
    updatedAt: 1_000,
    requests: 1,
    turnStartedAt: null,
    model: null,
    usage: {
      toolCalls: 0,
      toolFailures: 0,
      modelCalls: 1,
      thinkingMs: 0,
      tokens: null,
      recentTokensOnly: false,
    },
  };
}

describe('groupWorkingAgents', () => {
  it('collapses multiple sessions from the same provider into one entry with its count', () => {
    const groups = groupWorkingAgents([
      session('antigravity', 's2', 'Bondex-Buddy'),
      session('antigravity', 's1', 'Portfolio'),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].agent).toBe('antigravity');
    expect(groups[0].count).toBe(2);
    expect(groups[0].sessions.map((item) => item.session)).toEqual([
      's1',
      's2',
    ]);
  });

  it('keeps distinct providers separate in stable order with per-provider counts', () => {
    const groups = groupWorkingAgents([
      session('codex', 'c1', 'API'),
      session('antigravity', 'a2', 'Bondex-Buddy'),
      session('claude', 'l1', 'Docs'),
      session('antigravity', 'a1', 'Web'),
    ]);
    expect(groups.map(({ agent, count }) => [agent, count])).toEqual([
      ['antigravity', 2],
      ['claude', 1],
      ['codex', 1],
    ]);
  });
});
