import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { config } from "./config";
import { constantTimeEqual, encryptSecret } from "./crypto";
import { toResponse, type Store } from "./db";
import { validateCreateSchedule } from "./validate";
import { attachWebSocket } from "./ws";
import type { Job } from "./types";

export function createApp(store: Store, apiKey: string) {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  const server = createServer(app);
  const hub = attachWebSocket(server, apiKey);
  const broadcastJob = (job: Job) => hub.broadcast({ type: "job", job: toResponse(job) });

  const router = express.Router();

  const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
  const rateLimit: RequestHandler = (req, res, next) => {
    const now = Date.now();
    const key = req.ip ?? "unknown";
    const entry = rateLimitMap.get(key);
    if (!entry || entry.resetAt < now) {
      rateLimitMap.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > 60) {
      res.status(429).json({ error: "Too many requests." });
      return;
    }
    next();
  };

  const auth: RequestHandler = (req, res, next) => {
    const key = req.get("x-api-key") ?? "";
    if (!constantTimeEqual(key, apiKey)) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }
    next();
  };

  router.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  router.use(auth);

  router.post("/schedules", rateLimit, (req, res) => {
    const result = validateCreateSchedule(req.body, config.maxRecipients, config.maxAttachmentBytes);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const idempotencyKey = req.get("idempotency-key")?.trim() || randomUUID();
    const existing = store.getJobByIdempotencyKey(idempotencyKey);
    if (existing) {
      res.status(200).json(toResponse(existing));
      return;
    }
    const ciphertext = encryptSecret(config.encryptionKey, JSON.stringify(result.value.smtp));
    const now = Date.now();
    const scheduledAtMs = Date.parse(result.value.scheduledAt);
    const id = store.createJob(result.value, ciphertext, idempotencyKey, now, scheduledAtMs);
    const job = store.getJob(id);
    if (!job) {
      res.status(500).json({ error: "Could not create job." });
      return;
    }
    broadcastJob(job);
    res.status(201).json(toResponse(job));
  });

  router.get("/schedules/:id", (req, res) => {
    const job = store.getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }
    res.json(toResponse(job));
  });

  router.get("/schedules", (_req, res) => {
    res.json(store.listJobs(50).map(toResponse));
  });

  router.delete("/schedules/:id", rateLimit, (req, res) => {
    const outcome = store.cancelJob(req.params.id, Date.now());
    if (outcome === "cancelled") {
      const job = store.getJob(req.params.id);
      if (job) broadcastJob(job);
      res.status(204).end();
      return;
    }
    res.status(409).json({
      error: outcome === "sending" ? "Job is currently sending." : "Job is already finished.",
    });
  });

  app.use("/api/v1", router);
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if ((error as { type?: string } | undefined)?.type === "entity.too.large") {
      res.status(413).json({ error: "Request body too large." });
      return;
    }
    res.status(500).json({ error: "Internal server error." });
  });

  return {
    server,
    broadcastJob,
    close: () => {
      hub.close();
      server.close();
    },
  };
}
