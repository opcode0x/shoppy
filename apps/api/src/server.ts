import { prepareDatabase } from "./db.js";
import { app } from "./app.js";
import { startPushWorker } from "./push.js";

if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be set to at least 32 characters");
}
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
await prepareDatabase();
startPushWorker();
app.listen(port, host, () => console.log(`Shoppy API listening on http://${host}:${port}`));
