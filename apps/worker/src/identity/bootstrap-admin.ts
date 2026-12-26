import { SYSTEM } from "@slaag/core/shared";
import { composeIdentity, openDatabase } from "../composition.js";

/**
 * Operator's command for the very first system administrator (I43):
 *   pnpm --filter @slaag/worker bootstrap-admin <email> [--print-link]
 * Refuses once an administrator is active. `--print-link` shows the set-password link: needed while
 * nothing sends email yet. Whoever sees the link can become the administrator, so it is opt-in.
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
    else console.log("The set-password link waits in the email queue. Run again with --print-link to see a new one.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
