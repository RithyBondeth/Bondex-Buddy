import type { FocusTask } from './tasks';

export interface FocusDay {
  day: number;
  total: number;
  byTask: Record<string, number>;
}

export function localDay(timestamp: number): number {
  const date = new Date(timestamp);
  return (
    date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate()
  );
}

export function recordFocusDay(
  previous: FocusDay | null,
  completedAt: number,
  tasks: FocusTask[],
  taskId: string | null,
): FocusDay {
  const day = localDay(completedAt);
  const sameDay = previous?.day === day ? previous : null;
  const byTask: FocusDay['byTask'] = {};
  // Keep counters for existing tasks. Removed tasks remain in the day total.
  for (const task of tasks) {
    const count = (sameDay?.byTask[task.id] ?? 0) + Number(task.id === taskId);
    if (count) byTask[task.id] = count;
  }
  return { day, total: (sameDay?.total ?? 0) + 1, byTask };
}
