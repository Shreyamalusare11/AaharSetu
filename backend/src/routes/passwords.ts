import { createHash } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { smtp } from "../config/smtp.js";
import { cookieName, cookieOptions, requireAuth } from "../middleware/auth.js";
import { passwordSchema, replacePassword, sendRecovery } from "../services/passwords.js";

export const passwordRouter = Router();
const windowMs = 15 * 60_000;
const limit = (count: number) =>
  rateLimit({ windowMs, limit: count, standardHeaders: "draft-8", legacyHeaders: false });
const byAddress = rateLimit({
  windowMs,
  limit: 3,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: (req) => createHash("sha256").update(req.body.email).digest("hex"),
});
const address = z.strictObject({ email: z.string().trim().toLowerCase().email().max(320) });
const reset = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), newPassword: passwordSchema });
const change = z.strictObject({
  currentPassword: z
    .string()
    .min(1)
    .max(72)
    .refine((v) => Buffer.byteLength(v) <= 72),
  newPassword: passwordSchema,
});

passwordRouter.post(
  "/forgot-password",
  limit(12),
  (req, res, next) => {
    const parsed = address.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Enter a valid email address." });
    req.body = parsed.data;
    next();
  },
  byAddress,
  (req, res) => {
    if (!smtp)
      return void res
        .status(503)
        .json({ error: "Password recovery is not configured. Contact an administrator." });
    res
      .status(202)
      .json({ message: "If this address belongs to an active account, a reset link will be emailed." });
    // The HTTP response never waits for the account lookup or SMTP.
    void sendRecovery(req.body.email).catch(() => console.error("Password recovery delivery failed."));
  },
);

passwordRouter.post("/reset-password", limit(15), async (req, res) => {
  const parsed = reset.safeParse(req.body);
  if (!parsed.success)
    return void res.status(400).json({ error: "Check your reset link and password requirements." });
  const result = await replacePassword({ token: parsed.data.token }, parsed.data.newPassword);
  if (!result)
    return void res.status(400).json({ error: "This reset link is invalid or expired. Request a new link." });
  if (result === "unchanged") return void res.status(400).json({ error: "Choose a different password." });
  res.json({ success: true });
});

passwordRouter.post(
  "/change-password",
  requireAuth,
  limit(12),
  rateLimit({ windowMs, limit: 5, keyGenerator: (_req, res) => res.locals.auth.userId }),
  async (req, res) => {
    const parsed = change.safeParse(req.body);
    if (!parsed.success)
      return void res
        .status(400)
        .json({ error: "Check your current password and the new password requirements." });
    const { userId, sessionId } = res.locals.auth;
    const result = await replacePassword(
      { userId, sessionId, currentPassword: parsed.data.currentPassword },
      parsed.data.newPassword,
    );
    if (!result)
      return void res.status(400).json({ error: "Current password is incorrect or the session has ended." });
    if (result === "unchanged") return void res.status(400).json({ error: "Choose a different password." });
    if (!req.header("authorization")) res.clearCookie(cookieName, cookieOptions);
    res.json({ success: true });
  },
);
