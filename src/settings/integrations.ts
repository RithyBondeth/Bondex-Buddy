import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { connectAgent, connectAllAgents } from '../buddy/api';
import { button, element, errorMessage, type Announce } from '../buddy/dom';
import {
  agentNames,
  disconnectedAgents,
  type AgentSnapshot,
} from '../buddy/model';
import {
  settingRow,
  settingSelect,
  settingSwitch,
  settingsGroup,
} from './habitat';

type CaptureStatus = {
  enabled: boolean;
  autoCleanUrls: boolean;
  autoClearMinutes: number;
  error: string | null;
};

export function integrationSettings(announce: Announce) {
  const native = isTauri();
  const section = element('div', 'settings-pane');
  const clipboard = settingsGroup('Clipboard');
  const capture = settingSwitch();
  const autoCleanUrls = settingSwitch();
  const autoClearMinutes = settingSelect([
    ['0', 'Off'],
    ['2', 'After 2 min'],
    ['5', 'After 5 min'],
    ['15', 'After 15 min'],
  ]);
  const captureError = element('p', 'inline-error');
  captureError.hidden = true;
  clipboard.append(
    settingRow(
      'Clipboard capture',
      capture,
      'Collects new text you copy. Only pinned clips stay after you quit.',
    ),
    settingRow(
      'Auto-clean copied URLs',
      autoCleanUrls,
      'Automatically strips utm_*, fbclid, gclid, si, and tracking params.',
    ),
    settingRow(
      'Auto-clear system clipboard',
      autoClearMinutes,
      'Clears the OS clipboard after inactivity while keeping your pinned clips.',
    ),
    captureError,
  );

  const agents = settingsGroup('AI agents');
  const allowAllRow = element('div', 'agents-allow-all-row');
  allowAllRow.hidden = true;
  const allowAllLabel = element('small', '', '');
  const allowAllBtn = button('Allow all detected', 'connect-button');
  allowAllRow.append(allowAllLabel, allowAllBtn);
  const connections = element('div', 'agent-connections');
  const guidance = element(
    'p',
    'settings-note',
    'Click Allow to add local activity hooks with automatic backups. Restart the agent afterward. In Codex, review hooks in Settings → Hooks.',
  );
  const tokenUsage = settingSwitch();
  tokenUsage.disabled = true;
  agents.append(
    allowAllRow,
    connections,
    guidance,
    settingRow(
      'Codex and Claude token usage',
      tokenUsage,
      'Read token counters from connected sessions’ local logs. Bondex Buddy saves only the usage numbers.',
    ),
  );
  section.append(clipboard, agents);
  let clipboardBusy = false;
  let agentBusy = false;
  let tokenUsageBusy = false;
  let stopped = false;

  function renderCapture(state: CaptureStatus) {
    capture.checked = state.enabled;
    autoCleanUrls.checked = state.autoCleanUrls;
    autoClearMinutes.value = String(state.autoClearMinutes ?? 0);
    capture.disabled = !native;
    autoCleanUrls.disabled = !native;
    autoClearMinutes.disabled = !native;
    captureError.textContent = state.error;
    captureError.hidden = !state.error;
  }

  function renderConnections(items: AgentSnapshot['connections']) {
    const focused = document.activeElement as HTMLElement | null;
    const activeAgent = connections.contains(focused)
      ? focused?.dataset.agent
      : undefined;
    const pendingDetected = items.filter(
      (entry) => entry.detected && !entry.installed && !entry.error,
    );
    allowAllRow.hidden = pendingDetected.length === 0;
    allowAllBtn.disabled = !native || agentBusy;
    allowAllLabel.textContent =
      pendingDetected.length === 1
        ? `Detected ${agentNames[pendingDetected[0].agent]} on this computer.`
        : `Detected ${pendingDetected.length} coding agents ready to connect.`;
    allowAllBtn.textContent =
      pendingDetected.length > 1
        ? `Allow all (${pendingDetected.length})`
        : 'Allow detected';

    connections.replaceChildren(
      ...items.map((entry) => {
        const row = element('div', 'agent-connection');
        const detail = element('div', 'setting-description');
        const titleRow = element('span', 'agent-title-line');
        titleRow.append(element('span', '', agentNames[entry.agent]));
        if (entry.detected && !entry.installed) {
          titleRow.append(element('em', 'detected-pill', 'Detected'));
        }
        detail.append(
          titleRow,
          element(
            'small',
            '',
            entry.error
              ? 'Setup needs attention'
              : entry.installed
                ? 'Allowed · Hooks installed'
                : entry.detected
                  ? 'Found on this device · Ready'
                  : 'Not detected',
          ),
        );
        const control = button(
          entry.installed ? 'Disconnect' : 'Allow',
          `connect-button ${entry.installed ? 'is-connected' : ''}`,
        );
        control.dataset.agent = entry.agent;
        control.disabled = !native || agentBusy;
        control.setAttribute(
          'aria-label',
          `${entry.installed ? 'Disconnect' : 'Allow'} ${agentNames[entry.agent]}`,
        );
        control.addEventListener('click', async () => {
          if (agentBusy) return;
          agentBusy = true;
          connections
            .querySelectorAll('button')
            .forEach((item) => (item.disabled = true));
          allowAllBtn.disabled = true;
          try {
            await connectAgent(entry.agent, !entry.installed);
            announce(
              `${agentNames[entry.agent]} ${entry.installed ? 'disconnected' : 'allowed'}. Restart it to apply the change.`,
            );
          } catch (error) {
            announce(errorMessage(error), true);
          } finally {
            agentBusy = false;
            try {
              await refreshAgents();
              connections
                .querySelector<HTMLButtonElement>(
                  `[data-agent="${entry.agent}"]`,
                )
                ?.focus();
            } catch (error) {
              renderConnections(items);
              announce(errorMessage(error), true);
            }
          }
        });
        row.append(detail, control);
        if (entry.error)
          row.append(
            element('p', 'inline-error connection-error', entry.error),
          );
        return row;
      }),
    );
    if (activeAgent)
      connections
        .querySelector<HTMLButtonElement>(`[data-agent="${activeAgent}"]`)
        ?.focus();
  }

  allowAllBtn.addEventListener('click', async () => {
    if (!native || agentBusy) return;
    agentBusy = true;
    allowAllBtn.disabled = true;
    connections
      .querySelectorAll('button')
      .forEach((item) => (item.disabled = true));
    try {
      const res = await connectAllAgents();
      if (res.connected.length)
        announce(
          `Allowed ${res.connected.map((a) => agentNames[a]).join(', ')}. Restart agents to apply.`,
        );
      else if (res.failed.length) announce(res.failed[0].error, true);
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      agentBusy = false;
      await refreshAgents().catch((error: unknown) =>
        announce(errorMessage(error), true),
      );
    }
  });

  async function refreshClipboard() {
    if (!native || clipboardBusy) return;
    const state = await invoke<CaptureStatus>('clipboard_capture_status');
    if (!clipboardBusy) renderCapture(state);
  }

  async function refreshAgents() {
    if (!native || agentBusy) return;
    const items =
      await invoke<AgentSnapshot['connections']>('agent_connections');
    if (!agentBusy) renderConnections(items);
  }

  async function refreshTokenUsage() {
    if (!native || tokenUsageBusy) return;
    const enabled = await invoke<boolean>('agent_token_usage');
    if (!tokenUsageBusy) {
      tokenUsage.checked = enabled;
      tokenUsage.disabled = false;
    }
  }

  tokenUsage.addEventListener('change', async () => {
    const enabled = tokenUsage.checked;
    tokenUsageBusy = true;
    tokenUsage.disabled = true;
    try {
      tokenUsage.checked = await invoke<boolean>('set_agent_token_usage', {
        enabled,
      });
    } catch (error) {
      tokenUsage.checked = !enabled;
      announce(errorMessage(error), true);
    } finally {
      tokenUsageBusy = false;
      tokenUsage.disabled = false;
    }
  });

  capture.addEventListener('change', async () => {
    const enabled = capture.checked;
    clipboardBusy = true;
    capture.disabled = true;
    try {
      renderCapture(
        await invoke<CaptureStatus>('set_clipboard_capture', { enabled }),
      );
    } catch (error) {
      capture.checked = !enabled;
      capture.disabled = false;
      announce(errorMessage(error), true);
    } finally {
      clipboardBusy = false;
    }
  });

  async function updateClipboardOptions() {
    const prevClean = autoCleanUrls.checked;
    const minutes = Number(autoClearMinutes.value);
    clipboardBusy = true;
    autoCleanUrls.disabled = true;
    autoClearMinutes.disabled = true;
    try {
      renderCapture(
        await invoke<CaptureStatus>('set_clipboard_options', {
          autoCleanUrls: prevClean,
          autoClearMinutes: minutes,
        }),
      );
    } catch (error) {
      announce(errorMessage(error), true);
      await refreshClipboard().catch(() => {});
    } finally {
      clipboardBusy = false;
      if (native) {
        autoCleanUrls.disabled = false;
        autoClearMinutes.disabled = false;
      }
    }
  }

  autoCleanUrls.addEventListener('change', () => void updateClipboardOptions());
  autoClearMinutes.addEventListener(
    'change',
    () => void updateClipboardOptions(),
  );

  let unlisten: (() => void) | undefined;
  if (native) {
    void listen('integrations-changed', () => {
      if (!stopped) void refreshAll().catch(() => {});
    }).then((stop) => {
      if (stopped) stop();
      else unlisten = stop;
    });
  } else {
    renderConnections(disconnectedAgents);
  }

  async function refreshAll() {
    await Promise.all([
      refreshClipboard(),
      refreshAgents(),
      refreshTokenUsage(),
    ]);
  }

  return {
    section,
    refresh: refreshAll,
    dispose() {
      stopped = true;
      unlisten?.();
    },
  };
}
