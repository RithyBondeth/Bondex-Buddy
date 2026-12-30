import { button, element } from './dom';
import { icon } from './icons';
import { agentMascot } from './mascots';
import {
  agentNames,
  statusLabels,
  type AgentAlert,
  type AgentKind,
  type AgentSession,
  type AgentSnapshot,
  type ApprovalDecision,
  type ApprovalRequest,
  type AskTarget,
  type BridgeSnapshot,
} from './model';

export interface AgentBadgeGroup {
  agent: AgentKind;
  count: number;
  sessions: AgentSession[];
}

export interface PetAgentCallbacks {
  onApprove?: (id: string, decision: ApprovalDecision) => Promise<void>;
  onDismissAlert?: (id: string) => Promise<void>;
  onReply?: (target: AskTarget) => void;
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

export function pickTopInteractive(
  bridge: BridgeSnapshot | null,
):
  | { kind: 'approval'; item: ApprovalRequest }
  | { kind: 'alert'; item: AgentAlert }
  | null {
  if (!bridge) return null;
  if (bridge.approvals.length > 0) {
    return { kind: 'approval', item: bridge.approvals[0] };
  }
  if (bridge.alerts.length > 0) {
    return { kind: 'alert', item: bridge.alerts[0] };
  }
  return null;
}

export function createPetAgentThought(callbacks: PetAgentCallbacks = {}) {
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

  // Interactive floating speech bubble for permission approvals and agent alerts.
  const bubble = element('div', 'pet-alert-bubble');
  bubble.hidden = true;
  bubble.setAttribute('role', 'region');
  bubble.setAttribute('aria-label', 'AI agent message');

  let portraitKey = '';
  let detailsKey = '';
  let bubbleKey = '';
  let latestSnapshot: AgentSnapshot | null = null;
  let latestBridge: BridgeSnapshot | null = null;
  let interactive = false;

  function renderBubble(bridge: BridgeSnapshot | null): string | null {
    const top = pickTopInteractive(bridge);
    interactive = top !== null;
    bubble.hidden = !interactive;
    if (!top) {
      bubbleKey = '';
      return null;
    }

    if (top.kind === 'approval') {
      const req = top.item;
      const nextKey = `apr:${req.id}`;
      if (bubbleKey !== nextKey) {
        bubble.dataset.kind = 'approval';
        bubble.dataset.level = 'warn';
        const head = element('div', 'pet-alert-head');
        head.append(agentMascot(req.agent));
        const titles = element('div', 'pet-alert-titles');
        titles.append(
          element('strong', '', `${agentNames[req.agent]} · Approve?`),
          element('small', '', req.project),
        );
        head.append(titles);

        const body = element('p', 'pet-alert-body', req.summary);
        const timerTrack = element('div', 'pet-alert-timer');
        const timerFill = element('span');
        const total = Math.max(1000, req.expiresAt - req.createdAt);
        const remaining = Math.max(0, req.expiresAt - Date.now());
        timerFill.style.setProperty(
          '--ttl-pct',
          `${Math.round((remaining / total) * 100)}%`,
        );
        timerFill.style.setProperty('--ttl-ms', `${remaining}ms`);
        timerTrack.append(timerFill);

        const actions = element('div', 'pet-alert-actions');
        const allowBtn = button('Allow', 'pet-alert-btn is-allow');
        const denyBtn = button('Deny', 'pet-alert-btn is-deny');
        const deferBtn = button('In app', 'pet-alert-btn');
        const disableAll = () => {
          allowBtn.disabled = true;
          denyBtn.disabled = true;
          deferBtn.disabled = true;
        };
        allowBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          disableAll();
          void callbacks.onApprove?.(req.id, 'allow');
        });
        denyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          disableAll();
          void callbacks.onApprove?.(req.id, 'deny');
        });
        deferBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          disableAll();
          void callbacks.onApprove?.(req.id, 'defer');
        });
        actions.append(allowBtn, denyBtn, deferBtn);

        bubble.replaceChildren(head, body, timerTrack, actions);
        bubbleKey = nextKey;
      }
      return `${agentNames[req.agent]} requests permission: ${req.summary}`;
    }

    const alert = top.item;
    const nextKey = `alt:${alert.id}`;
    if (bubbleKey !== nextKey) {
      bubble.dataset.kind = 'alert';
      bubble.dataset.level = alert.level;
      const head = element('div', 'pet-alert-head');
      if (alert.agent) {
        head.append(agentMascot(alert.agent));
      } else {
        const badge = element('span', 'pet-alert-spark');
        badge.append(icon('spark'));
        head.append(badge);
      }
      const titles = element('div', 'pet-alert-titles');
      titles.append(
        element('strong', '', alert.title),
        element(
          'small',
          '',
          alert.project || (alert.agent ? agentNames[alert.agent] : 'Alert'),
        ),
      );
      const dismissX = button('', 'pet-alert-close');
      dismissX.setAttribute('aria-label', 'Dismiss alert');
      dismissX.append(icon('close'));
      dismissX.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissX.disabled = true;
        void callbacks.onDismissAlert?.(alert.id);
      });
      head.append(titles, dismissX);

      const body = element('p', 'pet-alert-body', alert.message);
      const actions = element('div', 'pet-alert-actions');
      if (alert.agent) {
        const replyBtn = button('Reply', 'pet-alert-btn is-allow');
        replyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          void callbacks.onDismissAlert?.(alert.id);
          callbacks.onReply?.({
            agent: alert.agent!,
            session: alert.session,
            project: alert.project,
          });
        });
        actions.append(replyBtn);
      }
      const okBtn = button('Dismiss', 'pet-alert-btn');
      okBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        okBtn.disabled = true;
        void callbacks.onDismissAlert?.(alert.id);
      });
      actions.append(okBtn);

      bubble.replaceChildren(head, body, actions);
      bubbleKey = nextKey;
    }
    return `${alert.title}: ${alert.message}`;
  }

  function sync(): string {
    const bridgeAnnouncement = renderBubble(latestBridge);
    if (bridgeAnnouncement) {
      label.hidden = true;
      pair.hidden = true;
      return bridgeAnnouncement;
    }

    const snapshot = latestSnapshot;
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

  function update(snapshot: AgentSnapshot | null) {
    latestSnapshot = snapshot;
    return sync();
  }

  function updateBridge(bridge: BridgeSnapshot | null) {
    latestBridge = bridge;
    return sync();
  }

  return {
    label,
    pair,
    bubble,
    update,
    updateBridge,
    isInteractive: () => interactive,
  };
}

function agentStatus(session: AgentSession): string {
  return `${agentNames[session.agent]} · ${statusLabels[session.status]}`;
}
