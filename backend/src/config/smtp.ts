import { z } from "zod";
import { env } from "./env.js";

function loadSMTP() {
  if (!process.env.SMTP_HOST) return null;
  const parsed = z
    .object({
      host: z
        .string()
        .trim()
        .min(1)
        .max(253)
        .regex(/^[a-zA-Z0-9.-]+$/),
      port: z.coerce.number().int().min(1).max(65535).default(587),
      user: z.string().optional(),
      password: z.string().optional(),
      from: z.email(),
      mode: z.enum(["starttls", "tls", "local"]).default("starttls"),
      origin: z.url(),
    })
    .safeParse({
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT,
      user: process.env.SMTP_USER,
      password: process.env.SMTP_PASSWORD,
      from: process.env.SMTP_FROM,
      mode: process.env.SMTP_MODE,
      origin: env.CLIENT_URL,
    });
  if (!parsed.success) throw new Error("Invalid SMTP configuration or CLIENT_URL.");
  const config = parsed.data;
  const origin = new URL(config.origin);
  const local = config.mode === "local";
  if (
    config.origin !== origin.origin ||
    (origin.protocol !== "https:" &&
      !(
        env.NODE_ENV !== "production" &&
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(origin.hostname)
      ))
  ) {
    throw new Error("Invalid recovery origin.");
  }
  if (
    local
      ? env.NODE_ENV === "production" || config.host !== "127.0.0.1" || config.user || config.password
      : !config.user || !config.password
  )
    throw new Error("Invalid SMTP transport settings.");
  return config;
}

export const smtp = loadSMTP();
