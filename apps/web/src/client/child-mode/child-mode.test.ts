import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encodePayload, newKeyPair, publicKeyText, signChallenge } from "./device-signing.js";
import type { LinkStore, StoredLink } from "./link-store.js";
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
  pending = new Map<string, CryptoKeyPair>();
  toClean = new Set<string>();
  installationId = async () => "installation";
  links = async () => [...this.all.values()];
  save = async (l: StoredLink) => {
    this.all.set(l.linkId, l);
    this.toClean.delete(l.childId);
  };
  removeRefused = async (l: StoredLink) => {
    this.all.delete(l.linkId);
    this.toClean.add(l.childId);
  };
  pendingKeys = async (code: string) => this.pending.get(code);
  setPendingKeys = async (code: string, keys: CryptoKeyPair | undefined) => void (keys ? this.pending.set(code, keys) : this.pending.delete(code));
  cleanups = async () => [...this.toClean];
  setCleanup = async (childId: string, needed: boolean) => void (needed ? this.toClean.add(childId) : this.toClean.delete(childId));
}

const A = "AAAA-2222";
const B = "BBBB-3333";
const notLinked = { outcome: "notLinked", localDataAction: "clearChildData" } as const;

function setup(over: Partial<ChildApi> = {}, store = new MemoryStore()) {
  const log: string[] = [];
  let canSync = true;
  let canDelete = true;
  const api: ChildApi = {
    redeem: async ({ code }) => ({ outcome: "linked", linkId: `link_${code[0]?.toLowerCase()}`, childId: `child_${code[0]?.toLowerCase()}`, accessTokenExpiresAt: "" }),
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
      clearEverything: async (id) => {
        log.push(`clearEverything ${id}`);
        if (!canDelete) throw new Error("disk");
      },
    },
    "slaag",
  );
  return { child, store, api, log, offline: () => (canSync = false), breakDisk: () => (canDelete = false) };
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
    expect(s.store.pending.size).toBe(0);
  });

  it("recovers its link however the code is typed again, also after a typing mistake (I58)", async () => {
    const keys: string[] = [];
    const s = setup({
      redeem: async ({ code, deviceKey }) => {
        if (code !== "K7QM2XRP") return { outcome: "codeNotValid", localDataAction: "preserve" };
        keys.push(deviceKey);
        if (keys.length === 1) throw new Error("connection lost");
        return { outcome: keys[0] === deviceKey ? "alreadyLinked" : "codeNotValid", linkId: "l", childId: "a" } as never;
      },
    });
    expect((await s.child.link("K7QM-2XRP", "x")).outcome).toBe("offline");
    expect((await s.child.link("K7QM-2XRQ", "x")).outcome).toBe("codeNotValid");
    expect((await s.child.link("nonsense", "x")).outcome).toBe("codeNotValid");
    expect(await s.child.link(" k7qm 2xrp", "x")).toEqual({ outcome: "in", childId: "a" });
    expect(new Set(keys).size).toBe(1);
  });

  it("a deletion that failed is tried again after a restart, for that child alone (I57, I64)", async () => {
    const signIn: ChildApi["signIn"] = async ({ linkId }) => (linkId === "link_a" ? notLinked : { outcome: "signedIn", childId: "", accessTokenExpiresAt: "" });
    const s = setup({ signIn });
    s.breakDisk();
    await s.child.link(A, "x");
    await s.child.link(B, "x");
    expect(await s.child.signIn("child_a")).toBe("notLinked");
    const later = setup({ signIn }, s.store);
    await later.child.retryCleanups();
    await later.child.retryCleanups();
    expect(later.log).toEqual(["clearEverything child_a"]);
    expect((await s.store.links()).map((l) => l.childId)).toEqual(["child_b"]);
  });

  it("a child who is let in again keeps their data, whatever was still to be deleted", async () => {
    const failed = async () => {
      const s = setup({ signIn: async () => notLinked, renewHandOver: async () => notLinked });
      s.breakDisk();
      await s.child.link(A, "x");
      await s.child.signIn("child_a");
      expect(await s.store.cleanups()).toEqual(["child_a"]);
      return s.store;
    };
    const linkedAgain = setup({}, await failed());
    await linkedAgain.child.link(A, "x");
    const handedOver = setup({}, await failed());
    await handedOver.child.renewHandOver("child_a");
    for (const s of [linkedAgain, handedOver]) {
      await s.child.retryCleanups();
      expect(s.log).toEqual([]);
    }
  });

  it("a refused link or hand-over leaves the data while another link of that child is there", async () => {
    const s = setup({ signIn: async ({ linkId }) => (linkId === "link_new" ? notLinked : { outcome: "signedIn", childId: "", accessTokenExpiresAt: "" }), renewHandOver: async () => notLinked });
    await s.child.link(A, "x");
    await s.store.save({ linkId: "link_new", childId: "child_a", keys: await newKeyPair() });
    expect(await s.child.renewHandOver("child_a")).toBe("notLinked");
    expect(await s.child.signIn("child_a")).toBe("in");
    await s.child.retryCleanups();
    expect(s.log).toEqual([]);
    expect([...s.store.all.keys()]).toEqual(["link_a"]);
  });

  it("unlinking one sibling clears only that child's data; the other tab's child goes on (I64)", async () => {
    const s = setup({ signIn: async ({ linkId }) => (linkId === "link_a" ? { outcome: "notLinked", localDataAction: "clearChildData" } : { outcome: "signedIn", childId: "", accessTokenExpiresAt: "" }) });
    await s.child.link(A, "x");
    await s.child.link(B, "x");
    expect(await s.child.signIn("child_a")).toBe("notLinked");
    expect(s.log).toEqual(["clearEverything child_a"]);
    expect(await s.child.signIn("child_b")).toBe("in");
    expect((await s.store.links()).map((l) => l.childId)).toEqual(["child_b"]);
  });

  it("no answer, 'unavailable' and 'try again' keep everything (I57)", async () => {
    for (const answer of [() => Promise.reject(new Error("timeout")), async () => ({ outcome: "unavailable", localDataAction: "preserve" }) as const, async () => ({ outcome: "tryAgain", localDataAction: "preserve" }) as const]) {
      const s = setup({ signIn: answer });
      await s.child.link(A, "x");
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
