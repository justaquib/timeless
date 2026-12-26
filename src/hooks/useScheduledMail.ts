import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { ScheduleInput, ScheduledJob, SchedulerEvent } from "../domain/scheduler";
import {
  cancelSchedule,
  configureScheduler,
  isSchedulerConfigured,
  listScheduledJobs,
  scheduleMail,
} from "../services/schedulerApi";

const TERMINAL_STATUSES = new Set(["sent", "partial", "failed", "cancelled"]);

function sortJobs(jobs: ScheduledJob[]) {
  return [...jobs].sort(
    (a, b) => a.scheduledAt - b.scheduledAt || a.createdAt - b.createdAt,
  );
}

function mergeJob(current: ScheduledJob, incoming: ScheduledJob): ScheduledJob {
  if (TERMINAL_STATUSES.has(current.status) && incoming.status !== current.status) {
    return current;
  }
  return {
    ...incoming,
    deliveries: incoming.deliveries.length > 0 ? incoming.deliveries : current.deliveries,
  };
}

function upsertJob(current: ScheduledJob[], incoming: ScheduledJob): ScheduledJob[] {
  const existing = current.find((job) => job.id === incoming.id);
  const merged = existing ? mergeJob(existing, incoming) : incoming;
  return sortJobs(
    existing
      ? current.map((job) => (job.id === merged.id ? merged : job))
      : [...current, merged],
  );
}

export function useScheduledMail() {
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configVersion, setConfigVersion] = useState(0);

  const applyJobs = useCallback((incoming: ScheduledJob[]) => {
    setJobs((current) => incoming.reduce((merged, job) => upsertJob(merged, job), current));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const configured = await isSchedulerConfigured();
      setEnabled(configured);
      if (!configured) {
        setJobs([]);
        setError(null);
        return;
      }
      applyJobs(await listScheduledJobs());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [applyJobs]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;

    setLoading(true);
    isSchedulerConfigured()
      .then((configured) => {
        if (!active) return;
        setEnabled(configured);
        if (!configured) {
          setJobs([]);
          setError(null);
          setLoading(false);
          return;
        }
        void refresh();
        listen<SchedulerEvent>("scheduler-status", (event) => {
          const payload = event.payload;
          if (payload.type === "snapshot") {
            applyJobs(payload.jobs);
          } else {
            setJobs((current) => upsertJob(current, payload.job));
          }
        })
          .then((dispose) => {
            if (active) unlisten = dispose;
          })
          .catch(() => {
            if (active) setEnabled(false);
          });
      })
      .catch(() => {
        if (!active) return;
        setEnabled(false);
        setLoading(false);
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [applyJobs, refresh, configVersion]);

  const configure = useCallback(async (url: string, apiKey: string) => {
    await configureScheduler(url, apiKey);
    setJobs([]);
    setConfigVersion((version) => version + 1);
  }, []);

  const schedule = useCallback(async (input: ScheduleInput) => {
    const job = await scheduleMail(input);
    setJobs((current) => upsertJob(current, job));
    setError(null);
    return job;
  }, []);

  const cancel = useCallback(
    async (id: string) => {
      await cancelSchedule(id);
      setJobs((current) =>
        current.map((job) => (job.id === id ? { ...job, status: "cancelled" } : job)),
      );
      try {
        applyJobs(await listScheduledJobs());
      } catch {
        // Keep the local cancelled state if reconciliation is briefly unavailable.
      }
    },
    [applyJobs],
  );

  return {
    jobs,
    enabled,
    loading,
    error,
    configure,
    schedule,
    cancel,
    refresh,
  };
}