import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { z } from "zod";
import { smtp } from "../config/smtp.js";
import { prisma } from "../lib/prisma.js";

export const passwordSchema = z
  .string()
  .min(12)
  .max(72)
  .refine((value) => value.trim().length > 0 && Buffer.byteLength(value, "utf8") <= 72);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const mail =
  smtp &&
  nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.mode === "tls",
    requireTLS: smtp.mode === "starttls",
    ignoreTLS: smtp.mode === "local",
    auth: smtp.mode === "local" ? undefined : { user: smtp.user, pass: smtp.password },
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });

export async function sendRecovery(email: string) {
  if (!smtp || !mail) return;
  const token = randomBytes(32).toString("base64url");
  const resetHash = digest(token);
  const result = await prisma.credential.updateMany({
    where: { user: { email, status: "ACTIVE" } },
    data: { resetHash, resetExpiresAt: new Date(Date.now() + 15 * 60_000) },
  });
  if (!result.count) return;
  try {
    await mail.sendMail({
      from: smtp.from,
      to: email,
      subject: "Reset your AaharSetu password",
      text: [
        "Use this link within 15 minutes to reset your AaharSetu password.",
        smtp.origin + "/reset-password#token=" + token,
        "This link works once. If you did not request a reset, ignore this email.",
      ].join("\n\n"),
    });
  } catch {
    await prisma.credential.updateMany({
      where: { resetHash },
      data: { resetHash: null, resetExpiresAt: null },
    });
    throw new Error("Recovery delivery unavailable.");
  }
}

type Proof = { token: string } | { userId: string; sessionId: string; currentPassword: string };

export async function replacePassword(proof: Proof, newPassword: string) {
  const resetHash = "token" in proof ? digest(proof.token) : undefined;
  const credential = await prisma.credential.findFirst({
    where: {
      user: { status: "ACTIVE" },
      ...("token" in proof ? { resetHash, resetExpiresAt: { gt: new Date() } } : { userId: proof.userId }),
    },
    select: { userId: true, passwordHash: true },
  });
  if (!credential) return false;
  if ("currentPassword" in proof && !(await bcrypt.compare(proof.currentPassword, credential.passwordHash)))
    return false;
  if (await bcrypt.compare(newPassword, credential.passwordHash)) return "unchanged";
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const { userId } = credential;
  return prisma.$transaction(async (tx) => {
    // Serialize with session issuance. Revalidate proof after waiting for any concurrent writer.
    await tx.$queryRaw`SELECT id FROM "Credential" WHERE "userId"=${userId}::uuid FOR UPDATE`;
    const now = new Date();
    if (
      "sessionId" in proof &&
      !(await tx.authSession.findFirst({
        where: { id: proof.sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
        select: { id: true },
      }))
    )
      return false;
    const changed = await tx.credential.updateMany({
      where: {
        userId,
        passwordHash: credential.passwordHash,
        user: { status: "ACTIVE" },
        ...("token" in proof ? { resetHash, resetExpiresAt: { gt: now } } : {}),
      },
      data: { passwordHash, changedAt: now, resetHash: null, resetExpiresAt: null },
    });
    if (!changed.count) return false;
    await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    return true;
  });
}
