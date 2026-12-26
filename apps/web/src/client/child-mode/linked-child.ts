import type {
  DeviceSignInRequest,
  DeviceSignInResponse,
  LocalDataAction,
  RedeemLinkCodeRequest,
  RedeemLinkCodeResponse,
  RenewHandOverResponse,
  SignInChallengeResponse,
} from "@slaag/contracts/identity";
import type { z } from "zod";
import { newKeyPair, publicKeyText, signChallenge } from "./device-signing.js";
import type { LinkStore } from "./link-store.js";

/** The server calls (identity.functions.ts), handed in so this logic can be tested without them. */
export interface ChildApi {
  redeem(input: z.infer<typeof RedeemLinkCodeRequest>): Promise<z.infer<typeof RedeemLinkCodeResponse>>;
  challenge(input: { linkId: string }): Promise<z.infer<typeof SignInChallengeResponse>>;
  signIn(input: z.infer<typeof DeviceSignInRequest>): Promise<z.infer<typeof DeviceSignInResponse>>;
  renewHandOver(input: { childId: string }): Promise<z.infer<typeof RenewHandOverResponse>>;
}

/** One child's cached prep on this device. The learner app implements it when it has prep to cache. */
export interface ChildLocalData {
  /** Sends the answers the server still accepts. Throws when it can't reach the server. */
  syncAnswers(childId: string): Promise<void>;
  clearQuestions(childId: string): Promise<void>;
  clearEverything(childId: string): Promise<void>;
}

/** `offline`: no answer came. That is never an outcome, so nothing local changes (I57). */
export type Outcome = "in" | "suspended" | "notLinked" | "codeNotValid" | "tryAgain" | "offline";

export class LinkedChild {
  constructor(
    private readonly api: ChildApi,
    private readonly store: LinkStore,
    private readonly data: ChildLocalData,
    private readonly brand: string,
  ) {}

  /** The child typed or scanned a code. */
  async link(code: string, label: string): Promise<{ outcome: Outcome; childId?: string }> {
    const earlier = await this.store.pending();
    // The same code again is a retry, which must use the same key to get its own link back.
    const keys = earlier?.code === code ? earlier.keys : await newKeyPair();
    await this.store.setPending({ code, keys });
    const answer = await online(this.api.redeem({ code, label, installationId: await this.store.installationId(), deviceKey: await publicKeyText(keys) }));
    if (!answer || answer.outcome === "unavailable") return { outcome: "offline" };
    if (answer.outcome === "tryAgain") return { outcome: "tryAgain" };
    if (answer.outcome === "codeNotValid") {
      await this.store.setPending(undefined);
      return { outcome: "codeNotValid" };
    }
    await this.store.save({ linkId: answer.linkId, childId: answer.childId, keys });
    await this.store.setPending(undefined);
    if (answer.outcome === "linked") return { outcome: "in", childId: answer.childId };
    return { outcome: await this.signIn(answer.childId), childId: answer.childId };
  }

  /** In the background, whenever this child's access token has run out. */
  async signIn(childId: string): Promise<Outcome> {
    const links = (await this.store.links()).filter((l) => l.childId === childId);
    let last: Outcome = "notLinked";
    // A child linked again on this browser has two links; one that ended doesn't end the other.
    for (const link of links.reverse()) {
      last = await this.signInWith(link.linkId, link.keys);
      if (last !== "notLinked") return last;
      await this.store.remove(link.linkId);
    }
    if (links.length > 0) await this.data.clearEverything(childId);
    return last;
  }

  private async signInWith(linkId: string, keys: CryptoKeyPair): Promise<Outcome> {
    const challenge = await online(this.api.challenge({ linkId }));
    if (!challenge || challenge.outcome === "unavailable") return "offline";
    if (challenge.outcome === "tryAgain") return "tryAgain";
    const signature = await signChallenge(keys, { version: challenge.payloadVersion, challenge: challenge.challenge, linkId, brand: this.brand });
    if (signature === null) return "tryAgain";
    const answer = await online(this.api.signIn({ linkId, challenge: challenge.challenge, payloadVersion: challenge.payloadVersion, signature }));
    if (!answer || answer.outcome === "unavailable") return "offline";
    return answer.outcome === "signedIn" ? "in" : answer.outcome;
  }

  /** Child mode on a parent's browser: a child was picked, or the access token has run out. */
  async renewHandOver(childId: string): Promise<Outcome> {
    const answer = await online(this.api.renewHandOver({ childId }));
    if (!answer) return "offline";
    if (answer.outcome === "renewed") return "in";
    await this.apply(childId, answer.localDataAction);
    return answer.outcome === "unavailable" ? "offline" : answer.outcome;
  }

  /** Does to this one child's data exactly what the server said (I57), never to a sibling's (I64). */
  async apply(childId: string, action: LocalDataAction): Promise<void> {
    if (action === "clearChildData") await this.data.clearEverything(childId);
    if (action === "clearQuestionsAfterSync") {
      // If the answers can't be sent now, everything stays for the next try.
      await this.data.syncAnswers(childId);
      await this.data.clearQuestions(childId);
    }
  }
}

/** Null when no answer came: a timeout or a lost connection. */
const online = <T>(call: Promise<T>): Promise<T | null> => call.catch(() => null);
