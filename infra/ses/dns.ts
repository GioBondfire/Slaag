import type { SendingDomain } from "./config.js";

export interface DnsRecord {
  type: "CNAME" | "MX" | "TXT";
  name: string;
  content: string;
  priority?: number;
}
export interface ExistingRecord extends Omit<DnsRecord, "type"> {
  id: string;
  type: string;
  proxied?: boolean;
}

export const mailFromOf = (domain: string): string => `bounce.${domain}`;

/** `outputs`: those of the domain's stack. */
export function recordsFor(d: SendingDomain, region: string, outputs: Record<string, string>): DnsRecord[] {
  const output = (key: string): string => {
    const value = outputs[key];
    if (!value) throw new Error(`the stack of ${d.domain} has no ${key}`);
    return value;
  };
  return [
    ...[1, 2, 3].map((n): DnsRecord => ({ type: "CNAME", name: output(`DkimName${n}`), content: output(`DkimValue${n}`) })),
    { type: "MX", name: mailFromOf(d.domain), content: `feedback-smtp.${region}.amazonses.com`, priority: 10 },
    { type: "TXT", name: mailFromOf(d.domain), content: "v=spf1 include:amazonses.com ~all" },
    { type: "TXT", name: `_dmarc.${d.domain}`, content: `v=DMARC1; p=${d.dmarc};${d.dmarcReportsTo ? ` rua=mailto:${d.dmarcReportsTo};` : ""}` },
  ];
}

export const asZoneLine = (r: DnsRecord): string =>
  r.type === "TXT" ? `${r.name}. 300 IN TXT "${r.content}"` : `${r.name}. 300 IN ${r.type} ${r.priority === undefined ? "" : `${r.priority} `}${r.content}.`;

export type DnsChange = { kind: "create"; record: DnsRecord } | { kind: "update"; id: string; was: string; record: DnsRecord };

const plain = (content: string): string => content.replace(/^"|"$/g, "").replace(/\.$/, "");

/** What to change so that `wanted` holds. Only our own DMARC and proxy setting are ever changed; anything else in the way is reported. */
export function planDns(wanted: readonly DnsRecord[], existing: readonly ExistingRecord[]): { changes: DnsChange[]; conflicts: string[] } {
  const changes: DnsChange[] = [];
  const conflicts: string[] = [];
  for (const record of wanted) {
    const here = existing.filter((e) => e.name.toLowerCase() === record.name.toLowerCase());
    const same = here.find((e) => e.type === record.type && plain(e.content) === record.content && (record.priority === undefined || e.priority === record.priority));
    if (same) {
      if (same.proxied) changes.push({ kind: "update", id: same.id, was: "proxied by Cloudflare", record });
      continue;
    }
    const dmarc = here.filter((e) => e.type === "TXT" && plain(e.content).startsWith("v=DMARC1"));
    if (record.content.startsWith("v=DMARC1") && dmarc.length === 1 && dmarc[0]) {
      changes.push({ kind: "update", id: dmarc[0].id, was: plain(dmarc[0].content), record });
      continue;
    }
    // A name holds one CNAME and nothing else, one SPF rule, one DMARC rule; and SES wants its MX alone.
    const rule = record.content.split(/[ ;]/)[0] as string;
    const inTheWay = here.filter((e) => record.type === "CNAME" || e.type === "CNAME" || (e.type === record.type && (record.type === "MX" || plain(e.content).startsWith(rule))));
    if (inTheWay.length > 0) conflicts.push(...inTheWay.map((e) => `${e.name} already has ${e.type} ${e.content}; wanted ${record.type} ${record.content}`));
    else changes.push({ kind: "create", record });
  }
  return { changes, conflicts };
}

/** Cloudflare's API, as far as it is used here. */
export class Cloudflare {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Changes nothing in the zone if anything is in the way. */
  async apply(zone: string, wanted: readonly DnsRecord[]): Promise<DnsChange[]> {
    const zones = await this.call<{ id: string }[]>("GET", `/zones?name=${zone}`);
    const id = zones[0]?.id;
    if (!id) throw new Error(`Cloudflare: this token can't see the zone ${zone}`);
    const names = [...new Set(wanted.map((r) => r.name))];
    const existing = (await Promise.all(names.map((name) => this.call<ExistingRecord[]>("GET", `/zones/${id}/dns_records?name=${name}`)))).flat();
    const { changes, conflicts } = planDns(wanted, existing);
    if (conflicts.length > 0) throw new Error(`Nothing was changed in ${zone}. Remove these records first, if nothing uses them:\n${conflicts.map((c) => `  - ${c}`).join("\n")}`);
    for (const change of changes) {
      const { record } = change;
      const body = { ...record, content: record.type === "TXT" ? `"${record.content}"` : record.content, ttl: 1, ...(record.type === "CNAME" ? { proxied: false } : {}) };
      if (change.kind === "create") await this.call("POST", `/zones/${id}/dns_records`, body);
      else await this.call("PATCH", `/zones/${id}/dns_records/${change.id}`, body);
    }
    return changes;
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.fetcher(`https://api.cloudflare.com/client/v4${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const answer = (await response.json().catch(() => null)) as { success: boolean; result: T; errors?: { message: string }[] } | null;
    if (!answer?.success) throw new Error(`Cloudflare refused ${method} ${path}: ${answer?.errors?.map((e) => e.message).join("; ") || response.status}`);
    return answer.result;
  }
}
