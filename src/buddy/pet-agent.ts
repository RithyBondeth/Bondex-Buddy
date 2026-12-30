import { element } from './dom';
import { agentMascot } from './mascots';
import {
  agentNames,
  statusLabels,
  type AgentKind,
  type AgentSession,
  type AgentSnapshot,
} from './model';

export interface AgentBadgeGroup {
  agent: AgentKind;
  count: number;
  sessions: AgentSession[];
}

export function groupWorkingAgents(working: AgentSession[]): AgentBadgeGroup[] {
  const byAgent = new Map<AgentKind, AgentSession[]>();
  const sorted = [...working].sort(
    (a, b) =>
      a.agent.localeCompare(b.agent) || a.session.localeCompare(b.session),
  );
  for (const session of sorted) {
    const list = byAgent.get(session.agent);
    if (list) list.push(session);
    else byAgent.set(session.agent, [session]);
  }
  return [...byAgent.entries()].map(([agent, sessions]) => ({
    agent,
    count: sessions.length,
    sessions,
  }));
}

export function createPetAgentThought() {
  const label = element('div', 'pet-agent');
  label.hidden = true;
  label.setAttribute('aria-hidden', 'true');
  const copy = element('div', 'pet-agent-copy');
  const identity = element('strong');
  const project = element('span');
  copy.append(identity, project);
  label.append(copy);

  const pair = element('div', 'pet-agent-pair');
  pair.setAttribute('aria-hidden', 'true');
  const portraits = element('div', 'pet-agent-portraits');
  const details = element('div', 'pet-agent-details');
  pair.append(portraits, details);
  pair.hidden = true;
  let portraitKey = '';
  let detailsKey = '';

  function update(snapshot: AgentSnapshot | null) {
    const handoff = snapshot?.handoffs?.[0];
    const cue = handoff ?? snapshot?.cue;
    const working =
      snapshot?.sessions.filter(({ status }) => status === 'working') ?? [];
    const current =
      cue?.status === 'working' ||
      cue?.status === 'needsInput' ||
      (cue?.status === 'done' && !!handoff);
    if (current) {
      if (label.dataset.provider !== cue.agent) {
        label.querySelector('img')?.remove();
        label.prepend(agentMascot(cue.agent));
        label.dataset.provider = cue.agent;
      }
      identity.textContent = agentStatus(cue);
      project.textContent = cue.project;
      label.dataset.status = cue.status;
    }
    const showPair = working.length >= 2;
    label.hidden = showPair || !current;
    pair.hidden = !showPair;
    if (!showPair)
      return current
        ? `${agentStatus(cue)} in ${cue.project}`
        : cue?.status === 'error'
          ? agentStatus(cue)
          : '';

    // Group active sessions by provider so duplicate icons collapse into a single icon with a count badge.
    const groups = groupWorkingAgents(working);
    const visibleGroups = groups.slice(0, 3);
    const overflowSessions = groups
      .slice(visibleGroups.length)
      .reduce((total, group) => total + group.count, 0);
    const nextPortraits = `${visibleGroups.map((g) => `${g.agent}:${g.count}`).join('|')}+${overflowSessions}`;
    if (portraitKey !== nextPortraits) {
      const nodes: HTMLElement[] = visibleGroups.map((group) => {
        const slot = element('span', 'pet-agent-slot');
        slot.dataset.provider = group.agent;
        slot.append(agentMascot(group.agent));
        if (group.count > 1) {
          slot.append(element('span', 'pet-agent-count', String(group.count)));
        }
        return slot;
      });
      if (overflowSessions > 0) {
        nodes.push(
          element('span', 'pet-agent-overflow', `+${overflowSessions}`),
        );
      }
      portraits.dataset.slots = String(visibleGroups.length);
      portraits.replaceChildren(...nodes);
      portraitKey = nextPortraits;
    }

    const featured = [...working]
      .sort(
        (a, b) =>
          a.agent.localeCompare(b.agent) || a.session.localeCompare(b.session),
      )
      .slice(0, 2);
    const nextDetails = JSON.stringify([
      working.length,
      featured.map(({ agent, project, activity }) => [
        agent,
        project,
        activity,
      ]),
    ]);
    if (detailsKey !== nextDetails) {
      const rows = featured.map((session) => {
        const row = element('div', 'pet-agent-detail');
        row.dataset.provider = session.agent;
        row.append(
          element(
            'strong',
            '',
            `${agentNames[session.agent]} · ${session.project}`,
          ),
          element('span', '', session.activity),
        );
        return row;
      });
      if (working.length > featured.length)
        rows.push(
          element(
            'div',
            'pet-agent-more',
            `+${working.length - featured.length} working`,
          ),
        );
      details.replaceChildren(...rows);
      detailsKey = nextDetails;
    }
    const summary = groups
      .map((group) =>
        group.count > 1
          ? `${group.count} ${agentNames[group.agent]} sessions`
          : `${agentNames[group.agent]} in ${group.sessions[0].project}`,
      )
      .join(', ');
    const announcement = `${working.length} agents working. ${summary}`;
    return handoff
      ? `${agentStatus(handoff)} in ${handoff.project}. ${announcement}`
      : announcement;
  }

  return { label, pair, update };
}

function agentStatus(session: AgentSession): string {
  return `${agentNames[session.agent]} · ${statusLabels[session.status]}`;
}
