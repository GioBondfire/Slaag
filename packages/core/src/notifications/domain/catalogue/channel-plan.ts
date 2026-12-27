import { ALERT_TYPES, type AlertType, type Channel, type Lane } from "../contract/alert-types.js";
import { ALERT_CATALOGUE, type AlertDefinition } from "./alert-catalogue.js";

export const MUTABLE_ALERT_TYPES: readonly AlertType[] = ALERT_TYPES.filter((t) => ALERT_CATALOGUE[t].mutable);

export const laneOf = (definition: AlertDefinition, channel: Channel): Lane => (channel === "push" ? "push" : definition.emailLane);

/** Lower goes first within a lane (N30). */
export const rankOf = (definition: AlertDefinition): number => (definition.fiveMinutes ? 0 : 1);

export interface ChannelPlan {
  send: { channel: Channel; pushRegistrationId: string | null }[];
  leftOut: { channel: Channel; reason: "muted" | "noPhone" }[];
}

/**
 * One User's channels for one alert: what the type uses, less what they muted. Push goes to each
 * phone. A mute or a missing phone never turns into another channel (N7, N9).
 */
export function planChannels(definition: AlertDefinition, mutedChannels: ReadonlySet<Channel>, phones: readonly string[]): ChannelPlan {
  const plan: ChannelPlan = { send: [], leftOut: [] };
  for (const channel of definition.channels) {
    if (definition.mutable && mutedChannels.has(channel)) plan.leftOut.push({ channel, reason: "muted" });
    else if (channel === "email") plan.send.push({ channel, pushRegistrationId: null });
    else if (phones.length === 0) plan.leftOut.push({ channel, reason: "noPhone" });
    else for (const pushRegistrationId of phones) plan.send.push({ channel, pushRegistrationId });
  }
  return plan;
}
