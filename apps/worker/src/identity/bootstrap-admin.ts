import { SYSTEM } from "@slaag/core/shared";
import { composeIdentity, openDatabase } from "../composition.js";

/**
 * Operator's command for the very first system administrator (I43):
 *   pnpm --filter @slaag/worker bootstrap-admin <email> [--print-link]
 * Refuses once an administrator is active. The running worker emails the set-password link.
 * `--print-link` also shows it, for a machine that sends no email (NOTIFICATIONS_EMAIL_MODE=log).
 * Whoever sees the link can become the administrator, so it is opt-in.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith("--"));
  if (!email) throw new Error("Usage: bootstrap-admin <email> [--print-link]");
  const { db, pool } = openDatabase(process.env);
  try {
    const identity = await composeIdentity(db, process.env);
    const { userId, setPasswordLink } = await identity.forWorker.bootstrapFirstAdministrator({ actor: SYSTEM("bootstrap-admin"), email, language: "af" });
    console.log(`Invited as system administrator (${userId}).`);
    if (setPasswordLink === null) console.log("This person already has a way to sign in to the back office.");
    else if (args.includes("--print-link")) console.log(`Set-password link, valid for 7 days:\n${setPasswordLink}`);
    else console.log("The worker emails the set-password link. Where no email is sent, run again with --print-link.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
