import {
  DEFAULT_FOCUS_PRESET,
  isFocusPreset,
  type FocusPreset,
} from '../../website/shared/focus-presets';
import { decodeTasks, TASK_LIMIT, type FocusTask } from './tasks';
import { isWaterInterval, type WaterInterval } from './water';
import { isCompanion, type CompanionId } from './companions';
import { timerDuration, type TimerCheckpoint } from './spirit';
import type { FocusDay } from './focus-day';

export type Decor = 'none' | 'plant' | 'lantern';
export type Outfit = 'none' | 'beanie' | 'scarf';
export type PocketSizeMode = 'compact' | 'spacious';

export interface ToolVisibility {
  clipboard: boolean;
  files: boolean;
  notes: boolean;
  agents: boolean;
  system: boolean;
}

export const DEFAULT_TOOLS: ToolVisibility = {
  clipboard: true,
  files: true,
  notes: true,
  agents: true,
  system: true,
};

interface ActiveFocus {
  timer: TimerCheckpoint;
  taskId: string | null;
}

export interface Progress {
  version: 3;
  companion: CompanionId;
  outfit: Outfit;
  ghost: boolean;
  completedFocusSessions: number;
  decor: Decor;
  lighting: 'auto' | 'day';
  tasks: FocusTask[];
  waterMinutes: WaterInterval;
  roaming: boolean;
  focusPreset: FocusPreset;
  activeFocus: ActiveFocus | null;
  focusDay: FocusDay | null;
  pocketSize: PocketSizeMode;
  keepAwakeFocus: boolean;
  tools: ToolVisibility;
  setupDone: boolean;
}
export const freshProgress = (): Progress => ({
  version: 3,
  companion: 'ember',
  outfit: 'none',
  ghost: false,
  completedFocusSessions: 0,
  decor: 'none',
  lighting: 'auto',
  tasks: [],
  waterMinutes: 0,
  roaming: true,
  focusPreset: DEFAULT_FOCUS_PRESET,
  activeFocus: null,
  focusDay: null,
  pocketSize: 'compact',
  keepAwakeFocus: false,
  tools: { ...DEFAULT_TOOLS },
  setupDone: false,
});
export const unlockAt: Record<Decor, number> = {
  none: 0,
  plant: 1,
  lantern: 3,
};
export function canEquip(
  progress: Pick<Progress, 'completedFocusSessions'>,
  decor: Decor,
): boolean {
  return progress.completedFocusSessions >= unlockAt[decor];
}
export const outfitUnlockAt: Record<Outfit, number> = {
  none: 0,
  beanie: 2,
  scarf: 5,
};
export function canWear(
  progress: Pick<Progress, 'completedFocusSessions'>,
  outfit: Outfit,
): boolean {
  return progress.completedFocusSessions >= outfitUnlockAt[outfit];
}

function decodeActiveFocus(
  raw: unknown,
  tasks: FocusTask[],
): ActiveFocus | null {
  if (raw === null) return null;
  const { timer, taskId } = (raw ?? {}) as Partial<ActiveFocus>;
  if (
    !timer ||
    !['Focus', 'Break'].includes(timer.phase) ||
    !isFocusPreset(timer.preset) ||
    (taskId !== null && !tasks.some(({ id }) => id === taskId))
  )
    throw new Error('Invalid active focus');
  const timing = timer.timing;
  const validTiming =
    timing?.status === 'running'
      ? Number.isSafeInteger(timing.deadline) &&
        timing.deadline >= 0 &&
        timing.deadline <= 8.64e15
      : timing?.status === 'paused' &&
        Number.isSafeInteger(timing.remainingMs) &&
        timing.remainingMs > 0 &&
        timing.remainingMs <= timerDuration(timer.phase, timer.preset);
  if (!validTiming) throw new Error('Invalid focus timer');
  return { timer, taskId: timer.phase === 'Focus' ? taskId! : null };
}

function decodeFocusDay(raw: unknown): FocusDay | null {
  if (raw === null) return null;
  const { day, total, byTask } = (raw ?? {}) as Partial<FocusDay>;
  if (
    typeof day !== 'number' ||
    !Number.isSafeInteger(day) ||
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) ||
    total < 1 ||
    !byTask ||
    typeof byTask !== 'object' ||
    Array.isArray(byTask)
  )
    throw new Error('Invalid focus totals');
  const entries = Object.entries(byTask);
  if (
    entries.length > TASK_LIMIT ||
    entries.some(
      ([id, count]) =>
        !/^[a-f0-9]{24}$/.test(id) || !Number.isSafeInteger(count) || count < 1,
    ) ||
    entries.reduce((sum, [, count]) => sum + count, 0) > total
  )
    throw new Error('Invalid focus task totals');
  return { day, total, byTask };
}

export function decodeTools(raw: unknown): ToolVisibility {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { ...DEFAULT_TOOLS };
  const record = raw as Record<string, unknown>;
  return {
    clipboard: typeof record.clipboard === 'boolean' ? record.clipboard : true,
    files: typeof record.files === 'boolean' ? record.files : true,
    notes: typeof record.notes === 'boolean' ? record.notes : true,
    agents: typeof record.agents === 'boolean' ? record.agents : true,
    system: typeof record.system === 'boolean' ? record.system : true,
  };
}

export function decodeProgress(raw: string | null): Progress {
  if (raw === null) return freshProgress();
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== 'object') throw new Error('Invalid progress');
  const p = data as Record<string, unknown>;
  if (
    (p.version !== 1 && p.version !== 2 && p.version !== 3) ||
    !Number.isSafeInteger(p.completedFocusSessions) ||
    (p.completedFocusSessions as number) < 0 ||
    (p.completedFocusSessions as number) > 1_000_000 ||
    typeof p.decor !== 'string' ||
    !['none', 'plant', 'lantern'].includes(p.decor) ||
    typeof p.lighting !== 'string' ||
    !['auto', 'day'].includes(p.lighting)
  )
    throw new Error('Unsupported or invalid progress');
  if (
    p.version !== 1 &&
    (typeof p.outfit !== 'string' ||
      !['none', 'beanie', 'scarf'].includes(p.outfit) ||
      typeof p.ghost !== 'boolean')
  )
    throw new Error('Invalid wardrobe preferences');
  if (
    p.version === 3 &&
    (!isFocusPreset(p.focusPreset) || typeof p.roaming !== 'boolean')
  )
    throw new Error('Invalid focus or roaming preferences');
  const tasks = p.version === 1 ? [] : decodeTasks(p.tasks);
  const result: Progress = {
    version: 3,
    companion: isCompanion(p.companion) ? p.companion : 'ember',
    outfit: p.version === 1 ? 'none' : (p.outfit as Outfit),
    ghost: p.version === 1 ? false : (p.ghost as boolean),
    completedFocusSessions: p.completedFocusSessions as number,
    decor: p.decor as Decor,
    lighting: p.lighting as Progress['lighting'],
    tasks,
    waterMinutes: isWaterInterval(p.waterMinutes) ? p.waterMinutes : 0,
    roaming: typeof p.roaming === 'boolean' ? p.roaming : true,
    focusPreset: isFocusPreset(p.focusPreset)
      ? p.focusPreset
      : DEFAULT_FOCUS_PRESET,
    activeFocus:
      p.version === 3 ? decodeActiveFocus(p.activeFocus, tasks) : null,
    focusDay: p.version === 3 ? decodeFocusDay(p.focusDay) : null,
    pocketSize: p.pocketSize === 'spacious' ? 'spacious' : 'compact',
    keepAwakeFocus:
      typeof p.keepAwakeFocus === 'boolean' ? p.keepAwakeFocus : false,
    tools: decodeTools(p.tools),
    setupDone: typeof p.setupDone === 'boolean' ? p.setupDone : false,
  };
  if (!canEquip(result, result.decor)) result.decor = 'none';
  if (!canWear(result, result.outfit)) result.outfit = 'none';
  return result;
}
export function awardCompletions(progress: Progress, count: number): Progress {
  if (!Number.isSafeInteger(count) || count < 0)
    throw new Error('Invalid completion count');
  return {
    ...progress,
    completedFocusSessions: Math.min(
      1_000_000,
      progress.completedFocusSessions + count,
    ),
  };
}
