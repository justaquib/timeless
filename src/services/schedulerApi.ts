import { invoke } from "@tauri-apps/api/core";
import type { ScheduleInput, ScheduledJob, SchedulerConfig } from "../domain/scheduler";

export function isSchedulerConfigured() {
  return invoke<boolean>("scheduler_configured");
}

export function getSchedulerConfig() {
  return invoke<SchedulerConfig>("scheduler_config");
}

export function configureScheduler(url: string, apiKey: string) {
  return invoke<boolean>("scheduler_configure", { url, apiKey });
}

export function scheduleMail(payload: ScheduleInput) {
  return invoke<ScheduledJob>("scheduler_schedule", { payload });
}

export function cancelSchedule(id: string) {
  return invoke<boolean>("scheduler_cancel", { id });
}

export function listScheduledJobs() {
  return invoke<ScheduledJob[]>("scheduler_statuses");
}

export function getScheduledJob(id: string) {
  return invoke<ScheduledJob>("scheduler_status", { id });
}