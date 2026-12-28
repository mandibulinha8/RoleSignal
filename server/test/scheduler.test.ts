import { afterEach, describe, expect, it, vi } from "vitest";
import { openDatabase, run as dbRun, type DB } from "../src/db/index.js";
import { finishRun, saveSettings, startRun } from "../src/db/repos.js";
import { startScheduler } from "../src/scheduler/scheduler.js";
import type { Run } from "../src/types.js";

function seedOldFinishedRun(db: DB, hoursAgo: number): void {
  const id = startRun(db, "manual", null);
  finishRun(db, id, {
    status: "completed",
    discovered: 0,
    newJobs: 0,
    analyzed: 0,
    errors: [],
    summary: null,
    summaryMd: null,
  });
  dbRun(
    db,
    "UPDATE runs SET finished_at = ? WHERE id = ?",
    new Date(Date.now() - hoursAgo * 3600_000).toISOString(),
    id,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("scheduler", () => {
  it("dispara cuando el intervalo ya pasó y está habilitado", async () => {
    vi.useFakeTimers();
    const db = openDatabase(":memory:");
    saveSettings(db, { schedulerEnabled: true, runIntervalHours: 1 });
    seedOldFinishedRun(db, 2);
    let calls = 0;
    const handle = startScheduler(db, async () => {
      calls++;
      return {} as Run;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(1);
    handle.stop();
  });

  it("no dispara dentro del intervalo", async () => {
    vi.useFakeTimers();
    const db = openDatabase(":memory:");
    saveSettings(db, { schedulerEnabled: true, runIntervalHours: 24 });
    seedOldFinishedRun(db, 2);
    let calls = 0;
    const handle = startScheduler(db, async () => {
      calls++;
      return {} as Run;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(0);
    handle.stop();
  });

  it("no dispara deshabilitado", async () => {
    vi.useFakeTimers();
    const db = openDatabase(":memory:");
    saveSettings(db, { schedulerEnabled: false, runIntervalHours: 1 });
    seedOldFinishedRun(db, 50);
    let calls = 0;
    const handle = startScheduler(db, async () => {
      calls++;
      return {} as Run;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(0);
    handle.stop();
  });

  it("no solapa ejecuciones en curso", async () => {
    vi.useFakeTimers();
    const db = openDatabase(":memory:");
    saveSettings(db, { schedulerEnabled: true, runIntervalHours: 1 });
    seedOldFinishedRun(db, 2);
    let calls = 0;
    let release: (() => void) | null = null;
    const handle = startScheduler(db, async () => {
      calls++;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return {} as Run;
    });
    await vi.advanceTimersByTimeAsync(60_000); // inicia la primera
    await vi.advanceTimersByTimeAsync(60_000); // tick con run en curso
    expect(calls).toBe(1);
    release?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
    handle.stop();
  });
});