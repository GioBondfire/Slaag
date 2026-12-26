import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encodePayload, newKeyPair, publicKeyText, signChallenge } from "./device-signing.js";
import type { LinkStore, PendingRedemption, StoredLink } from "./link-store.js";
import { type ChildApi, LinkedChild } from "./linked-child.js";

const samples = (JSON.parse(readFileSync(new URL("../../../../../packages/contracts/test-fixtures/identity/signed-payload-v1.json", import.meta.url), "utf8")) as {
  samples: { name: string; input: { version: number; challenge: string; linkId: string; brand: string }; payload: string | null; publicKey: string; signature: string; valid: boolean }[];
}).samples;

describe("the browser's signing (I65)", () => {
  it.each(samples)("shared sample: $name", async ({ name, input, payload, publicKey, signature, valid }) => {
    const encoded = encodePayload(input);
    expect(encoded && Buffer.from(encoded).toString("base64url")).toBe(payload);
    if (!encoded || name.includes("DER")) return; // WebCrypto knows only the raw form; the server accepts both
    const key = await crypto.subtle.importKey("spki", Buffer.from(publicKey, "base64url"), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(signature, "base64url"), encoded)).toBe(valid);
  });

  it("the private key can't be read out", async () => {
    const keys = await newKeyPair();
    expect(keys.privateKey.extractable).toBe(false);
    expect((await publicKeyText(keys)).length).toBe(122);
    expect(await signChallenge(keys, { version: 2, challenge: "c", linkId: "l", brand: "b" })).toBeNull();
  });
});

class MemoryStore implements LinkStore {
  all = new Map<string, StoredLink>();
  waiting: PendingRedemption | undefined;
  installationId = async () => "installation";
  links = async () => [...this.all.values()];
  save = async (l: StoredLink) => void this.all.set(l.linkId, l);
  remove = async (id: string) => void this.all.delete(id);
  pending = async () => this.waiting;
  setPending = async (p: PendingRedemption | undefined) => void (this.waiting = p);
}

function setup(over: Partial<ChildApi> = {}) {
  const store = new MemoryStore();
  const log: string[] = [];
  let canSync = true;
  const api: ChildApi = {
    redeem: async ({ code }) => ({ outcome: "linked", linkId: `link_${code}`, childId: `child_${code}`, accessTokenExpiresAt: "" }),
    challenge: async () => ({ outcome: "issued", challenge: "c", payloadVersion: 1, expiresAt: "" }),
    signIn: async () => ({ outcome: "signedIn", childId: "", accessTokenExpiresAt: "" }),
    renewHandOver: async () => ({ outcome: "renewed", accessTokenExpiresAt: "", handOverExpiresAt: null }),
    ...over,
  };
  const child = new LinkedChild(
    api,
    store,
    {
      syncAnswers: async (id) => {
        if (!canSync) throw new Error("offline");
        log.push(`sync ${id}`);
      },
      clearQuestions: async (id) => void log.push(`clearQuestions ${id}`),
      clearEverything: async (id) => void log.push(`clearEverything ${id}`),
    },
    "slaag",
  );
  return { child, store, api, log, offline: () => (canSync = false) };
}

describe("a linked child in the browser", () => {
  it("retries a lost redemption with the same key, then signs in", async () => {
    const keys: string[] = [];
    const s = setup({
      redeem: async ({ deviceKey }) => {
        keys.push(deviceKey);
        if (keys.length === 1) throw new Error("connection lost");
        return { outcome: "alreadyLinked", linkId: "l", childId: "a" };
      },
    });
    expect(await s.child.link("K7QM-2XRP", "Skootrekenaar")).toEqual({ outcome: "offline" });
    expect(await s.child.link("K7QM-2XRP", "Skootrekenaar")).toEqual({ outcome: "in", childId: "a" });
    expect(keys[0]).toBe(keys[1]);
    expect(s.store.waiting).toBeUndefined();
  });

  it("unlinking one sibling clears only that child's data; the other tab's child goes on (I64)", async () => {
    const s = setup({ signIn: async ({ linkId }) => (linkId === "link_a" ? { outcome: "notLinked", localDataAction: "clearChildData" } : { outcome: "signedIn", childId: "", accessTokenExpiresAt: "" }) });
    await s.child.link("a", "x");
    await s.child.link("b", "x");
    expect(await s.child.signIn("child_a")).toBe("notLinked");
    expect(s.log).toEqual(["clearEverything child_a"]);
    expect(await s.child.signIn("child_b")).toBe("in");
    expect((await s.store.links()).map((l) => l.childId)).toEqual(["child_b"]);
  });

  it("no answer, 'unavailable' and 'try again' keep everything (I57)", async () => {
    for (const answer of [() => Promise.reject(new Error("timeout")), async () => ({ outcome: "unavailable", localDataAction: "preserve" }) as const, async () => ({ outcome: "tryAgain", localDataAction: "preserve" }) as const]) {
      const s = setup({ signIn: answer });
      await s.child.link("a", "x");
      expect(await s.child.signIn("child_a")).toMatch(/offline|tryAgain/);
      expect(s.log).toEqual([]);
      expect(s.store.all.size).toBe(1);
    }
  });

  it("suspended: answers go first, and the questions stay if they can't", async () => {
    const suspended: ChildApi["renewHandOver"] = async () => ({ outcome: "suspended", localDataAction: "clearQuestionsAfterSync", accessTokenExpiresAt: "", handOverExpiresAt: null });
    const s = setup({ renewHandOver: suspended });
    expect(await s.child.renewHandOver("a")).toBe("suspended");
    expect(s.log).toEqual(["sync a", "clearQuestions a"]);
    const t = setup({ renewHandOver: suspended });
    t.offline();
    await expect(t.child.renewHandOver("a")).rejects.toThrow("offline");
    expect(t.log).toEqual([]);
  });
});
