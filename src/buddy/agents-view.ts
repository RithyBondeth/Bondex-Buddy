import {
  connectAgent,
  connectAllAgents,
  handoffAgent,
  setAgentTokenUsage,
} from './api';
import { createAgentAskView } from './agent-ask-view';
import {
  button,
  element,
  emptyState,
  errorMessage,
  type Announce,
} from './dom';
import { handoffsView } from './handoffs-view';
import { agentMascot } from './mascots';
import {
  agentNames,
  formatTokensCompact,
  relativeTime,
  statusLabels,
  type AgentConnection,
  type AgentKind,
  type AgentProject,
  type AgentRateLimits,
  type AgentSession,
  type AgentSnapshot,
  type AgentTokens,
  type AskTarget,
  type BridgeSnapshot,
  type RateLimitWindow,
} from './model';

const numbers = new Intl.NumberFormat();

function metric(label: string, value: string | number) {
  const row = element('div', 'agent-metric');
  row.append(
    element('dt', '', label),
    element(
      'dd',
      '',
      typeof value === 'number' ? numbers.format(value) : value,
    ),
  );
  return row;
}

function tokenMetrics(tokens: AgentTokens, label: string) {
  return [
    metric(label, formatTokensCompact(tokens.total)),
    ...(tokens.input === null
      ? []
      : [metric('Input', formatTokensCompact(tokens.input))]),
    ...(tokens.cached
      ? [metric('Cached', formatTokensCompact(tokens.cached))]
      : []),
    ...(tokens.output === null
      ? []
      : [metric('Output', formatTokensCompact(tokens.output))]),
  ];
}

function tokenAvailability(agent: AgentKind, enabled: boolean) {
  if (agent === 'cursor')
    return 'Token totals are unavailable from Cursor transcripts.';
  if ((agent === 'codex' || agent === 'claude') && !enabled)
    return 'Token counts are paused.';
  return 'Waiting for token counts from this agent.';
}

function clockTime(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600)
    return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

function resetCountdown(resetsAtMs: number | null, now: number): string {
  if (!resetsAtMs) return '';
  const diff = resetsAtMs - now;
  if (diff <= 0) return 'Resets soon';
  const mins = Math.ceil(diff / 60_000);
  if (mins < 60) return `Resets in ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `Resets in ${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `Resets in ${days}d ${hours % 24}h`;
}

function windowLabel(minutes: number | null, fallback: string): string {
  if (!minutes) return fallback;
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return days === 7 ? 'Weekly limit' : `${days}d window`;
  }
  if (minutes >= 60) return `${Math.round(minutes / 60)}h window`;
  return `${minutes}m window`;
}

function limitLevel(percent: number): string {
  if (percent >= 90) return 'is-high';
  if (percent >= 75) return 'is-warm';
  return '';
}

function sessionCard(agent: AgentKind, onAllowTokens?: () => Promise<void>) {
  const item = element('article', 'agent-session');
  item.dataset.provider = agent;
  const top = element('div', 'agent-session-top');
  const avatar = element('div', 'agent-avatar');
  avatar.append(agentMascot(agent));
  const identity = element('div', 'session-identity');
  const name = element('span', 'session-agent', agentNames[agent]);
  const project = element('h3');
  identity.append(name, project);
  const status = element('span', 'status-pill');
  top.append(avatar, identity, status);

  const activity = element('p', 'session-activity');
  const footer = element('summary', 'session-metrics');
  const requests = element('span', 'session-requests');
  requests.title = 'Requests observed in this session';
  const elapsed = element('span', 'session-elapsed');
  footer.append(
    requests,
    elapsed,
    element('span', 'session-detail-label', 'Details'),
  );
  const details = element('details', 'session-details');
  const info = element('dl', 'agent-metrics');
  const tokenNoteWrap = element('div', 'agent-token-row');
  const tokenNote = element('p', 'agent-token-note');
  const allowTokensBtn = button(
    'Allow token counts',
    'task-button task-focus-button',
  );
  allowTokensBtn.hidden = true;
  allowTokensBtn.addEventListener('click', () => {
    if (!onAllowTokens) return;
    allowTokensBtn.disabled = true;
    void onAllowTokens().finally(() => {
      allowTokensBtn.disabled = false;
    });
  });
  tokenNoteWrap.append(tokenNote, allowTokensBtn);
  details.append(footer, info, tokenNoteWrap);
  item.append(top, activity, details);
  let detailKey = '';

  return {
    item,
    update(session: AgentSession, now: number, tokenUsageEnabled: boolean) {
      item.dataset.status = session.status;
      project.textContent = session.project;
      project.title = session.project;
      status.textContent = statusLabels[session.status];
      activity.textContent = session.activity;
      const { usage } = session;
      requests.textContent =
        agent === 'antigravity'
          ? `${usage.modelCalls} model call${usage.modelCalls === 1 ? '' : 's'}`
          : `${session.requests} request${session.requests === 1 ? '' : 's'}`;
      const sinceSignal = relativeTime(session.updatedAt, now).toLowerCase();
      elapsed.textContent =
        session.turnStartedAt === null
          ? `Signal ${sinceSignal}`
          : `${clockTime(now - session.turnStartedAt)} elapsed`;
      const key = JSON.stringify([
        session.model,
        usage,
        sinceSignal,
        tokenUsageEnabled,
      ]);
      if (detailKey !== key) {
        detailKey = key;
        info.replaceChildren(
          metric('Model', session.model ?? 'Waiting for model'),
          metric('Last signal', sinceSignal),
          metric('Tool calls', usage.toolCalls),
          ...(agent === 'cursor'
            ? [
                metric('Tool failures', usage.toolFailures),
                ...(usage.thinkingMs
                  ? [metric('Reported thinking', clockTime(usage.thinkingMs))]
                  : []),
              ]
            : []),
          ...(agent === 'gemini'
            ? [metric('Model calls', usage.modelCalls)]
            : []),
          ...(usage.tokens
            ? tokenMetrics(
                usage.tokens,
                usage.recentTokensOnly ? 'Recent tokens' : 'Session tokens',
              )
            : []),
        );
        tokenNoteWrap.hidden = usage.tokens !== null;
        tokenNote.textContent = tokenAvailability(agent, tokenUsageEnabled);
        allowTokensBtn.hidden =
          !onAllowTokens ||
          tokenUsageEnabled ||
          (agent !== 'codex' && agent !== 'claude');
      }
    },
  };
}

function projectCard(
  project: AgentProject,
  now: number,
  announce: Announce,
  onAsk?: (target: AskTarget) => void,
): HTMLElement {
  const card = element('article', 'project-card');
  card.dataset.provider = project.latestAgent;
  if (project.live) card.classList.add('is-live');

  const top = element('div', 'project-card-top');
  const mascots = element('div', 'project-mascots');
  for (const agent of project.agents.slice(0, 3)) {
    const badge = element('span', 'project-mascot-wrap');
    badge.title = agentNames[agent];
    badge.append(agentMascot(agent));
    mascots.append(badge);
  }
  const heading = element('div', 'project-heading-copy');
  const nameEl = element('h3', '', project.name);
  nameEl.title = project.name;
  const subEl = element(
    'span',
    'project-agents-line',
    project.agents.map((a) => agentNames[a]).join(' · '),
  );
  heading.append(nameEl, subEl);
  const right = element(
    'span',
    `project-time ${project.live ? 'is-live' : ''}`,
    project.live ? 'Live' : relativeTime(project.lastActiveAt, now),
  );
  top.append(mascots, heading, right);

  const pills = element('div', 'project-pills');
  if (project.model) {
    const modelPill = element('span', 'project-pill is-model', project.model);
    modelPill.title = `Model: ${project.model}`;
    pills.append(modelPill);
  }
  if (project.tokens) {
    pills.append(
      element(
        'span',
        'project-pill is-tokens',
        `${formatTokensCompact(project.tokens.total)} tok`,
      ),
    );
  }
  pills.append(
    element(
      'span',
      'project-pill',
      `${project.sessions} ${project.sessions === 1 ? 'session' : 'sessions'}`,
    ),
  );
  if (project.toolCalls > 0) {
    pills.append(element('span', 'project-pill', `${project.toolCalls} tools`));
  }

  const details = element('details', 'session-details project-details');
  const summary = element('summary', 'project-details-summary');
  summary.append(
    element(
      'span',
      '',
      `${project.requests} ${project.requests === 1 ? 'request' : 'requests'}`,
    ),
    element('span', 'session-detail-label', 'Breakdown'),
  );
  const dl = element('dl', 'agent-metrics');
  if (project.model) dl.append(metric('Latest model', project.model));
  dl.append(
    metric('Last active', relativeTime(project.lastActiveAt, now)),
    metric('Sessions (7d)', project.sessions),
    metric('Tool calls', project.toolCalls),
  );
  if (project.tokens) {
    dl.append(...tokenMetrics(project.tokens, 'Total tokens'));
  }

  const actions = element('div', 'project-actions');
  if (onAsk) {
    const askBtn = button('Ask', 'task-button');
    askBtn.addEventListener('click', () => {
      onAsk({
        agent: project.latestAgent,
        session: project.latestSession,
        project: project.name,
      });
    });
    actions.append(askBtn);
  }
  const resumeLabel =
    project.latestAgent === 'codex'
      ? 'Open Codex'
      : project.latestAgent === 'cursor'
        ? 'Copy ID'
        : 'Copy resume';
  const resumeBtn = button(resumeLabel, 'task-button task-focus-button');
  resumeBtn.addEventListener('click', async () => {
    resumeBtn.disabled = true;
    try {
      announce(
        await handoffAgent({
          agent: project.latestAgent,
          session: project.latestSession,
        }),
      );
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      resumeBtn.disabled = false;
    }
  });
  actions.append(resumeBtn);
  details.append(summary, dl, actions);

  card.append(top, pills, details);
  return card;
}

function renderRateLimitRow(
  label: string,
  win: RateLimitWindow,
  now: number,
): HTMLElement {
  const row = element('div', `limit-row ${limitLevel(win.usedPercent)}`);
  const head = element('div', 'limit-row-head');
  head.append(
    element('strong', '', label),
    element('span', 'limit-pct', `${Math.round(win.usedPercent)}%`),
  );
  const bar = element('div', 'vital-bar');
  const fill = element('div');
  fill.style.transform = `scaleX(${Math.max(0, Math.min(1, win.usedPercent / 100))})`;
  bar.append(fill);
  const reset = resetCountdown(win.resetsAtMs, now);
  row.append(head, bar);
  if (reset) row.append(element('small', 'limit-reset', reset));
  return row;
}

function agentUsagePanel(
  onAllowTokens?: () => Promise<void>,
  onConnectOne?: (agent: AgentKind) => Promise<void>,
) {
  const panel = element('div', 'agent-usage-list');
  let key = '';
  return {
    panel,
    clear() {
      key = '';
      panel.replaceChildren(
        emptyState(
          'Agent usage is unavailable',
          'Buddy will check again in a moment.',
        ),
      );
    },
    render(snapshot: AgentSnapshot) {
      const now = Date.now();
      const next = JSON.stringify([
        snapshot.connections,
        snapshot.usage,
        snapshot.totals,
        snapshot.rateLimits,
        snapshot.tokenUsageEnabled,
      ]);
      if (next === key) return;
      key = next;

      const nodes: HTMLElement[] = [];

      // 1. Grand Totals Hero Card
      const totals = snapshot.totals;
      const hero = element('article', 'usage-hero');
      const heroTop = element('div', 'usage-hero-top');
      const heroLeft = element('div');
      heroLeft.append(
        element('span', 'vital-label', '7-Day Total Usage'),
        element(
          'strong',
          'usage-hero-value',
          totals.tokens
            ? `${formatTokensCompact(totals.tokens.total)} tok`
            : `${totals.sessions} sessions`,
        ),
      );
      const heroStats = element('div', 'usage-hero-stats');
      heroStats.append(
        element('span', '', `${totals.projects} proj`),
        element('span', '', `${totals.sessions} sess`),
        element('span', '', `${totals.toolCalls} tools`),
      );
      heroTop.append(heroLeft, heroStats);
      hero.append(heroTop);

      if (totals.tokens && totals.tokens.total > 0) {
        const cached = totals.tokens.cached ?? 0;
        const freshIn = Math.max(0, (totals.tokens.input ?? 0) - cached);
        const out = totals.tokens.output ?? 0;
        const sum = Math.max(1, freshIn + cached + out);
        const breakdownBar = element('div', 'token-split-bar');
        const segIn = element('span', 'seg-in');
        segIn.style.width = `${(freshIn / sum) * 100}%`;
        const segCache = element('span', 'seg-cache');
        segCache.style.width = `${(cached / sum) * 100}%`;
        const segOut = element('span', 'seg-out');
        segOut.style.width = `${(out / sum) * 100}%`;
        breakdownBar.append(segIn, segCache, segOut);

        const legend = element('div', 'token-split-legend');
        legend.append(
          element('span', 'leg-in', `In ${formatTokensCompact(freshIn)}`),
          ...(cached > 0
            ? [
                element(
                  'span',
                  'leg-cache',
                  `Cached ${formatTokensCompact(cached)}`,
                ),
              ]
            : []),
          element('span', 'leg-out', `Out ${formatTokensCompact(out)}`),
        );
        hero.append(breakdownBar, legend);
      }
      nodes.push(hero);

      // 2. Plan Rate Limits (e.g., Codex 5h & Weekly windows)
      for (const limits of snapshot.rateLimits) {
        if (!limits.primary && !limits.secondary) continue;
        nodes.push(renderRateLimitCard(limits, now));
      }

      // 3. Per-provider usage cards (connected first, then detected)
      const ordered = [...snapshot.connections].sort(
        (a, b) =>
          Number(b.installed) - Number(a.installed) ||
          Number(b.detected) - Number(a.detected),
      );
      for (const { agent, installed, detected } of ordered) {
        const card = element('article', 'provider-usage');
        card.dataset.provider = agent;
        const headerRow = element('div', 'provider-usage-header');
        const title = element('h3', 'provider-usage-name');
        title.append(
          agentMascot(agent),
          element('span', '', agentNames[agent]),
        );
        const u = snapshot.usage.find((entry) => entry.agent === agent);
        headerRow.append(title);
        if (u?.primaryModel) {
          headerRow.append(
            element('span', 'project-pill is-model', u.primaryModel),
          );
        } else if (!installed && detected && onConnectOne) {
          const allowBtn = button('Allow', 'task-button task-focus-button');
          allowBtn.addEventListener('click', () => {
            allowBtn.disabled = true;
            void onConnectOne(agent).finally(() => {
              allowBtn.disabled = false;
            });
          });
          headerRow.append(allowBtn);
        }
        card.append(headerRow);

        if (!installed || !u?.sessions) {
          card.append(
            element(
              'p',
              'agent-token-note',
              installed
                ? 'Allowed · No local sessions in the last 7 days.'
                : detected
                  ? 'Detected on this computer · Click Allow to track.'
                  : 'Not connected',
            ),
          );
          nodes.push(card);
          continue;
        }

        const info = element('dl', 'agent-metrics');
        info.append(
          metric('Projects · Sessions', `${u.projects} · ${u.sessions}`),
          agent === 'antigravity'
            ? metric('Model calls', u.modelCalls)
            : metric('Requests', u.requests),
          metric('Tool calls', u.toolCalls),
        );
        if (u.lastActiveAt) {
          info.append(metric('Last active', relativeTime(u.lastActiveAt, now)));
        }
        if (agent === 'cursor') {
          info.append(metric('Tool failures', u.toolFailures));
          if (u.thinkingMs)
            info.append(metric('Reported thinking', clockTime(u.thinkingMs)));
        }
        const tok = u.totalTokens ?? u.latestTokens;
        if (tok) {
          info.append(...tokenMetrics(tok, '7d tokens'));
        }
        card.append(info);

        if (u.topProjects.length) {
          const chips = element('div', 'provider-project-chips');
          for (const projName of u.topProjects) {
            chips.append(element('span', 'project-pill', projName));
          }
          card.append(chips);
        }

        if (!tok) {
          const row = element('div', 'agent-token-row');
          row.append(
            element(
              'p',
              'agent-token-note',
              tokenAvailability(agent, snapshot.tokenUsageEnabled),
            ),
          );
          if (
            onAllowTokens &&
            !snapshot.tokenUsageEnabled &&
            (agent === 'codex' || agent === 'claude')
          ) {
            const btn = button('Allow', 'task-button task-focus-button');
            btn.addEventListener('click', () => {
              btn.disabled = true;
              void onAllowTokens().finally(() => {
                btn.disabled = false;
              });
            });
            row.append(btn);
          }
          card.append(row);
        }
        nodes.push(card);
      }

      panel.replaceChildren(...nodes);
    },
  };
}

function renderRateLimitCard(
  limits: AgentRateLimits,
  now: number,
): HTMLElement {
  const card = element('article', 'provider-usage limits-card');
  card.dataset.provider = limits.agent;
  const top = element('div', 'provider-usage-header');
  const title = element('h3', 'provider-usage-name');
  title.append(
    agentMascot(limits.agent),
    element('span', '', `${agentNames[limits.agent]} plan limits`),
  );
  top.append(title);
  if (limits.plan) {
    top.append(element('span', 'plan-pill', limits.plan.toUpperCase()));
  }
  card.append(top);
  if (limits.primary) {
    card.append(
      renderRateLimitRow(
        windowLabel(limits.primary.windowMinutes, 'Primary limit'),
        limits.primary,
        now,
      ),
    );
  }
  if (limits.secondary) {
    card.append(
      renderRateLimitRow(
        windowLabel(limits.secondary.windowMinutes, 'Weekly limit'),
        limits.secondary,
        now,
      ),
    );
  }
  return card;
}

export function agentsView(
  announce: Announce,
  dismiss?: (item: AgentSession) => void,
  onPermissionsChanged?: () => void,
) {
  const section = element('section', 'agents-view');
  section.id = 'agents-panel';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'agents-tab');

  const subnav = element('div', 'sub-tabs agent-subtabs');
  subnav.setAttribute('role', 'tablist');
  subnav.setAttribute('aria-label', 'Agent views');
  type Mode = 'ask' | 'work' | 'usage' | 'handoffs';
  const subButtons = new Map<Mode, HTMLButtonElement>();
  for (const [id, label] of [
    ['ask', 'Ask'],
    ['work', 'Projects'],
    ['usage', 'Usage'],
    ['handoffs', 'Handoffs'],
  ] as [Mode, string][]) {
    const btn = button(label, 'sub-tab');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(id === 'work'));
    btn.addEventListener('click', () => show(id));
    subnav.append(btn);
    subButtons.set(id, btn);
  }

  const detectedBanner = element('div', 'agent-detect-banner');
  detectedBanner.hidden = true;

  const summaryStrip = button('', 'agents-summary-strip');
  summaryStrip.hidden = true;
  summaryStrip.title = 'Open full usage & plan limits';
  summaryStrip.addEventListener('click', () => show('usage'));

  const workPane = element('div', 'agents-work-pane');
  const liveList = element('div', 'agent-sessions');
  const projectsHeading = element('p', 'agents-group-label', 'Recent projects');
  projectsHeading.hidden = true;
  const projectsList = element('div', 'agent-projects-list');
  workPane.append(summaryStrip, liveList, projectsHeading, projectsList);

  let allowBusy = false;

  async function allowTokenCounts() {
    if (allowBusy) return;
    allowBusy = true;
    try {
      await setAgentTokenUsage(true);
      announce('Local token counters allowed.');
      onPermissionsChanged?.();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      allowBusy = false;
    }
  }

  async function runConnectAll(targets?: AgentKind[]) {
    if (allowBusy) return;
    allowBusy = true;
    render(snapshot);
    try {
      const res = await connectAllAgents(targets);
      if (res.connected.length) {
        announce(
          `Allowed ${res.connected.map((a) => agentNames[a]).join(', ')}. Loading local projects & usage…`,
        );
      } else if (res.failed.length) {
        announce(res.failed[0].error, true);
      }
      onPermissionsChanged?.();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      allowBusy = false;
    }
  }

  async function runConnectOne(agent: AgentKind) {
    if (allowBusy) return;
    allowBusy = true;
    render(snapshot);
    try {
      await connectAgent(agent, true);
      announce(`${agentNames[agent]} allowed.`);
      onPermissionsChanged?.();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      allowBusy = false;
    }
  }

  const ask = createAgentAskView(announce, () => onPermissionsChanged?.());
  ask.panel.hidden = true;
  const usage = agentUsagePanel(allowTokenCounts, runConnectOne);
  usage.panel.hidden = true;
  const handoffs = handoffsView(announce, dismiss);
  handoffs.panel.hidden = true;

  const connectedEmpty = emptyState(
    'No recent projects yet',
    'Start a session in any allowed agent to see live work, projects, and tokens here.',
  );
  const unavailable = emptyState(
    'Agent activity is unavailable',
    'Buddy will check again in a moment.',
  );

  section.append(
    subnav,
    detectedBanner,
    ask.panel,
    workPane,
    usage.panel,
    handoffs.panel,
  );

  const cards = new Map<string, ReturnType<typeof sessionCard>>();
  let snapshot: AgentSnapshot | null | undefined;
  let bridgeSnapshot: BridgeSnapshot | null = null;
  let mode: Mode = 'work';
  let setupKey = '';
  let bannerKey = '';
  let projectsKey = '';
  let setupCardNode: HTMLElement | null = null;

  function buildAllowAgentsCard(connections: AgentConnection[]): HTMLElement {
    const detected = connections.filter((c) => c.detected && !c.error);
    const others = connections.filter((c) => !c.detected && !c.error);
    const card = element('div', 'allow-card');
    const mascots = element('div', 'allow-mascots');
    const shownForIcons = detected.length ? detected : connections;
    for (const c of shownForIcons) mascots.append(agentMascot(c.agent));
    card.append(mascots);

    if (detected.length) {
      card.append(
        element(
          'h3',
          '',
          `Found ${detected.length} coding ${detected.length === 1 ? 'agent' : 'agents'}`,
        ),
        element(
          'p',
          '',
          `Click Allow to see your projects, models, tokens, and live status for ${detected.map((c) => agentNames[c.agent]).join(', ')}.`,
        ),
      );
      const allowAll = button(
        detected.length === 1
          ? `Allow ${agentNames[detected[0].agent]}`
          : `Allow & Connect All (${detected.length})`,
        'allow-card-button',
      );
      allowAll.disabled = allowBusy;
      allowAll.addEventListener(
        'click',
        () => void runConnectAll(detected.map((c) => c.agent)),
      );
      card.append(allowAll);
    } else {
      card.append(
        element('h3', '', 'Allow AI Agents'),
        element(
          'p',
          '',
          'Click Allow on any coding agent you use to see projects, models, usage, and live handoffs.',
        ),
      );
    }

    const individual =
      detected.length > 1 ? detected : detected.length ? [] : connections;
    if (individual.length) {
      const chips = element('div', 'allow-agent-chips');
      for (const c of individual) {
        const chip = button(`Allow ${agentNames[c.agent]}`, 'task-button');
        chip.disabled = allowBusy;
        chip.addEventListener('click', () => void runConnectOne(c.agent));
        chips.append(chip);
      }
      card.append(chips);
    }

    if (detected.length && others.length) {
      const more = element('details', 'allow-more-agents');
      more.append(element('summary', '', `Other agents (${others.length})`));
      const chips = element('div', 'allow-agent-chips');
      for (const c of others) {
        const chip = button(`Allow ${agentNames[c.agent]}`, 'task-button');
        chip.disabled = allowBusy;
        chip.addEventListener('click', () => void runConnectOne(c.agent));
        chips.append(chip);
      }
      more.append(chips);
      card.append(more);
    }
    return card;
  }

  function syncDetectedBanner(connections: AgentConnection[]) {
    const anyConnected = connections.some((c) => c.installed);
    const pending = connections.filter(
      (c) => c.detected && !c.installed && !c.error,
    );
    const showBanner = mode === 'work' && anyConnected && pending.length > 0;
    detectedBanner.hidden = !showBanner;
    if (!showBanner) {
      bannerKey = '';
      return;
    }
    const key = JSON.stringify([pending.map((p) => p.agent), allowBusy]);
    if (bannerKey === key) return;
    bannerKey = key;
    const text = element(
      'span',
      '',
      `Also found ${pending.map((p) => agentNames[p.agent]).join(', ')}`,
    );
    const allowBtn = button(
      pending.length === 1 ? 'Allow' : `Allow (${pending.length})`,
      'task-button task-focus-button',
    );
    allowBtn.disabled = allowBusy;
    allowBtn.addEventListener(
      'click',
      () => void runConnectAll(pending.map((p) => p.agent)),
    );
    detectedBanner.replaceChildren(text, allowBtn);
  }

  function show(next: Mode) {
    mode = next;
    for (const [id, btn] of subButtons) {
      btn.setAttribute('aria-selected', String(id === next));
    }
    ask.panel.hidden = mode !== 'ask';
    workPane.hidden = mode !== 'work';
    usage.panel.hidden = mode !== 'usage';
    handoffs.panel.hidden = mode !== 'handoffs';
    if (snapshot) syncDetectedBanner(snapshot.connections);
    else detectedBanner.hidden = true;
    if (mode === 'ask' && bridgeSnapshot) ask.render(bridgeSnapshot);
    if (mode === 'usage' && snapshot) usage.render(snapshot);
    if (mode === 'handoffs') handoffs.render(snapshot?.handoffs ?? []);
  }

  function openAsk(target?: AskTarget) {
    show('ask');
    ask.setTarget(target);
  }

  function render(next: AgentSnapshot | null | undefined) {
    snapshot = next;
    show(mode);
    const handoffCount = next?.handoffs?.length ?? 0;
    const handoffBtn = subButtons.get('handoffs')!;
    handoffBtn.textContent = handoffCount
      ? `Handoffs (${handoffCount})`
      : 'Handoffs';
    handoffBtn.classList.toggle('has-dot', handoffCount > 0);

    if (next === undefined) return;
    if (next === null) {
      summaryStrip.hidden = true;
      projectsHeading.hidden = true;
      projectsList.replaceChildren();
      cards.clear();
      if (liveList.firstChild !== unavailable)
        liveList.replaceChildren(unavailable);
      usage.clear();
      return;
    }

    if (!usage.panel.hidden) usage.render(next);

    const now = Date.now();
    const anyConnected = next.connections.some(({ installed }) => installed);
    const projects = next.projects ?? [];
    const totals = next.totals ?? {
      sessions: 0,
      projects: projects.length,
      requests: 0,
      toolCalls: 0,
      tokens: null,
    };

    // Update top summary strip
    const working = next.sessions.filter(
      ({ status }) => status === 'working',
    ).length;
    const waiting = next.sessions.filter(
      ({ status }) => status === 'needsInput',
    ).length;
    summaryStrip.hidden =
      !anyConnected || (totals.sessions === 0 && working + waiting === 0);
    if (!summaryStrip.hidden) {
      const liveText =
        working || waiting
          ? [
              working ? `${working} live` : '',
              waiting ? `${waiting} waiting` : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : `${totals.projects} ${totals.projects === 1 ? 'project' : 'projects'}`;
      const tokText = totals.tokens
        ? `${formatTokensCompact(totals.tokens.total)} tok`
        : `${totals.sessions} sess`;
      summaryStrip.replaceChildren(
        element(
          'span',
          `summary-lead ${working + waiting ? 'is-live' : ''}`,
          liveText,
        ),
        element(
          'span',
          'summary-meta',
          `${totals.sessions} sess · ${tokText} ›`,
        ),
      );
    }

    // Render live sessions
    const keys = new Set<string>();
    const liveItems: HTMLElement[] = next.sessions.map((session) => {
      const key = `${session.agent}:${session.session}`;
      keys.add(key);
      let card = cards.get(key);
      if (!card) {
        card = sessionCard(session.agent, allowTokenCounts);
        cards.set(key, card);
      }
      card.update(session, now, next.tokenUsageEnabled);
      return card.item;
    });
    for (const key of cards.keys()) {
      if (!keys.has(key)) cards.delete(key);
    }

    if (!anyConnected) {
      projectsHeading.hidden = true;
      projectsList.replaceChildren();
      const nextSetupKey = JSON.stringify([next.connections, allowBusy]);
      if (!setupCardNode || setupKey !== nextSetupKey) {
        setupKey = nextSetupKey;
        setupCardNode = buildAllowAgentsCard(next.connections);
      }
      if (
        liveList.firstChild !== setupCardNode ||
        liveList.childElementCount !== 1
      )
        liveList.replaceChildren(setupCardNode);
      return;
    }

    if (
      liveList.childElementCount !== liveItems.length ||
      liveItems.some((item, index) => liveList.children[index] !== item)
    ) {
      liveList.replaceChildren(...liveItems);
    }

    // Render recent projects (avoid flickering open <details> by keying on data)
    const nextProjectsKey = JSON.stringify(projects);
    projectsHeading.hidden = projects.length === 0;
    if (!projects.length && !liveItems.length) {
      projectsKey = '';
      if (projectsList.firstChild !== connectedEmpty)
        projectsList.replaceChildren(connectedEmpty);
    } else if (projectsKey !== nextProjectsKey) {
      projectsKey = nextProjectsKey;
      projectsList.replaceChildren(
        ...projects.map((proj) => projectCard(proj, now, announce, openAsk)),
      );
    }
  }

  function renderBridge(next: BridgeSnapshot | null) {
    bridgeSnapshot = next;
    const count = (next?.approvals.length ?? 0) + (next?.alerts.length ?? 0);
    const askBtn = subButtons.get('ask')!;
    askBtn.textContent = count ? `Ask (${count})` : 'Ask';
    askBtn.classList.toggle('has-dot', count > 0);
    ask.render(next);
  }

  return {
    section,
    render,
    renderBridge,
    openAsk,
    showHandoffs() {
      show('handoffs');
    },
  };
}
