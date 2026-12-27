import { execFile } from "node:child_process";

/** Runs the AWS CLI with the sign-in of whoever runs the script, and reads its JSON answer. */
export type Aws = (...args: string[]) => Promise<any>;

export const awsCli =
  (region: string): Aws =>
  (...args) =>
    new Promise((resolve, reject) => {
      execFile("aws", [...args, "--region", region, "--output", "json"], { env: { ...process.env, AWS_PAGER: "" }, maxBuffer: 10_000_000 }, (err, stdout, stderr) => {
        if (err) {
          const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
          return reject(new Error(missing ? "The AWS CLI isn't installed: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html" : `aws ${args.slice(0, 2).join(" ")}: ${stderr.trim() || err.message}`));
        }
        // `cloudformation deploy` prints progress, not JSON.
        try {
          resolve(JSON.parse(stdout));
        } catch {
          resolve(stdout.trim() || null);
        }
      });
    });
