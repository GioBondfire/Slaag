const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Africa/Johannesburg has no daylight saving. */
const OFFSET = 2 * HOUR;

/** Sunday 18:00 to the next Sunday 18:00, South African time (N28). */
export interface DigestWeek {
  /** The ISO year and week of the Sunday it ends on, e.g. "2027-W05". */
  name: string;
  from: Date;
  to: Date;
  /** Monday 12:00: after that it isn't worth sending. */
  staleAt: Date;
}

const isoWeek = (local: Date): string => {
  const day = (local.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day + 3));
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / (7 * DAY));
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
};

/** The last week that has ended by `now`. */
export function lastDigestWeek(now: Date): DigestWeek {
  const local = new Date(now.getTime() + OFFSET);
  const sunday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - local.getUTCDay(), 18);
  const end = sunday <= local.getTime() ? sunday : sunday - 7 * DAY;
  return weekEnding(new Date(end - OFFSET));
}

export function weekEnding(to: Date): DigestWeek {
  return { name: isoWeek(new Date(to.getTime() + OFFSET)), from: new Date(to.getTime() - 7 * DAY), to, staleAt: new Date(to.getTime() + 18 * HOUR) };
}
