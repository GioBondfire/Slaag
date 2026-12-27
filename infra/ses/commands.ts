import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Aws } from "./aws.js";
import { namesOf, type SesConfig } from "./config.js";
import { asZoneLine, type Cloudflare, type DnsRecord, mailFromOf, recordsFor } from "./dns.js";

export interface Tools {
  aws: Aws;
  /** Null: DNS records are printed, to be added by hand. */
  cloudflare: Cloudflare | null;
  fetch: typeof fetch;
  say(line: string): void;
  /** Throws when the answer isn't yes. */
  confirm(question: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

const here = (file: string): string => fileURLToPath(new URL(file, import.meta.url));
const webhookOf = (config: SesConfig): string => `${config.site}/api/email-feedback`;

/** Refuses any account but the config's: a wrong AWS profile must not get this far. */
export async function checkAccount(config: SesConfig, { aws }: Tools): Promise<void> {
  const { Account } = await aws("sts", "get-caller-identity");
  if (Account !== config.accountId) throw new Error(`You are signed in to AWS account ${Account}, but the config is for ${config.accountId}. Check AWS_PROFILE.`);
}

// ---- up: everything that needs no running app ----

export async function up(config: SesConfig, tools: Tools): Promise<void> {
  const { aws, say, confirm } = tools;
  const names = namesOf(config);
  say(`This creates or updates, in AWS account ${config.accountId}, ${config.region}:`);
  say(`  ${names.stack}: configuration set, report topic, missed-reports queue, sending user, alarms to ${config.alertEmail}`);
  for (const { domain } of config.domains) say(`  ${names.domainStack(domain)}: sending from ${domain}`);
  say(`  DNS: ${tools.cloudflare ? "added in Cloudflare" : "printed for you to add (CLOUDFLARE_API_TOKEN isn't set)"}`);
  await confirm("Go ahead?");

  await deploy(tools, names.stack, "environment.yaml", { Environment: config.environment, AlertEmail: config.alertEmail });
  const environment = await outputsOf(aws, names.stack);
  // An empty list, not a missing one: SES then ignores the account's own suppression list, because
  // Slaag decides whom to block. Otherwise an address that staff unblocked would stay blocked.
  await aws("sesv2", "put-configuration-set-suppression-options", "--cli-input-json", JSON.stringify({ ConfigurationSetName: environment.ConfigurationSetName, SuppressedReasons: [] }));

  for (const { domain } of config.domains) {
    await deploy(tools, names.domainStack(domain), "sending-domain.yaml", {
      Domain: domain,
      MailFromDomain: mailFromOf(domain),
      ConfigurationSetName: environment.ConfigurationSetName as string,
      MailerName: environment.MailerName as string,
      ServerAddresses: config.serverAddresses.join(","),
      OnlyTo: config.onlyTo.join(","),
    });
  }
  await dns(config, tools);

  say("\nSettings for the app:");
  say(`  NOTIFICATIONS_FEEDBACK_TOPICS=${environment.EventsTopicArn}   (web and worker)`);
  say("  NOTIFICATIONS_EMAIL_MODE=send   (worker)");
  say(`  NOTIFICATIONS_SES_REGION=${config.region}   (worker)`);
  say(`  NOTIFICATIONS_SES_CONFIGURATION_SET=${environment.ConfigurationSetName}   (worker)`);
  say(`\nNext: click the confirmation link that Amazon sent to ${config.alertEmail}, then run "status" until the domains are verified.`);
}

async function deploy({ aws, say }: Tools, stack: string, template: string, parameters: Record<string, string>): Promise<void> {
  say(`\n${stack}…`);
  // A first attempt that failed leaves an empty stack behind, which can't be updated.
  if ((await stackOf(aws, stack))?.StackStatus === "ROLLBACK_COMPLETE") {
    await aws("cloudformation", "delete-stack", "--stack-name", stack);
    await aws("cloudformation", "wait", "stack-delete-complete", "--stack-name", stack);
  }
  try {
    await aws(
      ...["cloudformation", "deploy", "--stack-name", stack, "--template-file", here(template)],
      ...["--capabilities", "CAPABILITY_NAMED_IAM", "--no-fail-on-empty-changeset", "--tags", "project=slaag"],
      ...["--parameter-overrides", ...Object.entries(parameters).map(([key, value]) => `${key}=${value}`)],
    );
  } catch (err) {
    const events = await aws("cloudformation", "describe-stack-events", "--stack-name", stack, "--max-items", "50").catch(() => null);
    const reasons = ((events?.StackEvents ?? []) as { ResourceStatus?: string; LogicalResourceId: string; ResourceStatusReason?: string }[]).filter((e) => e.ResourceStatus?.endsWith("_FAILED"));
    throw new Error([(err as Error).message, ...reasons.map((e) => `  - ${e.LogicalResourceId}: ${e.ResourceStatusReason}`)].join("\n"));
  }
  await aws("cloudformation", "update-termination-protection", "--enable-termination-protection", "--stack-name", stack);
  say("  done");
}

async function stackOf(aws: Aws, stack: string): Promise<{ StackStatus: string; Outputs?: { OutputKey: string; OutputValue: string }[] } | null> {
  try {
    return (await aws("cloudformation", "describe-stacks", "--stack-name", stack)).Stacks[0];
  } catch (err) {
    if ((err as Error).message.includes("does not exist")) return null;
    throw err;
  }
}

async function outputsOf(aws: Aws, stack: string): Promise<Record<string, string>> {
  const found = await stackOf(aws, stack);
  if (!found) throw new Error(`${stack} doesn't exist yet: run "up" first`);
  return Object.fromEntries((found.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]));
}

/** Also on its own, for a new DMARC policy. */
export async function dns(config: SesConfig, { aws, cloudflare, say }: Tools): Promise<void> {
  const byZone = new Map<string, DnsRecord[]>();
  for (const d of config.domains) {
    const records = recordsFor(d, config.region, await outputsOf(aws, namesOf(config).domainStack(d.domain)));
    byZone.set(d.zone, [...(byZone.get(d.zone) ?? []), ...records]);
  }
  for (const [zone, records] of byZone) {
    if (!cloudflare) {
      say(`\nAdd these to ${zone} in Cloudflare, with the proxy off ("DNS only"):`);
      for (const record of records) say(`  ${asZoneLine(record)}`);
      continue;
    }
    say(`\nDNS of ${zone}:`);
    const changes = await cloudflare.apply(zone, records);
    for (const c of changes) say(`  ${c.kind === "create" ? "added" : "changed"} ${asZoneLine(c.record)}${c.kind === "update" ? `   (was: ${c.was})` : ""}`);
    if (changes.length === 0) say("  nothing to change");
  }
}

// ---- key: what the worker signs in with ----

export async function key(config: SesConfig, { aws, say, confirm }: Tools, file = here(`.env.ses-${config.environment}`)): Promise<void> {
  const { MailerName: user } = await outputsOf(aws, namesOf(config).stack);
  // Checked first: a key whose secret can't be saved is lost.
  if (existsSync(file)) throw new Error(`${file} exists already. Move or delete it first.`);
  const { AccessKeyMetadata: keys } = (await aws("iam", "list-access-keys", "--user-name", user as string)) as { AccessKeyMetadata: { AccessKeyId: string; CreateDate: string }[] };
  if (keys.length >= 2) throw new Error(`${user} has two keys, the most AWS allows. Delete the one not in use:\n${keys.map((k) => `  aws iam delete-access-key --user-name ${user} --access-key-id ${k.AccessKeyId}   (made ${k.CreateDate})`).join("\n")}`);
  await confirm(`Create ${keys.length === 0 ? "an" : "a second"} access key for ${user}?`);
  const { AccessKey } = await aws("iam", "create-access-key", "--user-name", user as string);
  writeFileSync(file, `AWS_ACCESS_KEY_ID=${AccessKey.AccessKeyId}\nAWS_SECRET_ACCESS_KEY=${AccessKey.SecretAccessKey}\n`, { mode: 0o600, flag: "wx" });
  say(`Saved in ${file}. Put both values in the worker's secrets, then delete the file.`);
  if (keys[0]) say(`Once the worker runs with the new key, delete the old one:\n  aws iam delete-access-key --user-name ${user} --access-key-id ${keys[0].AccessKeyId}`);
}

// ---- connect: once the web app is live ----

/**
 * SNS's default gives up after about a minute, less than some deployments take. This one keeps
 * trying for more than half an hour. SNS allows an hour in all, waits added up.
 */
export const DELIVERY_POLICY = {
  healthyRetryPolicy: { minDelayTarget: 10, maxDelayTarget: 300, numRetries: 14, numNoDelayRetries: 0, numMinDelayRetries: 3, numMaxDelayRetries: 7, backoffFunction: "linear" },
};

export async function connect(config: SesConfig, { aws, fetch, say, sleep }: Tools): Promise<void> {
  const { EventsTopicArn, MissedReportsArn } = await outputsOf(aws, namesOf(config).stack);
  const url = webhookOf(config);
  // The app refuses anything not signed by SNS with a 403; a firewall's own 403 is marked by Cloudflare.
  const answer = await fetch(url, { method: "POST", body: "{}", redirect: "manual" });
  if (answer.headers.has("cf-mitigated")) throw new Error(`Cloudflare blocks ${url}. Let this path past its bot protection first.`);
  if (answer.status !== 403) throw new Error(`${url} answered ${answer.status}; the web app would answer 403 to this. Is it deployed?`);

  const { SubscriptionArn } = await aws("sns", "subscribe", "--topic-arn", EventsTopicArn as string, "--protocol", "https", "--notification-endpoint", url, "--return-subscription-arn");
  const attributes = () => aws("sns", "get-subscription-attributes", "--subscription-arn", SubscriptionArn).then((a) => a.Attributes as Record<string, string>);
  say("Waiting for the app to confirm…");
  for (let tries = 0; (await attributes()).PendingConfirmation !== "false"; tries++) {
    if (tries === 12) throw new Error(`The app didn't confirm within a minute. Is NOTIFICATIONS_FEEDBACK_TOPICS set to ${EventsTopicArn} in the web app? Then run "connect" again.`);
    await sleep(5000);
  }
  for (const [name, value] of [
    ["RawMessageDelivery", "false"], // The signature is only in the full message.
    ["DeliveryPolicy", JSON.stringify(DELIVERY_POLICY)],
    ["RedrivePolicy", JSON.stringify({ deadLetterTargetArn: MissedReportsArn })],
  ] as const)
    await aws("sns", "set-subscription-attributes", "--subscription-arn", SubscriptionArn, "--attribute-name", name, "--attribute-value", value);
  say(`Reports now go to ${url}.`);
}

// ---- looking and testing ----

export async function status(config: SesConfig, tools: Tools): Promise<void> {
  const { aws, say } = tools;
  const environment = await outputsOf(aws, namesOf(config).stack);
  const account = await aws("sesv2", "get-account");
  say(`Production access: ${account.ProductionAccessEnabled ? "yes" : "NO, only verified addresses get email"}`);
  say(`Sending: ${account.SendingEnabled ? "on" : "PAUSED BY AMAZON"} (${account.EnforcementStatus}); ${account.SendQuota.SentLast24Hours} of ${account.SendQuota.Max24HourSend} used in 24 hours, ${account.SendQuota.MaxSendRate} a second`);
  for (const { domain } of config.domains) {
    const identity = await aws("sesv2", "get-email-identity", "--email-identity", domain);
    say(`${domain}: ${identity.VerifiedForSendingStatus ? "verified" : "NOT VERIFIED"}; DKIM ${identity.DkimAttributes?.Status}; MAIL FROM ${identity.MailFromAttributes?.MailFromDomainStatus}`);
  }
  const link = await connection(config, tools, environment);
  say(`Reports to the app: ${link === "none" ? 'NOT CONNECTED, run "connect"' : link === "pending" ? 'NOT CONFIRMED, run "connect" again' : "connected"}`);
  say(`Missed reports waiting: ${await missed(aws, environment)}`);
}

async function connection(config: SesConfig, { aws }: Tools, { EventsTopicArn }: Record<string, string>): Promise<"none" | "pending" | "connected"> {
  const { Subscriptions } = await aws("sns", "list-subscriptions-by-topic", "--topic-arn", EventsTopicArn as string);
  const ours = (Subscriptions as { Endpoint: string; SubscriptionArn: string }[]).find((s) => s.Endpoint === webhookOf(config));
  if (!ours) return "none";
  return ours.SubscriptionArn.startsWith("arn:") ? "connected" : "pending";
}

async function missed(aws: Aws, { MissedReportsUrl }: Record<string, string>): Promise<number> {
  const { Attributes } = await aws("sqs", "get-queue-attributes", "--queue-url", MissedReportsUrl as string, "--attribute-names", "ApproximateNumberOfMessages");
  return Number(Attributes.ApproximateNumberOfMessages);
}

/** Without our delivery ID, so the app takes the reports and stores nothing. */
export async function test(config: SesConfig, tools: Tools, to?: string): Promise<void> {
  const { aws, say, sleep } = tools;
  const environment = await outputsOf(aws, namesOf(config).stack);
  const before = await missed(aws, environment);
  const simulator = ["success", "bounce", "complaint"].map((what) => `${what}@simulator.amazonses.com`);
  const text = (Data: string) => ({ Data, Charset: "UTF-8" });
  for (const { domain } of config.domains) {
    for (const recipient of [...simulator, ...(to ? [to] : [])]) {
      const email = {
        FromEmailAddress: `Slaag <test@${domain}>`,
        Destination: { ToAddresses: [recipient] },
        ConfigurationSetName: environment.ConfigurationSetName,
        Content: { Simple: { Subject: text("Slaag: test email"), Body: { Text: text(`A test of ${domain}. Nothing to do.`) } } },
      };
      await aws("sesv2", "send-email", "--cli-input-json", JSON.stringify(email));
      say(`Sent from ${domain} to ${recipient}`);
    }
  }
  if ((await connection(config, tools, environment)) === "connected") {
    say("Waiting half a minute for the reports…");
    await sleep(30_000);
    const refused = (await missed(aws, environment)) - before;
    if (refused > 0) throw new Error(`${refused} report(s) didn't reach the app. Is NOTIFICATIONS_FEEDBACK_TOPICS right, and does Cloudflare let SNS through?`);
    say("The app refused no report.");
  } else say('The reports were NOT tested: the app isn\'t connected yet. Run "connect" first.');
  if (to) say(`In the email to ${to}, look at the original message: SPF, DKIM and DMARC must all say PASS.`);
}

/** Sends the missed reports to the app, and stops at the first it doesn't take. */
export async function replay(config: SesConfig, { aws, fetch, say }: Tools): Promise<void> {
  const { MissedReportsUrl: queue } = await outputsOf(aws, namesOf(config).stack);
  for (let taken = 0; ; ) {
    const batch = await aws("sqs", "receive-message", "--queue-url", queue as string, "--max-number-of-messages", "10", "--wait-time-seconds", "5");
    const messages = (batch?.Messages ?? []) as { Body: string; ReceiptHandle: string }[];
    if (messages.length === 0) return say(`${taken} report(s) taken; none left.`);
    for (const message of messages) {
      const answer = await fetch(webhookOf(config), { method: "POST", body: message.Body, redirect: "manual" });
      if (answer.status !== 200) throw new Error(`The app answered ${answer.status} after ${taken} report(s). The rest stay in the queue.`);
      await aws("sqs", "delete-message", "--queue-url", queue as string, "--receipt-handle", message.ReceiptHandle);
      taken++;
    }
  }
}

/** Amazon reviews this by hand and can ask questions first. */
export async function requestProduction(config: SesConfig, { aws, say, confirm }: Tools): Promise<void> {
  if ((await aws("sesv2", "get-account")).ProductionAccessEnabled) return say("This account has production access already.");
  await confirm(`Ask Amazon for production access in ${config.region}, naming ${config.site} and ${config.alertEmail}? The site should be live.`);
  await aws("sesv2", "put-account-details", "--production-access-enabled", "--mail-type", "TRANSACTIONAL", "--website-url", config.site, "--additional-contact-email-addresses", config.alertEmail, "--contact-language", "EN");
  say("Asked. Amazon answers through a support case; SES-DESIGN.md has a draft reply.");
}
