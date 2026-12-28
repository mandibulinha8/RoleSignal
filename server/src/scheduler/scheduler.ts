import * as repos from "../db/repos.js";
import type { DB } from "../db/index.js";
import type { Run, RunTrigger } from "../types.js";

export interface SchedulerHandle {
  stop(): void;
  isBusy(): boolean;
}

/**
 * Tarea programada configurable: cada minuto comprueba si corresponde ejecutar
 * (intervalo en horas desde la última ejecución finalizada).
 */
export function startScheduler(
  db: DB,
  runOnce: (trigger: RunTrigger) => Promise<Run>,
  onLog?: (message: string) => void,
): SchedulerHandle {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    let settings;
    try {
      settings = repos.loadSettings(db);
    } catch {
      return;
    }
    if (!settings.schedulerEnabled) return;
    const last = repos.lastFinishedRun(db);
    const intervalMs = Math.max(1, settings.runIntervalHours) * 3600_000;
    if (last?.finishedAt && Date.now() - new Date(last.finishedAt).getTime() < intervalMs) return;
    busy = true;
    onLog?.(`Scheduler: ejecutando recopilación programada…`);
    runOnce("scheduler")
      .then((run) => onLog?.(`Scheduler: ejecución #${run.id} finalizada (${run.status}).`))
      .catch((error) => onLog?.(`Scheduler: error ${(error as Error).message}`))
      .finally(() => {
        busy = false;
      });
  }, 60_000);
  timer.unref?.();
  return {
    stop: () => clearInterval(timer),
    isBusy: () => busy,
  };
}