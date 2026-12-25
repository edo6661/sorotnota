import { createHmac } from "node:crypto";
import { isIP, isIPv4 } from "node:net";

// one IPv6 customer usually owns a whole /64, so limits apply to that network
export function normalizeIp(raw: string): string | null {
  const ip = raw.trim();
  if (isIPv4(ip)) return ip;
  if (isIP(ip) !== 6) return null;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped) return mapped;

  const [head = "", tail] = (ip.split("%")[0] ?? "").split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
}

export function hashIp(raw: string | null, secret: string): string {
  // clients without a readable address share one bucket instead of skipping the limit
  return createHmac("sha256", secret).update((raw && normalizeIp(raw)) || "unknown").digest("hex");
}
