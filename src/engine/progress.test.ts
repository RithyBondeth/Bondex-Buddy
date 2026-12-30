import { expect, it } from 'vitest';
import {
  awardCompletions,
  canEquip,
  decodeProgress,
  freshProgress,
} from './progress';
import { SpiritEngine, FOCUS_MS } from './spirit';
import { localDay, recordFocusDay } from './focus-day';
import { creditTask, dueReminders } from './tasks';
import { openProgressStore } from '../platform/progress-store';

it('unlocks permanent decor from completed focus sessions only', () => {
  const engine = new SpiritEngine();
  engine.toggleTimer(0);
  engine.resetTimer(1000);
  expect(
    canEquip(
      awardCompletions(
        freshProgress(),
        engine.read(FOCUS_MS).completedFocusSessions,
      ),
      'plant',
    ),
  ).toBe(false);
  engine.toggleTimer(FOCUS_MS);
  const progress = awardCompletions(
    freshProgress(),
    engine.read(FOCUS_MS * 2).completedFocusSessions,
  );
  expect(canEquip(progress, 'plant')).toBe(true);
  expect(canEquip(progress, 'lantern')).toBe(false);
  expect(canEquip(awardCompletions(progress, 2), 'lantern')).toBe(true);
});
it('round-trips progress, equipment, and preferences and strips unrelated fields', () => {
  const data = {
    ...freshProgress(),
    companion: 'iron-man',
    completedFocusSessions: 3,
    decor: 'lantern',
    lighting: 'day',
    activity: 'must not persist',
  };
  expect(decodeProgress(JSON.stringify(data))).toEqual({
    ...freshProgress(),
    companion: 'iron-man',
    completedFocusSessions: 3,
    decor: 'lantern',
    lighting: 'day',
  });
});
it('defaults to Ember for older saves and unrecognized companions', () => {
  const legacy = { ...freshProgress(), companion: undefined };
  expect(decodeProgress(JSON.stringify(legacy)).companion).toBe('ember');
  expect(
    decodeProgress(JSON.stringify({ ...legacy, companion: 'unknown' }))
      .companion,
  ).toBe('ember');
});
it('saves Blue Jelly as a desktop companion without resetting progress', () => {
  const progress = {
    ...freshProgress(),
    companion: 'blue-jelly',
    completedFocusSessions: 3,
    decor: 'lantern',
  };
  expect(decodeProgress(JSON.stringify(progress))).toEqual(progress);
});
it('loads old saves without tasks and preserves saved tasks and earned sessions', () => {
  expect(
    decodeProgress(
      '{"version":2,"outfit":"none","ghost":false,"completedFocusSessions":1,"decor":"plant","lighting":"day"}',
    ).tasks,
  ).toEqual([]);
  const first = {
    id: '1'.repeat(24),
    title: 'Review',
    done: false,
    sessions: 2,
    remindAt: 10,
  };
  const second = {
    id: '2'.repeat(24),
    title: 'Write',
    done: true,
    sessions: 0,
    remindAt: null,
  };
  const progress = {
    ...freshProgress(),
    tasks: creditTask([first, second], first.id, 1),
  };
  expect(decodeProgress(JSON.stringify(progress)).tasks).toEqual([
    { ...first, sessions: 3 },
    second,
  ]);
  expect(dueReminders(progress.tasks, 9)).toEqual([]);
  expect(dueReminders(progress.tasks, 10)).toEqual([{ ...first, sessions: 3 }]);
  expect(() =>
    decodeProgress(JSON.stringify({ ...progress, tasks: [first, first] })),
  ).toThrow();
});
it('rejects corrupt/future data and clears locked equipment without losing progress', () => {
  expect(() => decodeProgress('{')).toThrow();
  expect(() =>
    decodeProgress(JSON.stringify({ ...freshProgress(), version: 4 })),
  ).toThrow();
  expect(() =>
    decodeProgress(
      JSON.stringify({ ...freshProgress(), completedFocusSessions: -1 }),
    ),
  ).toThrow();
  expect(
    decodeProgress(JSON.stringify({ ...freshProgress(), decor: 'lantern' }))
      .decor,
  ).toBe('none');
});

it('restores an active task and records its completion on the deadline’s local day', () => {
  const task = {
    id: 'a'.repeat(24),
    title: 'Review',
    done: false,
    sessions: 0,
    remindAt: null,
  };
  const deadline = new Date(2026, 11, 6, 23, 59).getTime();
  const recoveredAt = deadline + 120_000;
  const saved = decodeProgress(
    JSON.stringify({
      ...freshProgress(),
      roaming: false,
      tasks: [task],
      focusPreset: { focusMinutes: 15, breakMinutes: 3 },
      activeFocus: {
        timer: {
          phase: 'Focus',
          preset: { focusMinutes: 15, breakMinutes: 3 },
          timing: { status: 'running', deadline },
        },
        taskId: task.id,
      },
    }),
  );
  const engine = new SpiritEngine(recoveredAt, saved.activeFocus?.timer);
  const snapshot = engine.read(recoveredAt);
  expect(saved.roaming).toBe(false);
  expect(saved.activeFocus?.taskId).toBe(task.id);
  expect(snapshot).toMatchObject({
    completedFocusSessions: 1,
    lastFocusCompletedAt: deadline,
    timer: { phase: 'Break', remainingMs: 60_000 },
  });
  const day = recordFocusDay(
    null,
    snapshot.lastFocusCompletedAt!,
    saved.tasks,
    task.id,
  );
  expect(day).toEqual({ day: 20261206, total: 1, byTask: { [task.id]: 1 } });
  expect(localDay(recoveredAt)).toBe(20261207);
  const reopened = new SpiritEngine(recoveredAt, engine.checkpoint());
  expect(reopened.read(recoveredAt + 60_000).completedFocusSessions).toBe(0);
});

it('keeps removed tasks in the daily total and starts a new count the next day', () => {
  const afternoon = new Date(2026, 11, 6, 14).getTime();
  const nextDay = new Date(2026, 11, 7, 1).getTime();
  const previous = {
    day: localDay(afternoon),
    total: 3,
    byTask: { ['a'.repeat(24)]: 2 },
  };
  const sameDay = recordFocusDay(previous, afternoon, [], null);
  expect(sameDay).toEqual({ day: previous.day, total: 4, byTask: {} });
  expect(recordFocusDay(sameDay, nextDay, [], null)).toEqual({
    day: localDay(nextDay),
    total: 1,
    byTask: {},
  });
});
it('never overwrites a save that could not be decoded', async () => {
  let raw = '{"version":99}';
  const store = await openProgressStore({
    read: async () => raw,
    write: async (value) => {
      raw = value;
    },
  });
  expect(store.readOnly).toBe(true);
  await expect(store.save(freshProgress())).rejects.toThrow();
  expect(raw).toBe('{"version":99}');
});
it('serializes updates and retries after an earlier write fails', async () => {
  let attempts = 0;
  let raw: string | null = null;
  const backend = {
    read: async () => raw,
    write: async (value: string) => {
      if (++attempts === 1) throw new Error('Disk unavailable');
      raw = value;
    },
  };
  const store = await openProgressStore(backend);
  const first = store.save(freshProgress());
  const latest = {
    ...freshProgress(),
    completedFocusSessions: 3,
    decor: 'lantern' as const,
  };
  const second = store.save(latest);
  await expect(first).rejects.toThrow();
  await second;
  expect((await openProgressStore(backend)).data).toEqual(latest);
});

it('migrates version 1 without losing earned progress or equipped decor', () => {
  expect(
    decodeProgress(
      JSON.stringify({
        version: 1,
        completedFocusSessions: 5,
        decor: 'lantern',
        lighting: 'day',
      }),
    ),
  ).toEqual({
    ...freshProgress(),
    completedFocusSessions: 5,
    decor: 'lantern',
    lighting: 'day',
  });
});
it('clears locked outfits and retains unlocked wardrobe choices', () => {
  expect(
    decodeProgress(JSON.stringify({ ...freshProgress(), outfit: 'beanie' }))
      .outfit,
  ).toBe('none');
  expect(
    decodeProgress(
      JSON.stringify({
        ...freshProgress(),
        completedFocusSessions: 5,
        outfit: 'scarf',
        ghost: true,
      }),
    ),
  ).toMatchObject({ outfit: 'scarf', ghost: true });
});
it('round-trips pocket size, keep-awake focus, and modular tool toggles with safe defaults', () => {
  const customized = {
    ...freshProgress(),
    pocketSize: 'spacious' as const,
    keepAwakeFocus: true,
    setupDone: true,
    tools: {
      clipboard: true,
      files: false,
      notes: true,
      agents: true,
      system: false,
    },
  };
  expect(decodeProgress(JSON.stringify(customized))).toEqual(customized);
  expect(
    decodeProgress(
      JSON.stringify({
        ...freshProgress(),
        pocketSize: 'invalid',
        tools: 'corrupt',
      }),
    ),
  ).toMatchObject({
    pocketSize: 'compact',
    tools: freshProgress().tools,
  });
});
