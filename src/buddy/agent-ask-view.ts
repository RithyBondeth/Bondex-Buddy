import {
  copyPlainText,
  dismissAgentAlert,
  respondApproval,
  sendAgentPrompt,
  sendTestAgentAlert,
  setAgentBridgePrefs,
} from './api';
import {
  button,
  element,
  emptyState,
  errorMessage,
  type Announce,
} from './dom';
import { agentMascot } from './mascots';
import {
  agentNames,
  relativeTime,
  type AgentAlert,
  type AgentCliCapability,
  type AgentKind,
  type ApprovalDecision,
  type ApprovalRequest,
  type AskTarget,
  type BridgeSnapshot,
  type PromptExchange,
} from './model';

const AGENT_ORDER: AgentKind[] = [
  'claude',
  'codex',
  'gemini',
  'antigravity',
  'cursor',
];

const SHORT_NAMES: Record<AgentKind, string> = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini',
  antigravity: 'Agy',
  cursor: 'Cursor',
};

export function createAgentAskView(
  announce: Announce,
  onBridgeChanged: () => void,
) {
  const panel = element('div', 'agent-ask-panel');

  // Pending approval requests (top priority inside the pocket too)
  const approvalsWrap = element('div', 'bridge-approvals');
  approvalsWrap.hidden = true;

  // Quick Ask / Reply composer
  const composer = element('form', 'ask-composer');
  const agentRow = element('div', 'ask-agent-row');
  agentRow.setAttribute('role', 'radiogroup');
  agentRow.setAttribute('aria-label', 'Choose AI agent');

  const contextChip = element('div', 'ask-context-chip');
  contextChip.hidden = true;
  const contextText = element('span');
  const clearContextBtn = button('×', 'ask-context-clear');
  clearContextBtn.setAttribute('aria-label', 'Start fresh prompt');
  clearContextBtn.title = 'Start fresh (clear project/session context)';
  contextChip.append(contextText, clearContextBtn);

  const input = document.createElement('textarea');
  input.className = 'ask-input';
  input.rows = 2;
  input.maxLength = 4000;
  input.placeholder = 'Ask or send input to your AI agent…';
  input.setAttribute('aria-label', 'Message to AI agent');

  const composerFoot = element('div', 'ask-composer-foot');
  const modeHint = element('span', 'ask-mode-hint');
  const sendBtn = button('Send', 'task-button task-focus-button ask-send-btn');
  sendBtn.type = 'submit';
  composerFoot.append(modeHint, sendBtn);
  composer.append(agentRow, contextChip, input, composerFoot);

  // One-click Pet Alerts & Approvals controls
  const controlsCard = element('div', 'bridge-controls-card');
  const togglesRow = element('div', 'bridge-toggles');
  const utilRow = element('div', 'bridge-util-row');
  controlsCard.append(togglesRow, utilRow);

  // Live replies & alerts feed
  const feedHead = element('div', 'bridge-feed-head');
  const feedTitle = element('p', 'agents-group-label', 'Alerts & replies');
  const clearAlertsBtn = button('Clear alerts', 'text-action');
  clearAlertsBtn.hidden = true;
  clearAlertsBtn.addEventListener('click', () => {
    void dismissAgentAlert('*')
      .then(() => {
        onBridgeChanged();
        announce('Cleared agent alerts.');
      })
      .catch((error) => announce(errorMessage(error), true));
  });
  feedHead.append(feedTitle, clearAlertsBtn);

  const feedList = element('div', 'bridge-feed-list');
  const feedEmpty = emptyState(
    'Send a prompt or wait for alerts',
    'Ask any detected agent above, or click Test alert to see your pet speak.',
  );

  panel.append(approvalsWrap, composer, controlsCard, feedHead, feedList);

  let selectedAgent: AgentKind = 'claude';
  let activeSession: string | null = null;
  let activeProject: string | null = null;
  let bridge: BridgeSnapshot | null = null;
  let sending = false;
  let prefBusy = false;
  let pickedDefault = false;
  let approvalsKey = '';
  let controlsKey = '';
  let feedKey = '';

  const agentButtons = new Map<AgentKind, HTMLButtonElement>();
  for (const agent of AGENT_ORDER) {
    const btn = button('', 'ask-agent-pill');
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(agent === selectedAgent));
    btn.dataset.provider = agent;
    btn.append(agentMascot(agent), element('span', '', SHORT_NAMES[agent]));
    btn.addEventListener('click', () => {
      selectedAgent = agent;
      activeSession = null;
      syncComposer();
    });
    agentRow.append(btn);
    agentButtons.set(agent, btn);
  }

  clearContextBtn.addEventListener('click', () => {
    activeSession = null;
    activeProject = null;
    syncComposer();
  });

  function capabilityFor(agent: AgentKind): AgentCliCapability | undefined {
    return bridge?.capabilities.find((c) => c.agent === agent);
  }

  function syncComposer() {
    for (const [agent, btn] of agentButtons) {
      const cap = capabilityFor(agent);
      const selected = agent === selectedAgent;
      btn.setAttribute('aria-checked', String(selected));
      btn.classList.toggle('is-selected', selected);
      btn.classList.toggle('is-cli', cap?.mode === 'cli');
      btn.title = `${agentNames[agent]}${cap ? ` — ${cap.detail}` : ''}`;
    }
    const cap = capabilityFor(selectedAgent);
    const name = agentNames[selectedAgent];
    input.placeholder = activeProject
      ? `Reply to ${name} in ${activeProject}… (⌘↵)`
      : `Ask ${name} anything… (⌘↵)`;
    modeHint.textContent = cap
      ? cap.mode === 'cli'
        ? 'Direct CLI reply'
        : cap.canPrompt
          ? 'Copies & focuses app'
          : 'CLI not on PATH'
      : 'Local agent';
    sendBtn.disabled = sending || (cap ? !cap.canPrompt : false);
    sendBtn.textContent = sending
      ? 'Sending…'
      : cap?.mode === 'focus'
        ? 'Copy & open'
        : 'Send';
    if (activeProject || activeSession) {
      contextChip.hidden = false;
      contextText.textContent = activeSession
        ? `Continuing ${activeProject ?? name}`
        : `Project: ${activeProject}`;
    } else {
      contextChip.hidden = true;
    }
  }

  async function submitPrompt() {
    if (sending) return;
    const prompt = input.value.trim();
    if (!prompt) {
      input.focus();
      return;
    }
    sending = true;
    syncComposer();
    try {
      const exchange = await sendAgentPrompt({
        agent: selectedAgent,
        prompt,
        session: activeSession,
        project: activeProject,
      });
      input.value = '';
      if (exchange.status === 'copied') {
        announce(
          exchange.reply ??
            `Copied prompt and opened ${agentNames[selectedAgent]}.`,
        );
      } else {
        announce(
          `Sent to ${agentNames[selectedAgent]} — reply will pop on pet.`,
        );
      }
      onBridgeChanged();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      sending = false;
      syncComposer();
    }
  }

  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitPrompt();
  });

  input.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitPrompt();
    }
  });

  function renderApprovalCard(req: ApprovalRequest): HTMLElement {
    const card = element('article', 'bridge-approval-card');
    card.dataset.provider = req.agent;
    const head = element('div', 'bridge-card-head');
    head.append(
      agentMascot(req.agent),
      element('strong', '', `${agentNames[req.agent]} · Approve ${req.tool}?`),
      element('span', 'bridge-card-meta', req.project),
    );
    const body = element('p', 'bridge-card-body', req.summary);
    const actions = element('div', 'bridge-card-actions');
    const act = (label: string, decision: ApprovalDecision, cls: string) => {
      const btn = button(label, cls);
      btn.addEventListener('click', () => {
        actions
          .querySelectorAll('button')
          .forEach((b) => ((b as HTMLButtonElement).disabled = true));
        void respondApproval(req.id, decision)
          .then(() => {
            onBridgeChanged();
            announce(
              decision === 'allow'
                ? `Allowed ${req.tool} in ${agentNames[req.agent]}.`
                : decision === 'deny'
                  ? `Denied ${req.tool}.`
                  : `Deferred to ${agentNames[req.agent]}.`,
            );
          })
          .catch((error) => announce(errorMessage(error), true));
      });
      return btn;
    };
    actions.append(
      act('Allow', 'allow', 'task-button task-focus-button'),
      act('Deny', 'deny', 'task-button bridge-deny-btn'),
      act('In app', 'defer', 'task-button'),
    );
    card.append(head, body, actions);
    return card;
  }

  function renderExchangeCard(item: PromptExchange, now: number): HTMLElement {
    const card = element('article', `bridge-exchange is-${item.status}`);
    card.dataset.provider = item.agent;
    const head = element('div', 'bridge-card-head');
    head.append(
      agentMascot(item.agent),
      element(
        'strong',
        '',
        item.project
          ? `${agentNames[item.agent]} · ${item.project}`
          : agentNames[item.agent],
      ),
      element(
        'span',
        'bridge-card-meta',
        item.status === 'running'
          ? 'Thinking…'
          : relativeTime(item.finishedAt ?? item.createdAt, now),
      ),
    );
    const q = element('p', 'bridge-prompt-line', `You: ${item.prompt}`);
    card.append(head, q);
    if (item.reply) {
      card.append(element('p', 'bridge-reply-line', item.reply));
      const actions = element('div', 'bridge-card-actions');
      const copyBtn = button('Copy reply', 'task-button');
      copyBtn.addEventListener('click', () => {
        void copyPlainText(item.reply!)
          .then(() => announce('Copied reply.'))
          .catch((error) => announce(errorMessage(error), true));
      });
      const followBtn = button('Follow up', 'task-button task-focus-button');
      followBtn.addEventListener('click', () => {
        setTarget({
          agent: item.agent,
          session: item.session,
          project: item.project,
        });
      });
      actions.append(followBtn, copyBtn);
      card.append(actions);
    }
    return card;
  }

  function renderAlertCard(alert: AgentAlert, now: number): HTMLElement {
    const card = element('article', `bridge-alert-card is-${alert.level}`);
    const head = element('div', 'bridge-card-head');
    if (alert.agent) head.append(agentMascot(alert.agent));
    head.append(
      element(
        'strong',
        '',
        alert.project ? `${alert.title} · ${alert.project}` : alert.title,
      ),
      element('span', 'bridge-card-meta', relativeTime(alert.createdAt, now)),
    );
    const body = element('p', 'bridge-card-body', alert.message);
    const actions = element('div', 'bridge-card-actions');
    if (alert.agent) {
      const replyBtn = button('Reply', 'task-button task-focus-button');
      replyBtn.addEventListener('click', () => {
        setTarget({
          agent: alert.agent!,
          session: alert.session,
          project: alert.project,
        });
      });
      actions.append(replyBtn);
    }
    const dismissBtn = button('Dismiss', 'task-button');
    dismissBtn.addEventListener('click', () => {
      dismissBtn.disabled = true;
      void dismissAgentAlert(alert.id)
        .then(() => onBridgeChanged())
        .catch((error) => announce(errorMessage(error), true));
    });
    actions.append(dismissBtn);
    card.append(head, body, actions);
    return card;
  }

  function renderControls(next: BridgeSnapshot) {
    const key = JSON.stringify([next.prefs, prefBusy]);
    if (controlsKey === key) return;
    controlsKey = key;

    const toggleChip = (
      label: string,
      enabled: boolean,
      title: string,
      onToggle: () => Promise<void>,
    ) => {
      const btn = button(
        enabled ? `${label} ✓` : label,
        `bridge-toggle-chip ${enabled ? 'is-on' : ''}`,
      );
      btn.title = title;
      btn.disabled = prefBusy;
      btn.addEventListener('click', () => {
        if (prefBusy) return;
        prefBusy = true;
        renderControls(next);
        void onToggle()
          .then(() => onBridgeChanged())
          .catch((error) => announce(errorMessage(error), true))
          .finally(() => {
            prefBusy = false;
            if (bridge) renderControls(bridge);
          });
      });
      return btn;
    };

    togglesRow.replaceChildren(
      toggleChip(
        'Alerts',
        next.prefs.messageAlerts,
        'Show short agent reply & error previews above your pet',
        async () => {
          const updated = await setAgentBridgePrefs({
            messageAlerts: !next.prefs.messageAlerts,
          });
          announce(
            updated.messageAlerts
              ? 'Pet message alerts allowed.'
              : 'Pet message alerts paused.',
          );
        },
      ),
      toggleChip(
        'Approvals',
        next.prefs.interactiveApprovals,
        'Allow/Deny Claude & Codex permission prompts directly on your pet',
        async () => {
          const updated = await setAgentBridgePrefs({
            interactiveApprovals: !next.prefs.interactiveApprovals,
          });
          announce(
            updated.interactiveApprovals
              ? 'Interactive pet approvals allowed. Restart Claude/Codex to apply.'
              : 'Interactive pet approvals paused.',
          );
        },
      ),
      toggleChip(
        'Banners',
        next.prefs.nativeNotifications,
        'Also display native macOS notification banners',
        async () => {
          const updated = await setAgentBridgePrefs({
            nativeNotifications: !next.prefs.nativeNotifications,
          });
          announce(
            updated.nativeNotifications
              ? 'macOS alert banners enabled.'
              : 'macOS alert banners turned off.',
          );
        },
      ),
    );

    const testAlertBtn = button('Test alert', 'bridge-util-btn');
    testAlertBtn.addEventListener('click', () => {
      void sendTestAgentAlert('alert')
        .then(() => {
          onBridgeChanged();
          announce(
            'Sent a test alert bubble — close pocket to see it on your pet!',
          );
        })
        .catch((error) => announce(errorMessage(error), true));
    });
    const testApprovalBtn = button('Test approve', 'bridge-util-btn');
    testApprovalBtn.addEventListener('click', () => {
      void sendTestAgentAlert('approval')
        .then(() => {
          onBridgeChanged();
          announce('Sent a test Allow/Deny approval prompt.');
        })
        .catch((error) => announce(errorMessage(error), true));
    });
    const copyCliBtn = button('Copy CLI', 'bridge-util-btn');
    copyCliBtn.title =
      'Copy --buddy-alert command any agent or script can run to alert your pet';
    copyCliBtn.addEventListener('click', () => {
      void copyPlainText(next.prefs.alertCommand)
        .then(() => announce('Copied --buddy-alert command.'))
        .catch((error) => announce(errorMessage(error), true));
    });
    utilRow.replaceChildren(testAlertBtn, testApprovalBtn, copyCliBtn);
  }

  function render(next: BridgeSnapshot | null) {
    bridge = next;
    if (!next) return;
    // Default to the first agent that has a working local CLI.
    if (!pickedDefault) {
      pickedDefault = true;
      const best =
        next.capabilities.find((c) => c.mode === 'cli') ??
        next.capabilities.find((c) => c.canPrompt);
      if (best) selectedAgent = best.agent;
    }
    syncComposer();
    renderControls(next);

    const now = Date.now();
    const nextApprovalsKey = JSON.stringify(next.approvals);
    approvalsWrap.hidden = next.approvals.length === 0;
    if (approvalsKey !== nextApprovalsKey) {
      approvalsKey = nextApprovalsKey;
      approvalsWrap.replaceChildren(
        ...next.approvals.map((req) => renderApprovalCard(req)),
      );
    }

    clearAlertsBtn.hidden = next.alerts.length === 0;
    const nextFeedKey = JSON.stringify([next.exchanges, next.alerts]);
    if (feedKey !== nextFeedKey) {
      feedKey = nextFeedKey;
      const nodes: HTMLElement[] = [
        ...next.exchanges.map((ex) => renderExchangeCard(ex, now)),
        ...next.alerts.map((al) => renderAlertCard(al, now)),
      ];
      if (nodes.length === 0) {
        feedList.replaceChildren(feedEmpty);
      } else {
        feedList.replaceChildren(...nodes);
      }
    }
  }

  function setTarget(target?: AskTarget) {
    if (target) {
      selectedAgent = target.agent;
      activeSession = target.session ?? null;
      activeProject = target.project ?? null;
      pickedDefault = true;
      syncComposer();
    }
    requestAnimationFrame(() => input.focus({ preventScroll: true }));
  }

  syncComposer();
  return { panel, render, setTarget };
}
