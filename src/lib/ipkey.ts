import { createHmac } from "node:crypto";

/**
 * IP addresses are never stored as-is: rate-limit keys hold a keyed hash that changes every day,
 * and usage rows are deleted after 48 hours (see the privacy notice). Used by the demo and the product.
 */
export const ipKey = (ip: string, day: string = new Date().toISOString().slice(0, 10)) =>
  createHmac("sha256", process.env.KL_IP_SALT || "kl-demo-ip-salt").update(`${day}:${ip}`).digest("base64url").slice(0, 22);
