import { clipboardView } from './clipboard-view';
import { agentsView } from './agents-view';
import { createCommandPalette, type CommandItem } from './command-bar';
import { createQuickSetup } from './quick-setup';
import { button, element, errorMessage } from './dom';
import { icon } from './icons';
import type {
  AgentSession,
  AgentSnapshot,
  AskTarget,
  BridgeSnapshot,
  KeepAwakeStatus,
  Snippet,
} from './model';
import { notesView } from './notes-view';
import { systemView, type SystemSubTab } from './system-view';
import { copyPlainText, native, sendTestAgentAlert } from './api';
import type { FocusTask } from '../engine/tasks';
import type { FocusDay } from '../engine/focus-day';
import type { TimerPhase } from '../engine/spirit';
import type { WaterAction } from '../engine/water';
import {
  DEFAULT_TOOLS,
  type PocketSizeMode,
  type ToolVisibility,
} from '../engine/progress';
import { companionNames, type CompanionId } from '../engine/companions';
import { companionArt } from '../rendering/companion-art';
import { tasksView, type TaskControls } from './tasks-view';
import { pouchView } from './pouch-view';
import { abilityNames, trickNames } from '../../website/shared/abilities';
import {
  FOCUS_PRESETS,
  type FocusPreset,
} from '../../website/shared/focus-presets';
import { expandSnippet } from '../engine/tools';
import '../../website/shared/pocket-themes.css';
import './panel.css';
import './companion.css';

export type PocketTab =
  'focus' | 'clipboard' | 'files' | 'notes' | 'agents' | 'system';
export type PocketView =
  'reminder' | 'handoffs' | 'water' | 'command' | 'setup' | 'ask';

const timerLabels = {
  ready: 'Ready',
  paused: 'Paused',
  running: 'In progress',
};

const COMPACT_DIRECT_LIMIT = 4;

const TAB_DEFS: {
  id: PocketTab;
  label: string;
  short: string;
  subtitle: string;
  iconName: string;
}[] = [
  {
    id: 'focus',
    label: 'Focus',
    short: 'Focus',
    subtitle: 'Timer, tasks & today',
    iconName: 'focus',
  },
  {
    id: 'clipboard',
    label: 'Clipboard',
    short: 'Clips',
    subtitle: 'History, pins & URL cleaner',
    iconName: 'clipboard',
  },
  {
    id: 'files',
    label: 'Files',
    short: 'Files',
    subtitle: 'Temporary file pouch',
    iconName: 'files',
  },
  {
    id: 'agents',
    label: 'Agents',
    short: 'Agents',
    subtitle: 'Live sessions & handoffs',
    iconName: 'agents',
  },
  {
    id: 'notes',
    label: 'Scratchpad',
    short: 'Notes',
    subtitle: 'Autosaved Markdown tabs',
    iconName: 'notes',
  },
  {
    id: 'system',
    label: 'System & tools',
    short: 'Tools',
    subtitle: 'Vitals, Awake, Ports & Snippets',
    iconName: 'system',
  },
];

export function createCompanionPocket(
  close: () => void,
  controls: {
    toggle: HTMLButtonElement;
    reset: HTMLButtonElement;
    tasks: TaskControls;
    dismissHandoff(item: AgentSession): void;
    replayAbility(): void;
    replayTrick(): void;
    headPat(): void;
    water(action: WaterAction): void;
    togglePocketSize(): void;
    selectPreset(preset: FocusPreset): void;
    selectCompanion(id: CompanionId): void;
    openSettings(): void;
    refreshAgents(): void;
    getWellness(): { waterEnabled: boolean; keepAwakeFocus: boolean };
    allowWellness(enabled: boolean): Promise<void>;
    isSetupDone(): boolean;
    markSetupDone(): void;
    onAwakeChange?: (status: KeepAwakeStatus) => void;
  },
) {
  const sheet = element('section', 'buddy-surface companion-sheet');
  sheet.id = 'ember-pocket';
  sheet.inert = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-labelledby', 'pocket-title');
  const bar = element('header', 'pocket-bar');
  const titlebar = element('div', 'pocket-titlebar');
  const portrait = element('img', 'pocket-portrait');
  portrait.alt = '';
  portrait.width = portrait.height = 24;
  const title = element('h2', 'pocket-title');
  title.id = 'pocket-title';

  const headerActions = element('div', 'pocket-header-actions');
  const cmdButton = button('', 'pocket-icon-btn');
  cmdButton.append(icon('command'));
  cmdButton.setAttribute('aria-label', 'Open quick command bar');
  cmdButton.title = 'Command bar (⌘K / Ctrl+K)';

  const sizeButton = button('', 'pocket-icon-btn');
  sizeButton.setAttribute('aria-label', 'Expand pocket');
  sizeButton.title = 'Toggle spacious pocket';
  sizeButton.append(icon('expand'));
  sizeButton.addEventListener('click', () => {
    closeOverflowMenu();
    controls.togglePocketSize();
  });

  const headerMoreButton = button('', 'pocket-icon-btn');
  headerMoreButton.append(icon('more'));
  headerMoreButton.setAttribute('aria-label', 'More actions');
  headerMoreButton.setAttribute('aria-haspopup', 'menu');
  headerMoreButton.setAttribute('aria-expanded', 'false');
  headerMoreButton.title = 'More tools & actions';
  headerMoreButton.hidden = true;

  const closeButton = button('', 'pocket-close');
  closeButton.append(icon('close'));
  closeButton.addEventListener('click', close);
  headerActions.append(cmdButton, sizeButton, headerMoreButton, closeButton);

  const tabs = element('nav', 'pocket-tabs');
  tabs.setAttribute('role', 'tablist');
  const indicator = element('span', 'pocket-tab-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  tabs.append(indicator);

  titlebar.append(portrait, title, headerActions);
  bar.append(titlebar, tabs);

  // Floating overflow popover menu (mounted on .companion-sheet so it never clips)
  const overflowBackdrop = element('div', 'overflow-backdrop');
  overflowBackdrop.hidden = true;
  const overflowMenu = element('div', 'overflow-menu');
  overflowMenu.setAttribute('role', 'menu');
  overflowMenu.setAttribute('aria-label', 'More tools and actions');
  overflowBackdrop.append(overflowMenu);

  const notice = element('p', 'panel-notice');
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const announce = (text: string, error = false) => {
    clearTimeout(noticeTimer);
    if (!text) {
      notice.hidden = true;
      return;
    }
    notice.textContent = text;
    notice.classList.toggle('is-error', error);
    notice.hidden = false;
    notice.classList.remove('is-visible');
    requestAnimationFrame(() => notice.classList.add('is-visible'));
    noticeTimer = setTimeout(
      () => {
        notice.classList.remove('is-visible');
        noticeTimer = setTimeout(() => {
          notice.hidden = true;
        }, 220);
      },
      error ? 4500 : 2800,
    );
  };

  let currentCompanion: CompanionId = 'ember';
  let currentSize: PocketSizeMode = 'compact';
  let currentTools: ToolVisibility = { ...DEFAULT_TOOLS };
  let currentPreset: FocusPreset = {
    focusMinutes: FOCUS_PRESETS[0].focusMinutes,
    breakMinutes: FOCUS_PRESETS[0].breakMinutes,
  };
  let currentTasks: FocusTask[] = [];
  let currentSnippets: Snippet[] = [];
  let currentAwake: KeepAwakeStatus = {
    active: false,
    indefinite: false,
    remainingMs: null,
  };
  const tabActivity = new Set<PocketTab>();

  const clipboard = clipboardView(announce, (text) => tasks.addFromText(text));
  const pouch = pouchView(announce);
  const notes = notesView(announce, (text) => tasks.addFromText(text));
  const agents = agentsView(
    announce,
    controls.dismissHandoff,
    controls.refreshAgents,
  );
  const system = systemView(
    announce,
    (status) => {
      currentAwake = status;
      setTabActivity('system', status.active);
      controls.onAwakeChange?.(status);
    },
    (list) => {
      currentSnippets = list;
    },
  );

  const focus = element('section', 'pocket-focus');
  focus.id = 'focus-panel';
  focus.setAttribute('role', 'tabpanel');
  focus.setAttribute('aria-labelledby', 'focus-tab');
  const timerView = element('div', 'focus-timer');
  const timerCard = element('div', 'focus-card habitat-strip');
  const clock = element('div', 'focus-clock', '25:00');
  const abilityButton = button('', 'pocket-ability');
  const playMark = element('span', '', '▶');
  playMark.setAttribute('aria-hidden', 'true');
  const abilityLabel = element('span');
  abilityButton.append(playMark, abilityLabel);
  abilityButton.addEventListener('click', controls.replayAbility);
  const clockRow = element('div', 'focus-clock-row');
  clockRow.append(clock, abilityButton);
  const phase = element('h2', 'focus-phase', 'Focus session');
  const status = element('span', 'focus-status', 'Ready');
  const readout = element('div', 'focus-readout');
  readout.append(phase, status);
  const track = element('div', 'focus-track');
  const fill = element('div');
  track.setAttribute('aria-hidden', 'true');
  track.append(fill);

  const quickPresets = element('div', 'focus-presets');
  quickPresets.setAttribute('role', 'group');
  quickPresets.setAttribute('aria-label', 'Quick timer presets');
  const presetButtons = FOCUS_PRESETS.map((preset) => {
    const chip = button(
      `${preset.focusMinutes}/${preset.breakMinutes}`,
      'preset-chip',
    );
    chip.title = `${preset.label}: ${preset.focusMinutes}m focus, ${preset.breakMinutes}m break`;
    chip.addEventListener('click', () => {
      controls.selectPreset({
        focusMinutes: preset.focusMinutes,
        breakMinutes: preset.breakMinutes,
      });
    });
    quickPresets.append(chip);
    return { preset, chip };
  });

  const focusActions = element('div', 'focus-actions');
  const tasksButton = button('Tasks', 'focus-tasks-button');
  tasksButton.setAttribute('aria-controls', 'pocket-tasks');
  tasksButton.addEventListener('click', () => showTasks(true));
  const tasks = tasksView(controls.tasks, () => showTasks(false));
  const todayButton = button('Today', 'focus-tasks-button');
  const today = element('div', 'pocket-today');
  today.id = 'pocket-today';
  today.hidden = true;
  todayButton.setAttribute('aria-controls', today.id);
  const todayHeading = element('div', 'task-heading');
  const todayTitle = element('h2', '', 'Today');
  const todayBack = button('‹ Timer', 'task-button');
  todayHeading.append(todayTitle, todayBack);
  const todayTotal = element('p', 'task-empty');
  const todayList = element('ul', 'today-list');
  todayList.setAttribute('aria-label', 'Focus sessions by task');
  today.append(todayHeading, todayTotal, todayList);
  todayButton.addEventListener('click', () => {
    showFocusPage('today');
    todayBack.focus({ preventScroll: true });
  });
  todayBack.addEventListener('click', () => {
    showFocusPage('timer');
    todayButton.focus({ preventScroll: true });
  });
  const saveWarning = element('p', 'focus-save-warning');
  saveWarning.setAttribute('role', 'status');
  saveWarning.hidden = true;
  const water = element('div', 'water-visit');
  water.hidden = true;
  const waterHeading = element('div', 'water-visit-heading');
  waterHeading.append(
    icon('water'),
    element('h2', '', 'Time for a water break'),
  );
  const waterActions = element('div', 'water-visit-actions');
  const drank = button('Drank water', 'task-button water-drank');
  const snooze = button('Snooze 10m', 'task-button');
  const skip = button('Skip', 'task-button');
  drank.addEventListener('click', () => controls.water('drank'));
  snooze.addEventListener('click', () => controls.water('snooze'));
  skip.addEventListener('click', () => controls.water('skip'));
  waterActions.append(drank, snooze, skip);
  water.append(waterHeading, waterActions);
  timerCard.append(readout, clockRow, track, quickPresets);
  timerView.append(timerCard, focusActions, saveWarning);
  focus.append(timerView, tasks.section, today, water);

  const body = element('div', 'pocket-body');
  const sections: Record<PocketTab, HTMLElement> = {
    focus,
    clipboard: clipboard.section,
    files: pouch.section,
    agents: agents.section,
    notes: notes.section,
    system: system.section,
  };
  body.append(...Object.values(sections));
  sheet.append(bar, body, overflowBackdrop);
  body.prepend(notice);
  focusActions.append(
    controls.toggle,
    controls.reset,
    tasksButton,
    todayButton,
  );

  const commandPalette = createCommandPalette(announce, () => {
    const items: CommandItem[] = [
      {
        id: 'timer-toggle',
        title: `${controls.toggle.textContent ?? 'Start'} timer`,
        subtitle: `${phase.textContent ?? 'Focus'} · ${clock.textContent ?? ''}`,
        iconName: 'focus',
        keywords: 'focus pomodoro pause resume start timer',
        run: () => {
          select('focus');
          controls.toggle.click();
        },
      },
      {
        id: 'awake-toggle',
        title: currentAwake.active
          ? 'Turn off Keep Awake'
          : 'Keep Awake for 1 hour',
        subtitle: currentAwake.active
          ? 'Allow system sleep again'
          : 'Prevent display & system sleep',
        iconName: 'bolt',
        keywords: 'caffeine awake sleep energy display',
        run: () =>
          system.setKeepAwake(
            !currentAwake.active,
            currentAwake.active ? undefined : 60,
          ),
      },
      {
        id: 'awake-30',
        title: 'Keep Awake for 30 minutes',
        subtitle: 'Quick energy timer',
        iconName: 'bolt',
        keywords: 'caffeine awake 30m',
        run: () => system.setKeepAwake(true, 30),
      },
      {
        id: 'open-vitals',
        title: 'System vitals (CPU, RAM, Disk)',
        subtitle: 'Live metrics & local IP',
        iconName: 'system',
        keywords: 'cpu memory ram disk battery ip monitor',
        run: () => openSystemSub('vitals'),
      },
      {
        id: 'open-ports',
        title: 'Inspect listening ports',
        subtitle: 'Find dev servers or stop a port',
        iconName: 'port',
        keywords: 'port localhost tcp server kill process',
        run: () => openSystemSub('ports'),
      },
      {
        id: 'open-snippets',
        title: 'Browse text snippets',
        subtitle: 'Reusable templates with {date} & {time}',
        iconName: 'snippet',
        keywords: 'snippet template macro text expand',
        run: () => openSystemSub('snippets'),
      },
      {
        id: 'open-notes',
        title: 'Open Scratchpad',
        subtitle: 'Autosaved Markdown notes',
        iconName: 'notes',
        keywords: 'scratchpad notes markdown write',
        run: () => select('notes'),
      },
      {
        id: 'open-tasks',
        title: 'Open Tasks & reminders',
        subtitle: `${currentTasks.filter((t) => !t.done).length} open`,
        iconName: 'focus',
        keywords: 'todo tasks reminder checklist',
        run: () => {
          select('focus');
          showTasks(true);
        },
      },
      {
        id: 'open-clips',
        title: 'Search Clipboard history',
        subtitle: 'Recent clips & pinned items',
        iconName: 'clipboard',
        keywords: 'clipboard paste copy history',
        run: () => {
          select('clipboard');
          clipboard.focus();
        },
      },
      {
        id: 'open-files',
        title: 'Open File Pouch',
        subtitle: 'Temporary dropped files',
        iconName: 'files',
        keywords: 'files shelf drop pouch drag',
        run: () => select('files'),
      },
      {
        id: 'ask-agent',
        title: 'Ask / Send input to AI Agent',
        subtitle: 'Prompt Claude, Codex, Gemini, Antigravity or Cursor',
        iconName: 'agents',
        keywords: 'ask prompt reply input ai agent claude codex gemini cursor',
        run: () => {
          select('agents');
          agents.openAsk();
        },
      },
      {
        id: 'test-pet-alert',
        title: 'Test Pet Agent Alert Bubble',
        subtitle: 'Preview an alert bubble right above your companion',
        iconName: 'spark',
        keywords: 'test alert bubble notification pet agent',
        run: () => {
          void sendTestAgentAlert('alert')
            .then(() => {
              controls.refreshAgents();
              close();
            })
            .catch((error) => announce(errorMessage(error), true));
        },
      },
      {
        id: 'open-agents',
        title: 'AI Agents & Handoffs',
        subtitle: 'Codex, Claude, Gemini, Antigravity, Cursor',
        iconName: 'agents',
        keywords: 'ai agent codex claude gemini cursor handoff',
        run: () => select('agents'),
      },
      {
        id: 'ability',
        title: `Play ${abilityNames[currentCompanion]}`,
        subtitle: `${companionNames[currentCompanion]}’s signature animation`,
        iconName: 'spark',
        keywords: 'ability animation signature play action',
        run: () => controls.replayAbility(),
      },
      {
        id: 'trick',
        title: `Do ${trickNames[currentCompanion]}`,
        subtitle: `Play ${companionNames[currentCompanion]}’s stationary trick`,
        iconName: 'spark',
        keywords: 'trick fidget idle action play still',
        run: () => controls.replayTrick(),
      },
      {
        id: 'head-pat',
        title: `Pet ${companionNames[currentCompanion]}`,
        subtitle: 'Give a warm head-pat and affection burst',
        iconName: 'heart',
        keywords: 'pet pat love heart interact affection',
        run: () => controls.headPat(),
      },
      {
        id: 'toggle-size',
        title:
          currentSize === 'spacious'
            ? 'Switch to Compact pocket'
            : 'Switch to Spacious pocket',
        subtitle: 'Resize the pocket window',
        iconName: currentSize === 'spacious' ? 'collapse' : 'expand',
        keywords: 'size expand compact spacious resize',
        run: () => controls.togglePocketSize(),
      },
      {
        id: 'open-setup',
        title: 'Quick Allow — One-click setup',
        subtitle: 'Allow clipboard, detected AI agents, water walks & more',
        iconName: 'spark',
        keywords: 'allow setup onboarding permissions connect agents clipboard',
        run: () => quickSetup.open(),
      },
      {
        id: 'open-settings',
        title: 'Open Settings…',
        subtitle: 'Companion, modular tools, clipboard & agents',
        iconName: 'settings',
        keywords: 'settings preferences config companion',
        run: () => {
          if (native) controls.openSettings();
          else window.open('/settings.html', '_blank', 'noopener');
        },
      },
    ];

    for (const snip of currentSnippets) {
      items.push({
        id: `snip-${snip.id}`,
        title: `Snippet: ${snip.title}`,
        subtitle: `${snip.trigger ? `${snip.trigger} · ` : ''}Copy expanded template`,
        iconName: 'snippet',
        keywords: `${snip.trigger} ${snip.body}`,
        run: async () => {
          await copyPlainText(expandSnippet(snip.body));
          announce(`Copied "${snip.title}".`);
        },
      });
    }

    for (const task of currentTasks.filter((t) => !t.done)) {
      items.push({
        id: `task-${task.id}`,
        title: `Focus on: ${task.title}`,
        subtitle: 'Attach focus timer to task',
        iconName: 'focus',
        keywords: `task todo ${task.title}`,
        run: () => {
          select('focus');
          if (controls.tasks.start(task.id)) showFocusPage('timer');
          else showTasks(true);
        },
      });
    }

    for (const [id, name] of Object.entries(companionNames) as [
      CompanionId,
      string,
    ][]) {
      if (id === currentCompanion) continue;
      items.push({
        id: `companion-${id}`,
        title: `Switch companion to ${name}`,
        subtitle: abilityNames[id],
        iconName: 'heart',
        keywords: `pet companion switch ${name}`,
        run: () => controls.selectCompanion(id),
      });
    }

    return items;
  });
  const quickSetup = createQuickSetup(announce, {
    getWellness: controls.getWellness,
    allowWellness: controls.allowWellness,
    onPermissionsChanged: () => {
      controls.refreshAgents();
      void clipboard.refresh().catch(() => {});
    },
    onDismiss: controls.markSetupDone,
  });
  sheet.append(commandPalette.element, quickSetup.element);
  cmdButton.addEventListener('click', () => {
    closeOverflowMenu();
    quickSetup.close(false);
    void system.loadSnippets().catch(() => {});
    commandPalette.toggle();
  });

  const buttons = new Map<PocketTab, HTMLButtonElement>();
  const moreTabButton = button('', 'pocket-tab pocket-more-tab');
  moreTabButton.id = 'more-tab';
  moreTabButton.setAttribute('aria-haspopup', 'menu');
  moreTabButton.setAttribute('aria-expanded', 'false');
  moreTabButton.setAttribute('aria-label', 'More tools and actions');
  moreTabButton.title = 'More tools & actions';
  const moreTabIcon = element('span', 'pocket-more-icon');
  const moreTabLabel = element('span', '', 'More');
  moreTabButton.append(moreTabIcon, moreTabLabel);

  let active: PocketTab = 'focus';
  let opened = false;
  let loading = false;
  let disposed = false;
  let overflowOpen = false;
  let overflowAnchor: HTMLElement | null = null;
  let agentSnapshot: AgentSnapshot | null | undefined;
  let bridgeSnapshot: BridgeSnapshot | null = null;
  let pendingAskTarget: AskTarget | undefined;
  let displayedDay: FocusDay | null | undefined;
  let displayedTasks: FocusTask[] | undefined;

  function enabledTabs(): PocketTab[] {
    return TAB_DEFS.map((t) => t.id).filter(
      (id) => id === 'focus' || currentTools[id],
    );
  }

  function partitionTabs(): { direct: PocketTab[]; overflow: PocketTab[] } {
    const enabled = enabledTabs();
    if (currentSize === 'spacious' || enabled.length <= COMPACT_DIRECT_LIMIT) {
      return { direct: enabled, overflow: [] };
    }
    return {
      direct: enabled.slice(0, COMPACT_DIRECT_LIMIT),
      overflow: enabled.slice(COMPACT_DIRECT_LIMIT),
    };
  }

  function setTabActivity(tab: PocketTab, hasActivity: boolean) {
    if (hasActivity) tabActivity.add(tab);
    else tabActivity.delete(tab);
    buttons.get(tab)?.classList.toggle('has-activity', hasActivity);
    syncOverflowBadges();
  }

  function syncOverflowBadges() {
    const { overflow } = partitionTabs();
    const overflowActive = overflow.some((tab) => tabActivity.has(tab));
    moreTabButton.classList.toggle('has-activity', overflowActive);
  }

  function syncTabBar() {
    const { direct, overflow } = partitionTabs();
    const showMoreTab = overflow.length > 0;
    const totalSlots = direct.length + (showMoreTab ? 1 : 0);
    tabs.style.setProperty('--tab-count', String(totalSlots));
    headerMoreButton.hidden = showMoreTab;

    for (const { id } of TAB_DEFS) {
      const control = buttons.get(id)!;
      const visible = direct.includes(id);
      control.hidden = !visible;
      control.setAttribute('aria-selected', String(visible && id === active));
      control.tabIndex = visible && id === active ? 0 : -1;
    }

    moreTabButton.hidden = !showMoreTab;
    const activeInOverflow = showMoreTab && overflow.includes(active);
    moreTabButton.setAttribute('aria-selected', String(activeInOverflow));
    moreTabButton.classList.toggle('is-overflow-active', activeInOverflow);
    moreTabButton.tabIndex = activeInOverflow ? 0 : -1;

    if (activeInOverflow) {
      const activeDef = TAB_DEFS.find((t) => t.id === active)!;
      moreTabIcon.replaceChildren(icon(activeDef.iconName));
      moreTabLabel.textContent = `${activeDef.short} ▾`;
      moreTabButton.setAttribute(
        'aria-label',
        `${activeDef.label} · More tools and actions`,
      );
    } else {
      moreTabIcon.replaceChildren(icon('more'));
      moreTabLabel.textContent = 'More';
      moreTabButton.setAttribute('aria-label', 'More tools and actions');
    }

    const activeSlot = activeInOverflow
      ? direct.length
      : Math.max(0, direct.indexOf(active));
    tabs.style.setProperty('--tab-offset', `${activeSlot * 100}%`);
    syncOverflowBadges();
  }

  function renderOverflowMenu() {
    const { overflow } = partitionTabs();
    const nodes: HTMLElement[] = [];

    if (overflow.length) {
      nodes.push(element('p', 'overflow-section-label', 'More tools'));
      for (const tabId of overflow) {
        const def = TAB_DEFS.find((t) => t.id === tabId)!;
        const item = button('', 'overflow-item');
        item.setAttribute('role', 'menuitem');
        item.classList.toggle('is-current', active === tabId);
        const lead = element('span', 'overflow-item-icon');
        lead.append(icon(def.iconName));
        const copy = element('span', 'overflow-item-copy');
        copy.append(
          element('strong', '', def.label),
          element('small', '', def.subtitle),
        );
        item.append(lead, copy);
        if (tabId === 'system' && currentAwake.active) {
          item.append(element('span', 'overflow-badge is-live', 'Awake'));
        } else if (active === tabId) {
          const check = element('span', 'overflow-check');
          check.append(icon('check'));
          item.append(check);
        }
        item.addEventListener('click', () => {
          closeOverflowMenu(false);
          select(tabId);
        });
        nodes.push(item);
      }
      nodes.push(element('div', 'overflow-divider'));
    }

    nodes.push(element('p', 'overflow-section-label', 'Quick actions'));

    const quickItems: {
      iconName: string;
      title: string;
      hint?: string;
      run: () => void;
    }[] = [
      {
        iconName: 'spark',
        title: 'Quick Allow…',
        run: () => quickSetup.open(),
      },
      {
        iconName: 'command',
        title: 'Command bar',
        hint: '⌘K',
        run: () => {
          void system.loadSnippets().catch(() => {});
          commandPalette.setOpen(true);
        },
      },
      {
        iconName: currentSize === 'spacious' ? 'collapse' : 'expand',
        title:
          currentSize === 'spacious' ? 'Compact pocket' : 'Spacious pocket',
        run: () => controls.togglePocketSize(),
      },
      {
        iconName: 'spark',
        title: abilityNames[currentCompanion],
        run: () => controls.replayAbility(),
      },
      {
        iconName: 'heart',
        title: `Pet ${companionNames[currentCompanion]}`,
        run: () => controls.headPat(),
      },
      {
        iconName: 'settings',
        title: 'Settings…',
        run: () => {
          if (native) controls.openSettings();
          else window.open('/settings.html', '_blank', 'noopener');
        },
      },
    ];

    for (const action of quickItems) {
      const item = button('', 'overflow-item is-action');
      item.setAttribute('role', 'menuitem');
      const lead = element('span', 'overflow-item-icon');
      lead.append(icon(action.iconName));
      const copy = element('span', 'overflow-item-copy');
      copy.append(element('strong', '', action.title));
      item.append(lead, copy);
      if (action.hint) item.append(element('kbd', 'cmd-kbd', action.hint));
      item.addEventListener('click', () => {
        closeOverflowMenu(false);
        action.run();
      });
      nodes.push(item);
    }

    overflowMenu.replaceChildren(...nodes);
  }

  function openOverflowMenu(anchor: HTMLElement) {
    if (overflowOpen) {
      closeOverflowMenu();
      return;
    }
    overflowOpen = true;
    overflowAnchor = anchor;
    overflowMenu.classList.toggle('from-header', anchor === headerMoreButton);
    renderOverflowMenu();
    overflowBackdrop.hidden = false;
    moreTabButton.setAttribute(
      'aria-expanded',
      String(anchor === moreTabButton),
    );
    headerMoreButton.setAttribute(
      'aria-expanded',
      String(anchor === headerMoreButton),
    );
    requestAnimationFrame(() => {
      overflowMenu
        .querySelector<HTMLButtonElement>('[role="menuitem"]')
        ?.focus({ preventScroll: true });
    });
  }

  function closeOverflowMenu(restoreFocus = true) {
    if (!overflowOpen) return;
    overflowOpen = false;
    overflowBackdrop.hidden = true;
    moreTabButton.setAttribute('aria-expanded', 'false');
    headerMoreButton.setAttribute('aria-expanded', 'false');
    const anchor = overflowAnchor;
    overflowAnchor = null;
    if (restoreFocus && anchor && !anchor.hidden)
      anchor.focus({ preventScroll: true });
  }

  moreTabButton.addEventListener('click', () =>
    openOverflowMenu(moreTabButton),
  );
  headerMoreButton.addEventListener('click', () =>
    openOverflowMenu(headerMoreButton),
  );
  overflowBackdrop.addEventListener('click', (event) => {
    if (event.target === overflowBackdrop) closeOverflowMenu();
  });
  overflowMenu.addEventListener('keydown', (event) => {
    const items = [
      ...overflowMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ];
    if (!items.length) return;
    const currentIndex = items.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeOverflowMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1].focus();
    }
  });

  function openSystemSub(sub: SystemSubTab) {
    if (!currentTools.system) {
      announce('Enable System & tools in Settings to show it in the tab bar.');
    }
    select('system');
    system.selectSub(sub);
  }

  function showFocusPage(page: 'timer' | 'tasks' | 'today' | 'water') {
    timerView.hidden = page !== 'timer';
    tasks.section.hidden = page !== 'tasks';
    today.hidden = page !== 'today';
    water.hidden = page !== 'water';
    body.scrollTop = 0;
  }

  function showTasks(show: boolean, showDue = false) {
    showFocusPage(show ? 'tasks' : 'timer');
    if (show) tasks.focus(showDue);
    else tasksButton.focus({ preventScroll: true });
  }

  function showWater() {
    showFocusPage('water');
    drank.focus({ preventScroll: true });
  }

  const select = (tab: PocketTab) => {
    closeOverflowMenu(false);
    const enabled = enabledTabs();
    const target: PocketTab = enabled.includes(tab) ? tab : 'focus';
    const changed = active !== target;
    active = target;
    for (const [name, section] of Object.entries(sections))
      section.hidden = name !== target;
    syncTabBar();
    if (changed) {
      notice.hidden = true;
      body.scrollTop = 0;
    }
    if (target === 'agents') agents.render(agentSnapshot);
    if (target === 'files') setTabActivity('files', false);
    void refresh();
  };

  for (const { id, label, short, iconName } of TAB_DEFS) {
    const control = button('', 'pocket-tab');
    control.id = `${id}-tab`;
    control.setAttribute('role', 'tab');
    control.setAttribute('aria-controls', `${id}-panel`);
    control.setAttribute('aria-label', label);
    control.title = label;
    control.append(icon(iconName), element('span', '', short));
    control.addEventListener('click', () => select(id));
    tabs.append(control);
    buttons.set(id, control);
  }
  tabs.append(moreTabButton);

  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const { direct, overflow } = partitionTabs();
    const barButtons: HTMLButtonElement[] = [
      ...direct.map((id) => buttons.get(id)!),
      ...(overflow.length ? [moreTabButton] : []),
    ];
    const currentIdx = Math.max(
      0,
      barButtons.indexOf(document.activeElement as HTMLButtonElement),
    );
    const nextIdx =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? barButtons.length - 1
          : (currentIdx +
              (event.key === 'ArrowRight' ? 1 : barButtons.length - 1)) %
            barButtons.length;
    const nextControl = barButtons[nextIdx];
    if (nextControl === moreTabButton) {
      nextControl.focus();
    } else {
      const nextTab = direct[nextIdx];
      if (nextTab) {
        select(nextTab);
        nextControl.focus();
      }
    }
  });

  sheet.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      event.stopPropagation();
      closeOverflowMenu(false);
      quickSetup.close(false);
      void system.loadSnippets().catch(() => {});
      commandPalette.toggle();
      return;
    }
    if (event.key === 'Escape') {
      if (quickSetup.isOpen()) {
        event.preventDefault();
        event.stopPropagation();
        quickSetup.close(true);
        return;
      }
      if (overflowOpen) {
        event.preventDefault();
        event.stopPropagation();
        closeOverflowMenu(true);
        return;
      }
      if (commandPalette.isOpen()) {
        event.preventDefault();
        event.stopPropagation();
        commandPalette.setOpen(false);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      if (currentTools.clipboard) {
        select('clipboard');
        clipboard.focus();
      }
    }
  });

  async function refresh() {
    if (loading || !opened || disposed || document.hidden) return;
    if (
      active !== 'clipboard' &&
      active !== 'files' &&
      active !== 'notes' &&
      active !== 'system'
    )
      return;
    loading = true;
    try {
      if (active === 'files') await pouch.refresh();
      else if (active === 'notes') await notes.refresh();
      else if (active === 'system') await system.refresh();
      else await clipboard.refresh();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      loading = false;
    }
  }
  const interval = setInterval(() => void refresh(), 2000);
  select('focus');

  return {
    sheet,
    setCompanion(id: CompanionId) {
      currentCompanion = id;
      const name = companionNames[id];
      abilityLabel.textContent = abilityNames[id];
      abilityButton.setAttribute('aria-label', `Play ${abilityNames[id]}`);
      abilityButton.title = `Close the pocket and play ${abilityNames[id]}`;
      portrait.src = companionArt[id];
      title.textContent = `${name}’s pocket`;
      title.title = `${name}’s pocket`;
      tabs.setAttribute('aria-label', `${name}’s tools`);
      closeButton.setAttribute('aria-label', `Close ${name}’s pocket`);
    },
    setPocketSize(mode: PocketSizeMode) {
      currentSize = mode;
      closeOverflowMenu(false);
      sheet.classList.toggle('is-spacious', mode === 'spacious');
      sizeButton.replaceChildren(
        icon(mode === 'spacious' ? 'collapse' : 'expand'),
      );
      sizeButton.setAttribute(
        'aria-label',
        mode === 'spacious' ? 'Switch to compact pocket' : 'Expand pocket',
      );
      sizeButton.title =
        mode === 'spacious' ? 'Compact pocket' : 'Spacious pocket';
      syncTabBar();
    },
    setTools(tools: ToolVisibility) {
      currentTools = { ...tools };
      closeOverflowMenu(false);
      if (active !== 'focus' && !currentTools[active]) select('focus');
      else syncTabBar();
    },
    setFocusPreset(preset: FocusPreset) {
      currentPreset = preset;
      for (const { preset: item, chip } of presetButtons) {
        const activePreset =
          item.focusMinutes === currentPreset.focusMinutes &&
          item.breakMinutes === currentPreset.breakMinutes;
        chip.setAttribute('aria-pressed', String(activePreset));
      }
    },
    pouchChanged(added: number, error: string | null) {
      if (opened && active === 'files') {
        if (error) announce(error, true);
        else if (added)
          announce(`${added} ${added === 1 ? 'file' : 'files'} tucked away.`);
        void refresh();
      } else if (added) {
        setTabActivity('files', true);
      }
    },
    setOpen(value: boolean, tab: PocketTab = active, view?: PocketView) {
      opened = value;
      sheet.inert = !value;
      if (!value) {
        closeOverflowMenu(false);
        commandPalette.setOpen(false);
        quickSetup.close(false);
        if (!water.hidden) showFocusPage('timer');
      }
      if (value) {
        select(tab);
        requestAnimationFrame(() => {
          if (!opened || disposed) return;
          if (view === 'reminder') showTasks(true, true);
          else if (view === 'handoffs') agents.showHandoffs();
          else if (view === 'ask') {
            agents.openAsk(pendingAskTarget);
            pendingAskTarget = undefined;
          } else if (view === 'water') showWater();
          else if (view === 'setup') quickSetup.open();
          else if (view === 'command') {
            void system.loadSnippets().catch(() => {});
            commandPalette.setOpen(true);
          } else if (!controls.isSetupDone() && tab === 'focus') {
            quickSetup.open();
          } else if (tab === 'notes') notes.focus();
          else {
            const { direct } = partitionTabs();
            const targetControl = direct.includes(tab)
              ? buttons.get(tab)
              : moreTabButton;
            targetControl?.focus({ preventScroll: true });
          }
        });
      }
    },
    setWaterSnooze(enabled: boolean) {
      snooze.hidden = !enabled;
    },
    update(
      time: string,
      timerPhase: TimerPhase,
      progress: number,
      state: 'ready' | 'paused' | 'running',
      task: FocusTask | undefined,
    ) {
      clock.textContent = time;
      const phaseLabel =
        timerPhase === 'Break' ? 'Break time' : 'Focus session';
      phase.textContent = task?.title ?? phaseLabel;
      phase.title = task ? `${phaseLabel} · ${task.title}` : '';
      status.textContent = timerLabels[state];
      focus.dataset.state = state;
      focus.dataset.phase = timerPhase.toLowerCase();
      fill.style.transform = `scaleX(${progress})`;
      quickPresets.hidden = state !== 'ready';
    },
    setTasks(
      items: FocusTask[],
      activeTask: string | null,
      ready: boolean,
      locked: boolean,
      due: FocusTask[],
      minutes: number,
    ) {
      currentTasks = items;
      tasks.update(items, activeTask, ready, locked, due, minutes);
      tasksButton.classList.toggle('has-reminder', due.length > 0);
    },
    setSaveProblem(failed: boolean, readOnly: boolean) {
      const message = failed
        ? readOnly
          ? 'Saved progress could not be loaded. This session is temporary.'
          : 'Progress could not be saved. Retrying…'
        : '';
      if (saveWarning.textContent !== message)
        saveWarning.textContent = message;
      saveWarning.hidden = !failed;
    },
    setToday(history: FocusDay | null, items: FocusTask[], day: number) {
      const current = history?.day === day ? history : null;
      if (displayedDay === current && displayedTasks === items) return;
      displayedDay = current;
      displayedTasks = items;
      const total = current?.total ?? 0;
      todayTotal.textContent = total
        ? `${total} completed focus ${total === 1 ? 'session' : 'sessions'}`
        : 'No focus sessions completed today.';
      const rows: HTMLLIElement[] = [];
      let other = total;
      const row = (label: string, count: number) => {
        const item = element('li');
        item.append(
          element('span', '', label),
          element('strong', '', String(count)),
        );
        rows.push(item);
      };
      for (const { id, title: taskName } of items) {
        const count = current?.byTask[id] ?? 0;
        if (count) row(taskName, count);
        other -= count;
      }
      if (other) row('Other sessions', other);
      todayList.replaceChildren(...rows);
      todayList.hidden = rows.length === 0;
    },
    setAgents(snapshot: AgentSnapshot | null) {
      agentSnapshot = snapshot;
      const live = snapshot?.sessions.some(
        ({ status: st }) => st === 'working' || st === 'needsInput',
      );
      const hasBridge = Boolean(
        bridgeSnapshot?.approvals.length || bridgeSnapshot?.alerts.length,
      );
      setTabActivity(
        'agents',
        Boolean(live || snapshot?.handoffs?.length || hasBridge),
      );
      if (opened && active === 'agents') agents.render(snapshot);
    },
    setBridge(bridge: BridgeSnapshot | null) {
      bridgeSnapshot = bridge;
      agents.renderBridge(bridge);
      const live = agentSnapshot?.sessions.some(
        ({ status: st }) => st === 'working' || st === 'needsInput',
      );
      const hasBridge = Boolean(
        bridge?.approvals.length || bridge?.alerts.length,
      );
      setTabActivity(
        'agents',
        Boolean(live || agentSnapshot?.handoffs?.length || hasBridge),
      );
    },
    setAskTarget(target?: AskTarget) {
      pendingAskTarget = target;
      if (opened && active === 'agents') {
        agents.openAsk(target);
        pendingAskTarget = undefined;
      }
    },
    dispose() {
      disposed = true;
      clearInterval(interval);
      clearTimeout(noticeTimer);
      clipboard.dispose();
      notes.dispose();
      system.dispose();
    },
  };
}
