import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  disconnectedAgents,
  type AgentKind,
  type AgentSnapshot,
  type ClipboardSnapshot,
  type KeepAwakeStatus,
  type PortEntry,
  type ScratchpadData,
  type Snippet,
  type SystemVitals,
} from './model';

const preview: ClipboardSnapshot = {
  enabled: false,
  autoCleanUrls: false,
  autoClearMinutes: 0,
  entries: [],
  error: null,
  revision: 0,
};

const previewAgentState: {
  connections: AgentSnapshot['connections'];
  tokenUsageEnabled: boolean;
} = {
  connections: structuredClone(disconnectedAgents),
  tokenUsageEnabled: false,
};

let previewAwake: KeepAwakeStatus & { expiresAt: number | null } = {
  active: false,
  indefinite: false,
  remainingMs: null,
  expiresAt: null,
};

const SCRATCHPAD_KEY = 'bondex-buddy:scratchpad:v1';
const SNIPPETS_KEY = 'bondex-buddy:snippets:v1';

export const native = isTauri();

export function readClipboard(): Promise<ClipboardSnapshot> {
  return native
    ? invoke('clipboard_snapshot')
    : Promise.resolve(structuredClone(preview));
}

export async function editClipboard(
  action: 'enable' | 'pause' | 'pin' | 'remove' | 'clear',
  id?: number,
): Promise<ClipboardSnapshot> {
  if (native) return invoke('clipboard_edit', { action, id });
  switch (action) {
    case 'enable':
      preview.enabled = true;
      break;
    case 'pause':
      preview.enabled = false;
      break;
    case 'clear':
      preview.entries = [];
      break;
    case 'remove':
      preview.entries = preview.entries.filter((entry) => entry.id !== id);
      break;
    case 'pin': {
      const entry = preview.entries.find((entry) => entry.id === id);
      if (entry) entry.pinned = !entry.pinned;
    }
  }
  preview.revision++;
  return structuredClone(preview);
}

export async function allowClipboard(
  cleanUrls = true,
): Promise<ClipboardSnapshot> {
  if (native) return invoke('allow_clipboard', { cleanUrls });
  preview.enabled = true;
  if (cleanUrls) preview.autoCleanUrls = true;
  preview.revision++;
  return structuredClone(preview);
}

export async function copyClip(id: number): Promise<void> {
  if (native) return invoke('clipboard_copy', { id });
  const entry = preview.entries.find((entry) => entry.id === id);
  if (!entry) throw new Error('Clip no longer exists');
  await navigator.clipboard.writeText(entry.text);
}

export async function copyPlainText(text: string): Promise<void> {
  if (native) return invoke('copy_text', { text });
  await navigator.clipboard.writeText(text);
}

export function addPreviewClips(): void {
  const now = Date.now();
  preview.entries = [
    {
      id: 1,
      text: 'Small steps. Good things.',
      pinned: true,
      copiedAt: now - 300_000,
    },
    {
      id: 2,
      text: 'https://bondex-buddy.vercel.app/?utm_source=demo&ref_src=pocket',
      pinned: false,
      copiedAt: now - 60_000,
    },
    {
      id: 3,
      text: 'npm run desktop:dev',
      pinned: false,
      copiedAt: now - 30_000,
    },
    {
      id: 4,
      text: 'A little room for your next big idea.\nKeep it close with Ember.',
      pinned: false,
      copiedAt: now - 90_000,
    },
  ];
  preview.revision++;
}

export function readAgents(): Promise<AgentSnapshot> {
  if (native) return invoke('agent_snapshot');
  const connected = previewAgentState.connections
    .filter((c) => c.installed)
    .map((c) => c.agent);
  const now = Date.now();
  const sampleProjects: AgentSnapshot['projects'] = connected.length
    ? [
        ...(connected.includes('antigravity')
          ? [
              {
                name: 'Bondex-Buddy',
                agents: ['antigravity'] as AgentKind[],
                sessions: 2,
                requests: 14,
                toolCalls: 42,
                model: 'gemini-4-neon-high',
                tokens: {
                  input: 1_007_000,
                  cached: 864_600,
                  output: 6_717,
                  total: 1_013_717,
                },
                lastActiveAt: now - 120_000,
                live: false,
                latestSession: 'demo-agy-1',
                latestAgent: 'antigravity' as AgentKind,
              },
            ]
          : []),
        ...(connected.includes('codex')
          ? [
              {
                name: 'Bondeth Portfolio',
                agents: ['codex'] as AgentKind[],
                sessions: 3,
                requests: 22,
                toolCalls: 64,
                model: 'gpt-6.3-astra',
                tokens: previewAgentState.tokenUsageEnabled
                  ? {
                      input: 12_400_000,
                      cached: 11_800_000,
                      output: 98_400,
                      total: 12_498_400,
                    }
                  : null,
                lastActiveAt: now - 1_800_000,
                live: false,
                latestSession: 'demo-codex-1',
                latestAgent: 'codex' as AgentKind,
              },
            ]
          : []),
        ...(connected.includes('claude')
          ? [
              {
                name: 'Apsara-Elearning-API',
                agents: ['claude'] as AgentKind[],
                sessions: 2,
                requests: 18,
                toolCalls: 31,
                model: 'claude-opus-5-6',
                tokens: previewAgentState.tokenUsageEnabled
                  ? {
                      input: 4_150_000,
                      cached: 3_720_000,
                      output: 44_200,
                      total: 4_194_200,
                    }
                  : null,
                lastActiveAt: now - 5_400_000,
                live: false,
                latestSession: 'demo-claude-1',
                latestAgent: 'claude' as AgentKind,
              },
            ]
          : []),
      ]
    : [];
  const totalTokens = sampleProjects.reduce<AgentSnapshot['totals']['tokens']>(
    (acc, p) => {
      if (!p.tokens) return acc;
      if (!acc) return { ...p.tokens };
      return {
        input: (acc.input ?? 0) + (p.tokens.input ?? 0),
        cached: (acc.cached ?? 0) + (p.tokens.cached ?? 0),
        output: (acc.output ?? 0) + (p.tokens.output ?? 0),
        total: acc.total + p.tokens.total,
      };
    },
    null,
  );
  const usage: AgentSnapshot['usage'] = connected.map((agent) => {
    const mine = sampleProjects.filter((p) => p.latestAgent === agent);
    const first = mine[0];
    return {
      agent,
      sessions: mine.reduce((s, p) => s + p.sessions, 0),
      projects: mine.length,
      requests: mine.reduce((s, p) => s + p.requests, 0),
      toolCalls: mine.reduce((s, p) => s + p.toolCalls, 0),
      toolFailures: 0,
      modelCalls: mine.reduce((s, p) => s + p.requests * 2, 0),
      thinkingMs: 0,
      latestTokens: first?.tokens ?? null,
      totalTokens: first?.tokens ?? null,
      primaryModel: first?.model ?? null,
      lastActiveAt: first?.lastActiveAt ?? null,
      topProjects: mine.map((p) => p.name),
      recentTokensOnly: false,
      tokenSignalAt: first?.lastActiveAt ?? null,
    };
  });
  return Promise.resolve({
    connections: structuredClone(previewAgentState.connections),
    sessions: [],
    cue: null,
    handoffs: [],
    usage,
    projects: sampleProjects,
    rateLimits: connected.includes('codex')
      ? [
          {
            agent: 'codex',
            plan: 'plus',
            primary: {
              usedPercent: 68,
              windowMinutes: 300,
              resetsAtMs: now + 72 * 60_000,
            },
            secondary: {
              usedPercent: 16,
              windowMinutes: 10080,
              resetsAtMs: now + 6 * 86_400_000,
            },
            updatedAt: now - 120_000,
          },
        ]
      : [],
    totals: {
      sessions: sampleProjects.reduce((s, p) => s + p.sessions, 0),
      projects: sampleProjects.length,
      requests: sampleProjects.reduce((s, p) => s + p.requests, 0),
      toolCalls: sampleProjects.reduce((s, p) => s + p.toolCalls, 0),
      tokens: totalTokens,
    },
    tokenUsageEnabled: previewAgentState.tokenUsageEnabled,
  });
}

export async function handoffAgent(item: {
  agent: AgentKind;
  session: string;
}): Promise<string> {
  if (!native) throw new Error('Session shortcuts run in the desktop app.');
  const result = await invoke<'opened' | 'copiedCommand' | 'copiedSession'>(
    'agent_handoff',
    { agent: item.agent, session: item.session },
  );
  if (result === 'opened') return 'Sent the session to Codex.';
  if (result === 'copiedSession') return 'Copied the Cursor session ID.';
  return 'Copied the resume command. Run it from the session’s workspace.';
}

export async function connectAgent(
  agent: AgentKind,
  connect: boolean,
): Promise<void> {
  if (!native) {
    const entry = previewAgentState.connections.find((c) => c.agent === agent);
    if (entry) entry.installed = connect;
    if (connect && (agent === 'codex' || agent === 'claude'))
      previewAgentState.tokenUsageEnabled = true;
    return;
  }
  await invoke('agent_connect', { agent, connect });
}

export interface BatchConnectResult {
  connected: AgentKind[];
  failed: { agent: string; error: string }[];
}

export async function connectAllAgents(
  agents?: AgentKind[],
): Promise<BatchConnectResult> {
  if (!native) {
    const targets = agents
      ? previewAgentState.connections.filter((c) => agents.includes(c.agent))
      : previewAgentState.connections.filter((c) => c.detected && !c.installed);
    for (const item of targets) item.installed = true;
    if (targets.some((t) => t.agent === 'codex' || t.agent === 'claude'))
      previewAgentState.tokenUsageEnabled = true;
    return {
      connected: targets.map((t) => t.agent),
      failed: [],
    };
  }
  return invoke('agent_connect_all', { agents: agents ?? null });
}

export async function setAgentTokenUsage(enabled: boolean): Promise<boolean> {
  if (!native) {
    previewAgentState.tokenUsageEnabled = enabled;
    return enabled;
  }
  return invoke('set_agent_token_usage', { enabled });
}

export interface LaunchAtLoginState {
  enabled: boolean;
  editable: boolean;
}

export async function readLaunchAtLogin(): Promise<LaunchAtLoginState> {
  if (!native) return { enabled: false, editable: false };
  return invoke('launch_at_login');
}

export async function setLaunchAtLogin(
  enabled: boolean,
): Promise<LaunchAtLoginState> {
  if (!native) return { enabled: false, editable: false };
  return invoke('set_launch_at_login', { enabled });
}

function readPreviewAwake(): KeepAwakeStatus {
  const now = Date.now();
  if (
    previewAwake.active &&
    previewAwake.expiresAt !== null &&
    now >= previewAwake.expiresAt
  ) {
    previewAwake = {
      active: false,
      indefinite: false,
      remainingMs: null,
      expiresAt: null,
    };
  }
  return {
    active: previewAwake.active,
    indefinite: previewAwake.active && previewAwake.indefinite,
    remainingMs:
      previewAwake.active && previewAwake.expiresAt !== null
        ? Math.max(0, previewAwake.expiresAt - now)
        : null,
  };
}

export async function readSystemVitals(): Promise<SystemVitals> {
  if (native) return invoke('system_vitals');
  const t = Date.now() / 1000;
  return {
    cpuPercent: 18 + Math.round(Math.sin(t / 2) * 8 + 8),
    cpuCores: navigator.hardwareConcurrency || 8,
    memoryUsedBytes: 9.4 * 1024 ** 3,
    memoryTotalBytes: 16 * 1024 ** 3,
    memoryPercent: 58.7,
    diskFreeBytes: 142 * 1024 ** 3,
    diskTotalBytes: 512 * 1024 ** 3,
    diskUsedPercent: 72.3,
    batteryPercent: 88,
    batteryCharging: true,
    batterySource: 'AC Power',
    localIp: '192.168.1.42',
    uptimeSeconds: 18_420,
    awake: readPreviewAwake(),
    sampledAtMs: Date.now(),
  };
}

export async function readKeepAwake(): Promise<KeepAwakeStatus> {
  if (native) return invoke('keep_awake_status');
  return readPreviewAwake();
}

export async function setKeepAwake(
  active: boolean,
  minutes?: number,
): Promise<KeepAwakeStatus> {
  if (native) return invoke('set_keep_awake', { active, minutes });
  previewAwake = active
    ? {
        active: true,
        indefinite: minutes === undefined,
        remainingMs: minutes === undefined ? null : minutes * 60_000,
        expiresAt: minutes === undefined ? null : Date.now() + minutes * 60_000,
      }
    : { active: false, indefinite: false, remainingMs: null, expiresAt: null };
  return readPreviewAwake();
}

export async function readListeningPorts(): Promise<PortEntry[]> {
  if (native) return invoke('listening_ports');
  return [
    { pid: 4120, process: 'vite', port: 1420, address: '127.0.0.1', own: true },
    {
      pid: 8821,
      process: 'node',
      port: 3000,
      address: '127.0.0.1',
      own: false,
    },
    {
      pid: 9012,
      process: 'postgres',
      port: 5432,
      address: '127.0.0.1',
      own: false,
    },
  ];
}

export async function killPortProcess(pid: number): Promise<void> {
  if (!native)
    throw new Error('Stopping processes is available in the desktop app.');
  await invoke('kill_port_process', { pid });
}

export async function loadScratchpad(): Promise<ScratchpadData> {
  if (native) return invoke('scratchpad_load');
  try {
    const raw = localStorage.getItem(SCRATCHPAD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ScratchpadData;
      if (parsed.version === 1 && parsed.notes?.length) return parsed;
    }
  } catch {
    // ignore corrupt preview storage
  }
  return {
    version: 1,
    activeId: 'note-1',
    notes: [
      {
        id: 'note-1',
        title: 'Scratch',
        body: '',
        updatedAt: Date.now(),
      },
    ],
  };
}

export async function saveScratchpad(
  data: ScratchpadData,
): Promise<ScratchpadData> {
  if (native) return invoke('scratchpad_save', { data });
  try {
    localStorage.setItem(SCRATCHPAD_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors in preview
  }
  return data;
}

export async function listSnippets(): Promise<Snippet[]> {
  if (native) return invoke('snippets_list');
  try {
    const raw = localStorage.getItem(SNIPPETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Snippet[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore corrupt preview storage
  }
  return [];
}

export async function saveSnippets(snippets: Snippet[]): Promise<Snippet[]> {
  if (native) return invoke('snippets_save', { snippets });
  try {
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets));
  } catch {
    // ignore quota errors in preview
  }
  return snippets;
}
