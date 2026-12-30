import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  disconnectedAgents,
  type AgentKind,
  type AgentSession,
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
  action: 'pin' | 'remove' | 'clear',
  id?: number,
): Promise<ClipboardSnapshot> {
  if (native) return invoke('clipboard_edit', { action, id });
  switch (action) {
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
  return native
    ? invoke('agent_snapshot')
    : Promise.resolve({
        connections: disconnectedAgents,
        sessions: [],
        cue: null,
        handoffs: [],
        usage: [],
        tokenUsageEnabled: false,
      });
}

export async function handoffAgent(item: AgentSession): Promise<string> {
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
  if (!native)
    throw new Error('Agent connections are available in the desktop app.');
  await invoke('agent_connect', { agent, connect });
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
