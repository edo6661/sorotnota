export const DAY_MS = 86_400_000;
export const TIME_ZONE = "Asia/Jakarta";

// Jakarta has no daylight saving time, so a fixed offset is exact
const OFFSET_MS = 7 * 3_600_000;

// the given hour on the Jakarta calendar day that contains `instant`
export function jakartaTime(instant: Date, hour: number): Date {
  const localMidnight = Math.floor((instant.getTime() + OFFSET_MS) / DAY_MS) * DAY_MS;
  return new Date(localMidnight - OFFSET_MS + hour * 3_600_000);
}

// "2026-12-26" on the Jakarta calendar
export function jakartaDate(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function nextJakartaMidnight(now: Date): Date {
  return new Date(jakartaTime(now, 0).getTime() + DAY_MS);
}
