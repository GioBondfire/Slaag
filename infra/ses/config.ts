import { readFileSync } from "node:fs";

export interface SendingDomain {
  /** What emails come from: a subdomain used for nothing else. */
  domain: string;
  /** The Cloudflare zone it is in. */
  zone: string;
  dmarc: "none" | "quarantine" | "reject";
  /** Mailbox for DMARC reports. */
  dmarcReportsTo: string | null;
}
export interface SesConfig {
  environment: "production" | "staging";
  /** Nothing runs against any other account. */
  accountId: string;
  region: string;
  site: string;
  alertEmail: string;
  /** Empty: the worker's key works from anywhere. */
  serverAddresses: string[];
  /** Empty: anyone. Staging must have a list. */
  onlyTo: string[];
  domains: SendingDomain[];
}

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+$/;

export function checkConfig(raw: unknown): SesConfig {
  const c = raw as SesConfig;
  const wrong: string[] = [];
  const need = (ok: boolean, what: string) => void (ok || wrong.push(what));
  const strings = (list: unknown): list is string[] => Array.isArray(list) && list.every((s) => typeof s === "string" && s !== "" && !/[\s,]/.test(s));

  need(["production", "staging"].includes(c.environment), "environment: production or staging");
  need(/^\d{12}$/.test(c.accountId) && !/^0+$/.test(c.accountId), "accountId: your 12-digit AWS account number, in quotes");
  need(/^eu-[a-z]+-\d$/.test(c.region), "region: an EU region");
  need(URL.canParse(c.site) && new URL(c.site).origin === c.site && c.site.startsWith("https://"), "site: https://… without a path or a final slash");
  need(EMAIL.test(c.alertEmail) && !c.alertEmail.endsWith("@example.com"), "alertEmail: a real address");
  need(strings(c.serverAddresses) && c.serverAddresses.every((a) => /^[0-9a-f.:]+\/\d+$/i.test(a)), "serverAddresses: ranges such as 203.0.113.10/32");
  need(!c.serverAddresses?.includes?.("203.0.113.10/32"), "serverAddresses: still the example's");
  need(strings(c.onlyTo), "onlyTo: a list of addresses");
  need(c.environment !== "staging" || c.onlyTo?.length > 0, "onlyTo: staging must say who it may email");
  need(Array.isArray(c.domains) && c.domains.length > 0, "domains: at least one");
  for (const d of Array.isArray(c.domains) ? c.domains : []) {
    need(HOST.test(d.domain) && HOST.test(d.zone) && d.domain.endsWith(`.${d.zone}`), `domains: ${d.domain} must be a subdomain of its zone`);
    need(["none", "quarantine", "reject"].includes(d.dmarc), `domains: ${d.domain}: dmarc must be none, quarantine or reject`);
    need(d.dmarcReportsTo === null || EMAIL.test(d.dmarcReportsTo), `domains: ${d.domain}: dmarcReportsTo must be an address or null`);
  }
  if (wrong.length > 0) throw new Error(`The config needs fixing:\n${wrong.map((w) => `  - ${w}`).join("\n")}`);
  return c;
}

export const readConfig = (path: string): SesConfig => checkConfig(JSON.parse(readFileSync(path, "utf8")));

/** Every name follows from the environment, so each command finds what an earlier one made. */
export const namesOf = ({ environment }: Pick<SesConfig, "environment">) => ({
  stack: `slaag-email-${environment}`,
  domainStack: (domain: string) => `slaag-email-${environment}-${domain.replaceAll(".", "-")}`,
});
