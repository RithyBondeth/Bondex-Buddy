export interface Clip {
  id: number;
  text: string;
  pinned: boolean;
  copiedAt: number;
}

export interface ClipboardSnapshot {
  enabled: boolean;
  autoCleanUrls: boolean;
  autoClearMinutes: number;
  entries: Clip[];
  error: string | null;
  revision: number;
}

export interface KeepAwakeStatus {
  active: boolean;
  indefinite: boolean;
  remainingMs: number | null;
}

export interface SystemVitals {
  cpuPercent: number | null;
  cpuCores: number;
  memoryUsedBytes: number | null;
  memoryTotalBytes: number | null;
  memoryPercent: number | null;
  diskFreeBytes: number | null;
  diskTotalBytes: number | null;
  diskUsedPercent: number | null;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  batterySource: string | null;
  localIp: string | null;
  uptimeSeconds: number | null;
  awake: KeepAwakeStatus;
  sampledAtMs: number;
}

export interface PortEntry {
  pid: number;
  process: string;
  port: number;
  address: string;
  own: boolean;
}

export interface NoteTab {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

export interface ScratchpadData {
  version: 1;
  activeId: string;
  notes: NoteTab[];
}

export interface Snippet {
  id: string;
  title: string;
  trigger: string;
  body: string;
  updatedAt: number;
}

export const agentNames = {
  codex: 'Codex',
  claude: 'Claude Code',
  gemini: 'Gemini CLI',
  antigravity: 'Antigravity',
  cursor: 'Cursor',
};

export type AgentKind = keyof typeof agentNames;
export type AgentStatus =
  'working' | 'needsInput' | 'done' | 'idle' | 'error' | 'stale';

export interface AgentTokens {
  input: number | null;
  output: number | null;
  cached?: number | null;
  total: number;
}

interface AgentActivity {
  toolCalls: number;
  toolFailures: number;
  modelCalls: number;
  thinkingMs: number;
  recentTokensOnly: boolean;
}

export interface AgentUsage extends AgentActivity {
  agent: AgentKind;
  sessions: number;
  projects: number;
  requests: number;
  latestTokens: AgentTokens | null;
  totalTokens: AgentTokens | null;
  primaryModel: string | null;
  lastActiveAt: number | null;
  topProjects: string[];
  tokenSignalAt: number | null;
}

export interface AgentProject {
  name: string;
  agents: AgentKind[];
  sessions: number;
  requests: number;
  toolCalls: number;
  model: string | null;
  tokens: AgentTokens | null;
  lastActiveAt: number;
  live: boolean;
  latestSession: string;
  latestAgent: AgentKind;
}

export interface RateLimitWindow {
  usedPercent: number;
  windowMinutes: number | null;
  resetsAtMs: number | null;
}

export interface AgentRateLimits {
  agent: AgentKind;
  plan: string | null;
  primary: RateLimitWindow | null;
  secondary: RateLimitWindow | null;
  updatedAt: number;
}

export interface AgentTotals {
  sessions: number;
  projects: number;
  requests: number;
  toolCalls: number;
  tokens: AgentTokens | null;
}

export interface AgentSession {
  agent: AgentKind;
  session: string;
  project: string;
  status: AgentStatus;
  activity: string;
  updatedAt: number;
  requests: number;
  turnStartedAt: number | null;
  model: string | null;
  usage: AgentActivity & { tokens: AgentTokens | null };
}

export interface AgentConnection {
  agent: AgentKind;
  installed: boolean;
  detected: boolean;
  error: string | null;
}

export interface AgentSnapshot {
  connections: AgentConnection[];
  sessions: AgentSession[];
  cue: AgentSession | null;
  handoffs: AgentSession[];
  usage: AgentUsage[];
  projects: AgentProject[];
  rateLimits: AgentRateLimits[];
  totals: AgentTotals;
  tokenUsageEnabled: boolean;
}

export type ApprovalDecision = 'allow' | 'deny' | 'defer';
export type AlertLevel = 'info' | 'success' | 'warn' | 'error';

export interface BridgePrefs {
  messageAlerts: boolean;
  interactiveApprovals: boolean;
  nativeNotifications: boolean;
  alertCommand: string;
}

export interface AgentAlert {
  id: string;
  agent: AgentKind | null;
  session: string | null;
  project: string | null;
  title: string;
  message: string;
  level: AlertLevel;
  createdAt: number;
}

export interface ApprovalRequest {
  id: string;
  agent: AgentKind;
  session: string;
  project: string;
  tool: string;
  summary: string;
  createdAt: number;
  expiresAt: number;
}

export interface AgentCliCapability {
  agent: AgentKind;
  canPrompt: boolean;
  mode: 'cli' | 'focus';
  detail: string;
}

export interface PromptExchange {
  id: string;
  agent: AgentKind;
  session: string | null;
  project: string | null;
  prompt: string;
  reply: string | null;
  status: 'running' | 'done' | 'error' | 'copied';
  createdAt: number;
  finishedAt: number | null;
}

export interface BridgeSnapshot {
  prefs: BridgePrefs;
  capabilities: AgentCliCapability[];
  approvals: ApprovalRequest[];
  alerts: AgentAlert[];
  exchanges: PromptExchange[];
}

export interface AskTarget {
  agent: AgentKind;
  session?: string | null;
  project?: string | null;
}

export const disconnectedAgents: AgentConnection[] = (
  Object.keys(agentNames) as AgentKind[]
).map((agent) => ({
  agent,
  installed: false,
  detected: agent === 'codex' || agent === 'claude' || agent === 'antigravity',
  error: null,
}));

export const statusLabels: Record<AgentStatus, string> = {
  working: 'Working',
  needsInput: 'Needs you',
  done: 'Response ready',
  idle: 'Idle',
  error: 'Error',
  stale: 'Signal quiet',
};

export function selectClips(
  entries: Clip[],
  query: string,
  onlyPinned: boolean,
): Clip[] {
  const term = query.trim().toLocaleLowerCase();
  return entries
    .filter(
      (entry) =>
        (!onlyPinned || entry.pinned) &&
        entry.text.toLocaleLowerCase().includes(term),
    )
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || b.copiedAt - a.copiedAt,
    );
}

export function relativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function formatTokensCompact(count: number): string {
  if (count >= 1_000_000)
    return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 1 : 2)}M`;
  if (count >= 1_000)
    return `${(count / 1_000).toFixed(count >= 100_000 ? 0 : 1)}K`;
  return String(count);
}
