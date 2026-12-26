import { config } from "./config";
import { createApp } from "./app";
import { Store } from "./db";
import { startWorker } from "./worker";

const store = new Store(config.dbPath);
const app = createApp(store, config.apiKey);
const worker = startWorker(store, app.broadcastJob);

const shutdown = () => {
  worker.stop();
  app.close();
  store.close();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

app.server.listen(config.port, () => {
  console.log(`Scheduler listening on http://localhost:${config.port}`);
});
