import {
  allowClipboard,
  connectAllAgents,
  editClipboard,
  readAgentBridge,
  readAgents,
  readClipboard,
  readLaunchAtLogin,
  setAgentBridgePrefs,
  setAgentTokenUsage,
  setLaunchAtLogin,
  type LaunchAtLoginState,
} from './api';
import { button, element, errorMessage, type Announce } from './dom';
import { icon } from './icons';
import {
  agentNames,
  type AgentSnapshot,
  type BridgeSnapshot,
  type ClipboardSnapshot,
} from './model';

export interface QuickSetupCallbacks {
  getWellness: () => { waterEnabled: boolean; keepAwakeFocus: boolean };
  allowWellness: (enabled: boolean) => Promise<void>;
  onPermissionsChanged: () => void;
  onDismiss: () => void;
}

export function createQuickSetup(
  announce: Announce,
  callbacks: QuickSetupCallbacks,
) {
  const backdrop = element('div', 'setup-backdrop');
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'quick-setup-title');

  const panel = element('div', 'setup-panel');
  const header = element('header', 'setup-header');
  const titleWrap = element('div', 'setup-title-wrap');
  const badge = element('span', 'setup-badge');
  badge.append(icon('spark'));
  const headingCopy = element('div');
  const title = element('h2', '', 'Quick Allow');
  title.id = 'quick-setup-title';
  const subtitle = element(
    'p',
    '',
    'Click Allow for what you want. Zero config, 100% local.',
  );
  headingCopy.append(title, subtitle);
  titleWrap.append(badge, headingCopy);

  const closeBtn = button('', 'pocket-close');
  closeBtn.setAttribute('aria-label', 'Close Quick Allow');
  closeBtn.append(icon('close'));
  header.append(titleWrap, closeBtn);

  const allowAllBtn = button('Allow all recommended', 'setup-allow-all');
  const list = element('div', 'setup-list');

  const footer = element('footer', 'setup-footer');
  const doneBtn = button('Done', 'task-button');
  const privacy = element('span', 'setup-privacy', 'Revoke anytime');
  footer.append(privacy, doneBtn);

  panel.append(header, allowAllBtn, list, footer);
  backdrop.append(panel);

  let open = false;
  let busy = false;
  let clip: ClipboardSnapshot | null = null;
  let agents: AgentSnapshot | null = null;
  let bridge: BridgeSnapshot | null = null;
  let login: LaunchAtLoginState = { enabled: false, editable: false };

  function row(
    iconName: string,
    label: string,
    desc: string,
    allowed: boolean,
    actionLabel: string,
    onClick: () => Promise<void>,
  ) {
    const item = element('div', 'setup-row');
    item.classList.toggle('is-allowed', allowed);
    const lead = element('span', 'setup-row-icon');
    lead.append(icon(iconName));
    const copy = element('div', 'setup-row-copy');
    copy.append(element('strong', '', label), element('small', '', desc));
    const action = button(
      allowed ? 'Allowed ✓' : actionLabel,
      `setup-row-btn ${allowed ? 'is-allowed' : ''}`,
    );
    action.disabled = busy;
    action.addEventListener('click', () => void runAction(onClick));
    item.append(lead, copy, action);
    return item;
  }

  function render() {
    const detected = (agents?.connections ?? []).filter((c) => c.detected);
    const unconnectedDetected = detected.filter(
      (c) => !c.installed && !c.error,
    );
    const connected = (agents?.connections ?? []).filter((c) => c.installed);
    const hasTokenProvider = (agents?.connections ?? []).some(
      (c) =>
        (c.agent === 'codex' || c.agent === 'claude') &&
        (c.detected || c.installed),
    );
    const wellness = callbacks.getWellness();
    const wellnessOn = wellness.waterEnabled && wellness.keepAwakeFocus;
    const clipAllowed = Boolean(clip?.enabled);
    const agentsAllConnected =
      detected.length > 0
        ? unconnectedDetected.length === 0
        : connected.length > 0;
    const tokensAllowed = Boolean(agents?.tokenUsageEnabled);
    const petBridgeAllowed = Boolean(
      bridge?.prefs.messageAlerts && bridge?.prefs.interactiveApprovals,
    );

    const pendingCount =
      Number(!clipAllowed) +
      Number(unconnectedDetected.length > 0) +
      Number(hasTokenProvider && !tokensAllowed) +
      Number(!petBridgeAllowed) +
      Number(!wellnessOn);

    allowAllBtn.disabled = busy || pendingCount === 0;
    allowAllBtn.textContent =
      pendingCount === 0
        ? 'All recommended features allowed ✓'
        : `Allow all recommended (${pendingCount})`;
    allowAllBtn.classList.toggle('is-complete', pendingCount === 0);

    const rows: HTMLElement[] = [
      row(
        'clipboard',
        'Clipboard & Clean URLs',
        'Remember copied text & strip tracking params.',
        clipAllowed,
        'Allow',
        async () => {
          if (clipAllowed) {
            clip = await editClipboard('pause');
            announce('Clipboard capture paused.');
          } else {
            clip = await allowClipboard(true);
            announce('Clipboard & Clean URLs allowed.');
          }
        },
      ),
    ];

    const detectedNames = detected.map((c) => agentNames[c.agent]).join(', ');
    const agentDesc =
      unconnectedDetected.length > 0
        ? `Found ${unconnectedDetected.map((c) => agentNames[c.agent]).join(', ')}`
        : connected.length > 0
          ? `Connected: ${connected.map((c) => agentNames[c.agent]).join(', ')}`
          : detectedNames
            ? `Found ${detectedNames}`
            : 'Auto-connects installed coding agents';

    rows.push(
      row(
        'agents',
        'AI Coding Agents',
        agentDesc,
        agentsAllConnected && connected.length > 0,
        unconnectedDetected.length > 1
          ? `Allow (${unconnectedDetected.length})`
          : 'Allow',
        async () => {
          if (unconnectedDetected.length > 0) {
            const res = await connectAllAgents();
            if (res.connected.length)
              announce(
                `Connected ${res.connected.map((a) => agentNames[a]).join(', ')}. Restart agents to apply.`,
              );
            else if (res.failed.length) announce(res.failed[0].error, true);
          } else if (connected.length === 0) {
            announce(
              'No local agents detected yet. Open the Agents tab to connect manually.',
            );
          }
        },
      ),
    );

    if (hasTokenProvider) {
      rows.push(
        row(
          'system',
          'Local Token Counts',
          'Numeric token totals for Codex & Claude.',
          tokensAllowed,
          'Allow',
          async () => {
            await setAgentTokenUsage(!tokensAllowed);
            announce(
              !tokensAllowed
                ? 'Local token counters allowed.'
                : 'Local token counters turned off.',
            );
          },
        ),
      );
    }

    rows.push(
      row(
        'spark',
        'Pet Alerts & Approvals',
        'Show AI message bubbles & Allow/Deny prompts on your pet.',
        petBridgeAllowed,
        'Allow',
        async () => {
          const next = !petBridgeAllowed;
          await setAgentBridgePrefs({
            messageAlerts: next,
            interactiveApprovals: next,
            nativeNotifications: next,
          });
          announce(
            next
              ? 'Pet alerts & permission approvals allowed.'
              : 'Pet alerts & permission approvals paused.',
          );
        },
      ),
    );

    rows.push(
      row(
        'water',
        'Water Walks & Focus Awake',
        '60m water reminders + stay awake during focus.',
        wellnessOn,
        'Allow',
        async () => {
          await callbacks.allowWellness(!wellnessOn);
          announce(
            !wellnessOn
              ? 'Water walks & Focus Keep Awake allowed.'
              : 'Water walks & Focus Keep Awake turned off.',
          );
        },
      ),
    );

    if (login.editable) {
      rows.push(
        row(
          'bolt',
          'Launch at Login',
          'Start Bondex Buddy when you sign in.',
          login.enabled,
          'Allow',
          async () => {
            login = await setLaunchAtLogin(!login.enabled);
            announce(
              login.enabled
                ? 'Launch at login allowed.'
                : 'Launch at login turned off.',
            );
          },
        ),
      );
    }

    list.replaceChildren(...rows);
  }

  async function refresh() {
    const [nextClip, nextAgents, nextBridge, nextLogin] = await Promise.all([
      readClipboard().catch(() => null),
      readAgents().catch(() => null),
      readAgentBridge().catch(() => null),
      readLaunchAtLogin().catch(() => ({ enabled: false, editable: false })),
    ]);
    clip = nextClip;
    agents = nextAgents;
    bridge = nextBridge;
    login = nextLogin;
    render();
  }

  async function runAction(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    render();
    try {
      await fn();
      callbacks.onPermissionsChanged();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      busy = false;
      await refresh().catch(() => {});
    }
  }

  allowAllBtn.addEventListener('click', () => {
    void runAction(async () => {
      const enabledNames: string[] = [];
      if (!clip?.enabled) {
        clip = await allowClipboard(true);
        enabledNames.push('Clipboard');
      }
      const res = await connectAllAgents();
      if (res.connected.length)
        enabledNames.push(
          `${res.connected.length} ${res.connected.length === 1 ? 'agent' : 'agents'}`,
        );
      const hasTokenProvider = (agents?.connections ?? []).some(
        (c) =>
          (c.agent === 'codex' || c.agent === 'claude') &&
          (c.detected || c.installed),
      );
      if (hasTokenProvider && !agents?.tokenUsageEnabled) {
        await setAgentTokenUsage(true);
        enabledNames.push('Token counts');
      }
      if (!bridge?.prefs.messageAlerts || !bridge?.prefs.interactiveApprovals) {
        await setAgentBridgePrefs({
          messageAlerts: true,
          interactiveApprovals: true,
          nativeNotifications: true,
        });
        enabledNames.push('Pet alerts');
      }
      const wellness = callbacks.getWellness();
      if (!wellness.waterEnabled || !wellness.keepAwakeFocus) {
        await callbacks.allowWellness(true);
        enabledNames.push('Water & Awake');
      }
      if (res.failed.length) {
        announce(res.failed[0].error, true);
      } else if (enabledNames.length) {
        announce(`Allowed: ${enabledNames.join(', ')}.`);
      }
    });
  });

  function close(markDone = true) {
    if (!open) return;
    open = false;
    backdrop.hidden = true;
    if (markDone) callbacks.onDismiss();
  }

  closeBtn.addEventListener('click', () => close(true));
  doneBtn.addEventListener('click', () => close(true));
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close(true);
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  });

  return {
    element: backdrop,
    isOpen: () => open,
    open: () => {
      open = true;
      backdrop.hidden = false;
      void refresh();
      requestAnimationFrame(() =>
        (allowAllBtn.disabled ? doneBtn : allowAllBtn).focus({
          preventScroll: true,
        }),
      );
    },
    close,
  };
}
