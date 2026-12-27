import { randomBytes } from "node:crypto";

/** Prints Notifications' key as an environment line: pnpm -s --filter @slaag/worker notifications-secrets >> .env */
console.log(`NOTIFICATIONS_HASH_KEY=${randomBytes(32).toString("base64")}`);
