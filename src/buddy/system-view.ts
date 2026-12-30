import {
  copyPlainText,
  killPortProcess,
  listSnippets,
  native,
  readListeningPorts,
  readSystemVitals,
  saveSnippets,
  setKeepAwake,
} from './api';
import {
  button,
  element,
  emptyState,
  errorMessage,
  type Announce,
} from './dom';
import { icon } from './icons';
import type {
  KeepAwakeStatus,
  PortEntry,
  Snippet,
  SystemVitals,
} from './model';
import { expandSnippet } from '../engine/tools';

export type SystemSubTab = 'vitals' | 'awake' | 'ports' | 'snippets';

const STARTER_SNIPPETS: Omit<Snippet, 'id' | 'updatedAt'>[] = [
  {
    title: 'Daily standup',
    trigger: '/standup',
    body: 'Standup ({date}):\n- Done:\n- Next:\n- Blockers:',
  },
  {
    title: 'Quick review note',
    trigger: '/lgtm',
    body: 'Reviewed on {date} at {time} — looks clean and ready to merge.',
  },
  {
    title: 'Timestamp log',
    trigger: '/ts',
    body: '[{iso}] {clipboard}',
  },
];

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  const gb = bytes / 1024 ** 3;
  if (gb >= 10) return `${gb.toFixed(0)} GB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

function formatUptime(seconds: number | null): string {
  if (seconds === null) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatRemaining(ms: number | null, indefinite: boolean): string {
  if (indefinite) return 'Active · Forever';
  if (ms === null) return 'Off';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m left`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s left`;
  return `${secs}s left`;
}

function buildSparkline(values: number[]): SVGSVGElement {
  const width = 120;
  const height = 26;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'vital-sparkline');
  svg.setAttribute('aria-hidden', 'true');
  const samples = values.length ? values : [0];
  const step = samples.length > 1 ? width / (samples.length - 1) : width;
  const points = samples.map((v, i) => {
    const x = +(i * step).toFixed(1);
    const y = +(
      height -
      2 -
      (Math.max(0, Math.min(100, v)) / 100) * (height - 5)
    ).toFixed(1);
    return `${x},${y}`;
  });
  const area = document.createElementNS(svg.namespaceURI, 'polygon');
  area.setAttribute('class', 'spark-fill');
  area.setAttribute(
    'points',
    `0,${height} ${points.join(' ')} ${samples.length > 1 ? width : 0},${height}`,
  );
  const line = document.createElementNS(svg.namespaceURI, 'polyline');
  line.setAttribute('class', 'spark-line');
  line.setAttribute('points', points.join(' '));
  svg.append(area, line);
  return svg;
}

function levelClass(percent: number | null): string {
  if (percent === null) return '';
  if (percent >= 90) return 'is-high';
  if (percent >= 75) return 'is-warm';
  return '';
}

export function systemView(
  announce: Announce,
  onAwakeChange?: (status: KeepAwakeStatus) => void,
  onSnippetsChange?: (snippets: Snippet[]) => void,
) {
  const section = element('section', 'system-view');
  section.id = 'system-panel';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'system-tab');

  const subnav = element('div', 'sub-tabs');
  subnav.setAttribute('role', 'tablist');
  subnav.setAttribute('aria-label', 'System tools');
  const subButtons = new Map<SystemSubTab, HTMLButtonElement>();
  const subPanels: Record<SystemSubTab, HTMLElement> = {
    vitals: element('div', 'sub-pane vitals-pane'),
    awake: element('div', 'sub-pane awake-pane'),
    ports: element('div', 'sub-pane ports-pane'),
    snippets: element('div', 'sub-pane snippets-pane'),
  };

  for (const [id, label] of [
    ['vitals', 'Vitals'],
    ['awake', 'Awake'],
    ['ports', 'Ports'],
    ['snippets', 'Snippets'],
  ] as [SystemSubTab, string][]) {
    const btn = button(label, 'sub-tab');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(id === 'vitals'));
    btn.addEventListener('click', () => selectSub(id));
    subnav.append(btn);
    subButtons.set(id, btn);
  }

  // --- Vitals pane ---
  const vitalsGrid = element('div', 'vitals-grid');
  const cpuCard = element('article', 'vital-card');
  const cpuValue = element('strong', 'vital-value', '—');
  const cpuMeta = element('small', 'vital-meta', 'Sampling…');
  const cpuBar = element('div', 'vital-bar');
  const cpuFill = element('div');
  cpuBar.append(cpuFill);
  const cpuSparkSlot = element('div', 'vital-spark-slot');
  cpuCard.append(
    element('span', 'vital-label', 'CPU'),
    cpuValue,
    cpuMeta,
    cpuBar,
    cpuSparkSlot,
  );

  const memCard = element('article', 'vital-card');
  const memValue = element('strong', 'vital-value', '—');
  const memMeta = element('small', 'vital-meta', '—');
  const memBar = element('div', 'vital-bar');
  const memFill = element('div');
  memBar.append(memFill);
  const memSparkSlot = element('div', 'vital-spark-slot');
  memCard.append(
    element('span', 'vital-label', 'Memory'),
    memValue,
    memMeta,
    memBar,
    memSparkSlot,
  );

  const diskCard = element('article', 'vital-card');
  const diskValue = element('strong', 'vital-value', '—');
  const diskMeta = element('small', 'vital-meta', '—');
  const diskBar = element('div', 'vital-bar');
  const diskFill = element('div');
  diskBar.append(diskFill);
  diskCard.append(
    element('span', 'vital-label', 'Disk'),
    diskValue,
    diskMeta,
    diskBar,
  );

  const powerCard = element('article', 'vital-card');
  const powerValue = element('strong', 'vital-value', '—');
  const powerMeta = element('small', 'vital-meta', '—');
  const powerBar = element('div', 'vital-bar');
  const powerFill = element('div');
  powerBar.append(powerFill);
  powerCard.append(
    element('span', 'vital-label', 'Power'),
    powerValue,
    powerMeta,
    powerBar,
  );
  vitalsGrid.append(cpuCard, memCard, diskCard, powerCard);

  const sysFooter = element('div', 'vitals-strip');
  const ipBtn = button('IP: —', 'vital-chip');
  ipBtn.title = 'Click to copy local IP address';
  const uptimeChip = element('span', 'vital-chip is-static', 'Up —');
  sysFooter.append(ipBtn, uptimeChip);
  subPanels.vitals.append(vitalsGrid, sysFooter);

  // --- Keep Awake pane ---
  const awakeCard = element('div', 'awake-card');
  const awakeTop = element('div', 'awake-top');
  const awakeIcon = element('span', 'awake-badge');
  awakeIcon.append(icon('bolt'));
  const awakeCopy = element('div', 'awake-copy');
  const awakeTitle = element('h3', '', 'Keep Awake');
  const awakeStatusText = element('p', '', 'System sleeps normally');
  awakeCopy.append(awakeTitle, awakeStatusText);
  const awakeMainToggle = button('Enable', 'connect-button');
  awakeTop.append(awakeIcon, awakeCopy, awakeMainToggle);

  const awakePresets = element('div', 'awake-presets');
  const presetDefs: { label: string; minutes?: number }[] = [
    { label: '15m', minutes: 15 },
    { label: '30m', minutes: 30 },
    { label: '1h', minutes: 60 },
    { label: '2h', minutes: 120 },
    { label: 'Forever' },
  ];
  const presetButtons = presetDefs.map(({ label, minutes }) => {
    const btn = button(label, 'task-button');
    btn.addEventListener('click', () => void applyKeepAwake(true, minutes));
    awakePresets.append(btn);
    return btn;
  });
  const awakeHint = element(
    'p',
    'privacy-note',
    'Prevents display and system sleep locally. Automatically stops when Bondex Buddy quits.',
  );
  awakeCard.append(awakeTop, awakePresets, awakeHint);
  subPanels.awake.append(awakeCard);

  // --- Ports pane ---
  const portsHeader = element('div', 'ports-header');
  const portSearchBox = element('label', 'search-box');
  const portSearch = element('input');
  portSearch.type = 'search';
  portSearch.placeholder = 'Filter ports or process…';
  portSearch.setAttribute('aria-label', 'Filter listening ports');
  portSearchBox.append(element('span', 'search-mark', '⌕'), portSearch);
  const portsRefresh = button('Refresh', 'task-button');
  portsHeader.append(portSearchBox, portsRefresh);
  const portsList = element('ul', 'ports-list');
  portsList.setAttribute('aria-label', 'Listening local TCP ports');
  subPanels.ports.append(portsHeader, portsList);

  // --- Snippets pane ---
  const snipHeader = element('div', 'snippets-header');
  const snipSearchBox = element('label', 'search-box');
  const snipSearch = element('input');
  snipSearch.type = 'search';
  snipSearch.placeholder = 'Search snippets…';
  snipSearch.setAttribute('aria-label', 'Search snippets');
  snipSearchBox.append(element('span', 'search-mark', '⌕'), snipSearch);
  const snipNewBtn = button('+ New', 'task-button task-focus-button');
  snipHeader.append(snipSearchBox, snipNewBtn);

  const snipForm = element('form', 'snippet-form');
  snipForm.hidden = true;
  const snipTitle = element('input', 'task-input');
  snipTitle.placeholder = 'Title (e.g. Standup)';
  snipTitle.maxLength = 60;
  snipTitle.required = true;
  const snipTrigger = element('input', 'task-input');
  snipTrigger.placeholder = 'Tag / trigger (e.g. /standup)';
  snipTrigger.maxLength = 32;
  const snipRow = element('div', 'snippet-form-row');
  snipRow.append(snipTitle, snipTrigger);
  const snipBody = element('textarea', 'snippet-textarea');
  snipBody.placeholder =
    'Snippet text… supports {date}, {time}, {iso}, {weekday}, {clipboard}';
  snipBody.rows = 3;
  snipBody.required = true;
  const snipFormActions = element('div', 'reminder-actions');
  const snipSave = button('Save snippet', 'task-button task-focus-button');
  snipSave.type = 'submit';
  const snipCancel = button('Cancel', 'task-button');
  snipFormActions.append(snipSave, snipCancel);
  snipForm.append(snipRow, snipBody, snipFormActions);

  const snipList = element('ul', 'snippets-list');
  snipList.setAttribute('aria-label', 'Saved text snippets');
  subPanels.snippets.append(snipHeader, snipForm, snipList);

  section.append(
    subnav,
    subPanels.vitals,
    subPanels.awake,
    subPanels.ports,
    subPanels.snippets,
  );

  let activeSub: SystemSubTab = 'vitals';
  let vitals: SystemVitals | null = null;
  let awakeStatus: KeepAwakeStatus = {
    active: false,
    indefinite: false,
    remainingMs: null,
  };
  let ports: PortEntry[] = [];
  let snippets: Snippet[] = [];
  let snippetsLoaded = false;
  let editingSnippetId: string | null = null;
  let confirmKillPid: number | null = null;
  let confirmKillTimer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  const cpuHistory: number[] = [];
  const memHistory: number[] = [];

  function selectSub(next: SystemSubTab) {
    activeSub = next;
    for (const [id, btn] of subButtons) {
      btn.setAttribute('aria-selected', String(id === next));
      subPanels[id].hidden = id !== next;
    }
    void refresh();
  }

  function renderVitals(next: SystemVitals) {
    vitals = next;
    if (next.cpuPercent !== null) {
      cpuHistory.push(next.cpuPercent);
      if (cpuHistory.length > 24) cpuHistory.shift();
    }
    if (next.memoryPercent !== null) {
      memHistory.push(next.memoryPercent);
      if (memHistory.length > 24) memHistory.shift();
    }
    cpuCard.className = `vital-card ${levelClass(next.cpuPercent)}`;
    cpuValue.textContent =
      next.cpuPercent === null ? '—' : `${Math.round(next.cpuPercent)}%`;
    cpuMeta.textContent = `${next.cpuCores} cores`;
    cpuFill.style.transform = `scaleX(${Math.max(0, Math.min(1, (next.cpuPercent ?? 0) / 100))})`;
    cpuSparkSlot.replaceChildren(buildSparkline(cpuHistory));

    memCard.className = `vital-card ${levelClass(next.memoryPercent)}`;
    memValue.textContent =
      next.memoryPercent === null ? '—' : `${Math.round(next.memoryPercent)}%`;
    memMeta.textContent = `${formatBytes(next.memoryUsedBytes)} / ${formatBytes(next.memoryTotalBytes)}`;
    memFill.style.transform = `scaleX(${Math.max(0, Math.min(1, (next.memoryPercent ?? 0) / 100))})`;
    memSparkSlot.replaceChildren(buildSparkline(memHistory));

    diskCard.className = `vital-card ${levelClass(next.diskUsedPercent)}`;
    diskValue.textContent =
      next.diskUsedPercent === null
        ? '—'
        : `${Math.round(next.diskUsedPercent)}%`;
    diskMeta.textContent = `${formatBytes(next.diskFreeBytes)} free`;
    diskFill.style.transform = `scaleX(${Math.max(0, Math.min(1, (next.diskUsedPercent ?? 0) / 100))})`;

    const lowBattery =
      next.batteryPercent !== null &&
      next.batteryPercent <= 20 &&
      !next.batteryCharging;
    powerCard.className = `vital-card ${lowBattery ? 'is-high' : ''}`;
    powerValue.textContent =
      next.batteryPercent === null
        ? (next.batterySource ?? 'AC')
        : `${next.batteryPercent}%`;
    powerMeta.textContent =
      next.batteryCharging === true
        ? 'Charging / AC'
        : next.batteryCharging === false
          ? 'On battery'
          : 'Desktop power';
    powerFill.style.transform = `scaleX(${Math.max(0, Math.min(1, (next.batteryPercent ?? 100) / 100))})`;

    ipBtn.textContent = next.localIp ? `IP ${next.localIp}` : 'IP offline';
    ipBtn.disabled = !next.localIp;
    uptimeChip.textContent = `Up ${formatUptime(next.uptimeSeconds)}`;
    renderAwake(next.awake);
  }

  function renderAwake(status: KeepAwakeStatus) {
    awakeStatus = status;
    onAwakeChange?.(status);
    awakeCard.classList.toggle('is-awake', status.active);
    awakeStatusText.textContent = status.active
      ? formatRemaining(status.remainingMs, status.indefinite)
      : 'System sleeps normally';
    awakeMainToggle.textContent = status.active ? 'Turn off' : 'Keep awake';
    subButtons.get('awake')?.classList.toggle('has-dot', status.active);
  }

  async function applyKeepAwake(active: boolean, minutes?: number) {
    if (busy) return;
    busy = true;
    awakeMainToggle.disabled = true;
    for (const btn of presetButtons) btn.disabled = true;
    try {
      const status = await setKeepAwake(active, minutes);
      renderAwake(status);
      announce(
        status.active
          ? minutes
            ? `Keeping awake for ${minutes} minutes.`
            : 'Keep Awake enabled until turned off.'
          : 'Keep Awake turned off.',
      );
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      busy = false;
      awakeMainToggle.disabled = false;
      for (const btn of presetButtons) btn.disabled = false;
    }
  }

  awakeMainToggle.addEventListener(
    'click',
    () => void applyKeepAwake(!awakeStatus.active),
  );

  ipBtn.addEventListener('click', () => {
    if (!vitals?.localIp) return;
    void copyPlainText(vitals.localIp)
      .then(() => announce(`Copied ${vitals!.localIp}.`))
      .catch((error: unknown) => announce(errorMessage(error), true));
  });

  function renderPorts() {
    const query = portSearch.value.trim().toLowerCase();
    const filtered = ports.filter(
      (entry) =>
        !query ||
        String(entry.port).includes(query) ||
        entry.process.toLowerCase().includes(query) ||
        String(entry.pid).includes(query),
    );
    if (!filtered.length) {
      portsList.replaceChildren(
        emptyState(
          query ? 'No matching ports.' : 'No listening TCP ports found.',
          query
            ? 'Try another port number or process name.'
            : 'Local dev servers and listeners will appear here.',
        ),
      );
      return;
    }
    portsList.replaceChildren(
      ...filtered.map((entry) => {
        const li = element('li', 'port-row');
        const badge = element('span', 'port-badge', `:${entry.port}`);
        const info = element('div', 'port-info');
        info.append(
          element('strong', '', entry.process),
          element('small', '', `PID ${entry.pid} · ${entry.address}`),
        );
        const actions = element('div', 'port-actions');
        const copyUrl = button('URL', 'task-button');
        copyUrl.title = `Copy http://localhost:${entry.port}`;
        copyUrl.addEventListener('click', () => {
          const url = `http://localhost:${entry.port}`;
          void copyPlainText(url)
            .then(() => announce(`Copied ${url}.`))
            .catch((error: unknown) => announce(errorMessage(error), true));
        });
        actions.append(copyUrl);
        if (!entry.own && native) {
          const confirming = confirmKillPid === entry.pid;
          const stop = button(
            confirming ? 'Kill?' : 'Stop',
            `task-button ${confirming ? 'is-danger' : ''}`,
          );
          stop.setAttribute(
            'aria-label',
            `Stop ${entry.process} on port ${entry.port}`,
          );
          stop.addEventListener('click', () => {
            if (confirmKillPid !== entry.pid) {
              confirmKillPid = entry.pid;
              clearTimeout(confirmKillTimer);
              confirmKillTimer = setTimeout(() => {
                confirmKillPid = null;
                renderPorts();
              }, 3500);
              renderPorts();
              return;
            }
            confirmKillPid = null;
            clearTimeout(confirmKillTimer);
            stop.disabled = true;
            void killPortProcess(entry.pid)
              .then(async () => {
                announce(
                  `Sent stop signal to ${entry.process} (${entry.pid}).`,
                );
                await refreshPorts();
              })
              .catch((error: unknown) => {
                announce(errorMessage(error), true);
                renderPorts();
              });
          });
          actions.append(stop);
        }
        li.append(badge, info, actions);
        return li;
      }),
    );
  }

  async function refreshPorts() {
    ports = await readListeningPorts();
    renderPorts();
  }

  portSearch.addEventListener('input', renderPorts);
  portsRefresh.addEventListener(
    'click',
    () =>
      void refreshPorts().catch((error: unknown) =>
        announce(errorMessage(error), true),
      ),
  );

  function renderSnippets() {
    const query = snipSearch.value.trim().toLowerCase();
    const filtered = snippets.filter(
      (item) =>
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.trigger.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query),
    );
    if (!filtered.length) {
      const box = element('div', 'snippets-empty-wrap');
      box.append(
        emptyState(
          query ? 'No matching snippets.' : 'Reusable text templates.',
          query
            ? 'Clear search or add a new snippet.'
            : 'Use {date}, {time}, {iso}, or {clipboard} to expand on copy.',
        ),
      );
      if (!query) {
        const starters = element('div', 'starter-chips');
        for (const starter of STARTER_SNIPPETS) {
          const chip = button(`+ ${starter.title}`, 'task-button');
          chip.addEventListener('click', () => {
            const created: Snippet = {
              ...starter,
              id: `snip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              updatedAt: Date.now(),
            };
            void persistSnippets(
              [created, ...snippets],
              'Starter snippet added.',
            );
          });
          starters.append(chip);
        }
        box.append(starters);
      }
      snipList.replaceChildren(box);
      return;
    }
    snipList.replaceChildren(
      ...filtered.map((item) => {
        const li = element('li', 'snippet-card');
        const top = element('div', 'snippet-top');
        top.append(element('strong', '', item.title));
        if (item.trigger)
          top.append(element('code', 'snippet-trigger', item.trigger));
        const body = element('p', 'snippet-preview', item.body);
        const actions = element('div', 'snippet-actions');
        const copyBtn = button('Copy', 'copy-button');
        copyBtn.addEventListener('click', () => {
          const expanded = expandSnippet(item.body);
          void copyPlainText(expanded)
            .then(() => {
              copyBtn.textContent = 'Copied ✓';
              copyBtn.classList.add('is-copied');
              setTimeout(() => {
                copyBtn.textContent = 'Copy';
                copyBtn.classList.remove('is-copied');
              }, 1100);
              announce(`Copied "${item.title}".`);
            })
            .catch((error: unknown) => announce(errorMessage(error), true));
        });
        const editBtn = button('Edit', 'text-button');
        editBtn.addEventListener('click', () => {
          editingSnippetId = item.id;
          snipTitle.value = item.title;
          snipTrigger.value = item.trigger;
          snipBody.value = item.body;
          snipForm.hidden = false;
          snipTitle.focus();
        });
        const delBtn = button('Remove', 'text-button remove-button');
        delBtn.addEventListener('click', () => {
          void persistSnippets(
            snippets.filter((s) => s.id !== item.id),
            'Snippet removed.',
          );
        });
        actions.append(copyBtn, editBtn, delBtn);
        li.append(top, body, actions);
        return li;
      }),
    );
  }

  async function persistSnippets(next: Snippet[], message: string) {
    try {
      snippets = await saveSnippets(next);
      onSnippetsChange?.(snippets);
      renderSnippets();
      announce(message);
    } catch (error) {
      announce(errorMessage(error), true);
    }
  }

  snipNewBtn.addEventListener('click', () => {
    editingSnippetId = null;
    snipTitle.value = '';
    snipTrigger.value = '';
    snipBody.value = '';
    snipForm.hidden = !snipForm.hidden;
    if (!snipForm.hidden) snipTitle.focus();
  });
  snipCancel.addEventListener('click', () => {
    editingSnippetId = null;
    snipForm.hidden = true;
  });
  snipForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = snipTitle.value.trim();
    const trigger = snipTrigger.value.trim();
    const body = snipBody.value;
    if (!title || !body.trim()) return;
    const now = Date.now();
    const next = editingSnippetId
      ? snippets.map((s) =>
          s.id === editingSnippetId
            ? { ...s, title, trigger, body, updatedAt: now }
            : s,
        )
      : [
          {
            id: `snip-${now.toString(36)}`,
            title,
            trigger,
            body,
            updatedAt: now,
          },
          ...snippets,
        ];
    editingSnippetId = null;
    snipForm.hidden = true;
    void persistSnippets(next, 'Snippet saved.');
  });
  snipSearch.addEventListener('input', renderSnippets);

  async function refresh() {
    if (activeSub === 'vitals' || activeSub === 'awake') {
      const next = await readSystemVitals();
      renderVitals(next);
    } else if (activeSub === 'ports') {
      await refreshPorts();
    } else if (activeSub === 'snippets') {
      if (!snippetsLoaded) {
        snippets = await listSnippets();
        snippetsLoaded = true;
        onSnippetsChange?.(snippets);
      }
      renderSnippets();
    }
  }

  selectSub('vitals');

  return {
    section,
    selectSub,
    refresh,
    setKeepAwake: applyKeepAwake,
    getSnippets: () => snippets,
    loadSnippets: async () => {
      if (!snippetsLoaded) {
        snippets = await listSnippets();
        snippetsLoaded = true;
        onSnippetsChange?.(snippets);
      }
      return snippets;
    },
    dispose: () => {
      clearTimeout(confirmKillTimer);
    },
  };
}
