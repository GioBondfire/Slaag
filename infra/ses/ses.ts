import { createInterface } from "node:readline/promises";
import { awsCli } from "./aws.js";
import * as commands from "./commands.js";
import { readConfig } from "./config.js";
import { Cloudflare } from "./dns.js";

const USAGE = `pnpm ses <command> <config.json> [--yes]

  up                   create or update everything in AWS, and the DNS records
  dns                  only the DNS records
  key                  create the worker's access key
  request-production   ask Amazon to lift the sandbox limits
  connect              send email reports to the web app (needs the app live)
  status               show what works and what doesn't
  test [address]       send test emails to Amazon's simulator, and to an address
  replay               resend reports the web app missed

Uses your AWS CLI sign-in. DNS goes to Cloudflare if CLOUDFLARE_API_TOKEN is set (Zone > DNS > Edit).`;

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== "--yes" && a !== "--");
  const yes = process.argv.includes("--yes");
  const [command, path, address] = args;
  const run = {
    up: commands.up,
    dns: commands.dns,
    key: (c, t) => commands.key(c, t),
    "request-production": commands.requestProduction,
    connect: commands.connect,
    status: commands.status,
    test: (c, t) => commands.test(c, t, address),
    replay: commands.replay,
  } satisfies Record<string, (config: ReturnType<typeof readConfig>, tools: commands.Tools) => Promise<void>>;
  if (!command || !path || !Object.hasOwn(run, command)) {
    console.log(USAGE);
    process.exitCode = 1;
    return;
  }
  const config = readConfig(path);
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const tools: commands.Tools = {
    aws: awsCli(config.region),
    cloudflare: token ? new Cloudflare(token) : null,
    fetch,
    say: (line) => console.log(line),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    confirm: async (question) => {
      if (yes) return;
      const terminal = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await terminal.question(`${question} [y/N] `).finally(() => terminal.close());
      if (!/^y(es)?$/i.test(answer.trim())) throw new Error("Stopped. Nothing was changed.");
    },
  };
  await commands.checkAccount(config, tools);
  await run[command as keyof typeof run](config, tools);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
