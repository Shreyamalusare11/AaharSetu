import { passwordRouter } from "./passwords.js";
import { passwordSchema } from "../services/passwords.js";
import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { z } from "zod";
import { env } from "../config/env.js";
import { cookieName, cookieOptions, sessionCookie, requireAuth, type AuthContext } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

const router = Router();
router.use((req,res,next)=>{
  res.set("Cache-Control","no-store");
  if(req.header("X-AaharSetu")==="web" && req.header("Sec-Fetch-Site") && req.header("Sec-Fetch-Site")!=="same-origin"){
    res.status(403).json({error:"Same-origin request required."});return;
  }
  next();
});
router.use(passwordRouter);
const key = new TextEncoder().encode(env.JWT_SECRET);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false });

const registerSchema = z.object({
  email: z.string().trim().email().max(320),
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(32).optional(),
  role: z.string(),
  organizationName: z.string().trim().min(2).max(180),
}).strict();
const loginSchema = z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72) }).strict();
const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const publicRoles = ["DONOR", "NGO", "DELIVERY_PARTNER"] as const;
const organizationTypeForRole = { DONOR: "DONOR", NGO: "NGO", DELIVERY_PARTNER: "DELIVERY_PARTNER" } as const;
const profileSelect = { id: true, email: true, displayName: true, phone: true, avatarUrl: true, role: true, status: true, organization: { select: { id: true, name: true, type: true, status: true } } } as const;

async function issueSession(userId: string, role: string, expectedHash: string, req:import("express").Request, res:import("express").Response) {
  const sessionId = randomUUID();
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await prisma.$transaction(async tx=>{
    const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Credential"
      WHERE "userId"=${userId}::uuid AND "passwordHash"=${expectedHash} FOR UPDATE`;
    if (!locked.length) throw new Error("Credential changed.");
    await tx.authSession.create({ data: {
    id: sessionId,
    userId,
    tokenHash: createHash("sha256").update(tokenId).digest("hex"),
    expiresAt,
  } });
  });
  const accessToken = await new SignJWT({ sid: sessionId, role })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("aaharsetu").setAudience("aaharsetu-api")
    .setSubject(userId).setJti(tokenId).setIssuedAt().setExpirationTime("15m")
    .sign(key);
  if (req.header("X-AaharSetu")==="web") {
    res.cookie(cookieName, accessToken, {...cookieOptions, maxAge:900000});
    return {expiresIn:900};
  }
  return { accessToken, tokenType: "Bearer", expiresIn: 900 };
}

router.post("/register", authLimiter, async (request, response) => {
  if (typeof request.body?.role === "string" && request.body.role.toUpperCase() === "ADMIN") {
    response.status(403).json({ error: "Administrator accounts cannot be registered publicly." });
    return;
  }
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid registration details.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) });
    return;
  }
  const input = parsed.data;
  if (input.role === "ADMIN") {
    response.status(403).json({ error: "Administrator accounts cannot be registered publicly." });
    return;
  }
  if (!publicRoles.includes(input.role as (typeof publicRoles)[number])) {
    response.status(400).json({ error: "Unsupported account role." });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(input.password, 12);
    const role = input.role as (typeof publicRoles)[number];
    const user = await prisma.$transaction(async (tx) => tx.user.create({
      data: {
        email: input.email.toLowerCase(),
        displayName: input.displayName,
        phone: input.phone,
        role,
        organization: { create: { name: input.organizationName, type: organizationTypeForRole[role] } },
        credential: { create: { passwordHash } },
      },
      select: profileSelect,
    }));
    const session = await issueSession(user.id, user.role, passwordHash, request, response);
    response.status(201).json({ user, ...session });
  } catch (error) {
    if (isUniqueViolation(error)) {
      response.status(409).json({ error: "An account with these details already exists." });
      return;
    }
    response.status(500).json({ error: "Registration could not be completed." });
  }
});

router.post("/login", authLimiter, async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid login details." });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
    include: { credential: true },
  });
  const passwordOk = user?.credential ? await bcrypt.compare(parsed.data.password, user.credential.passwordHash) : false;
  if (!user || user.status !== "ACTIVE" || !passwordOk) {
    response.status(401).json({ error: "Invalid email or password." });
    return;
  }
  try {
    const session = await issueSession(user.id, user.role, user.credential!.passwordHash, request, response);
    const safeUser = await prisma.user.findUnique({ where: { id: user.id }, select: profileSelect });
    response.status(200).json({ user: safeUser, ...session });
  } catch {
    response.status(500).json({ error: "Login could not be completed." });
  }
});

router.get("/session",(req,res,next)=>{
  if (!sessionCookie(req)) {res.status(204).end();return;}
  next();
});
router.use(requireAuth);
router.get("/session",async (_req,res)=>{
  const user=await prisma.user.findUniqueOrThrow({where:{id:res.locals.auth.userId},select:profileSelect});
  res.json({user,expiresIn:res.locals.expiresIn});
});

router.post("/logout", async (_request, response) => {
  const auth = response.locals.auth as AuthContext;
  await prisma.authSession.updateMany({ where: { id: auth.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!_request.header("authorization")) response.clearCookie(cookieName,cookieOptions);
  response.status(204).end();
});

router.get("/profile", async (_request, response) => {
  const auth = response.locals.auth as AuthContext;
  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: profileSelect });
  if (!user) { response.status(404).json({ error: "Account not found." }); return; }
  response.json({ user });
});

router.patch("/profile", async (request, response) => {
  const parsed = profileSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid profile details." }); return; }
  const auth = response.locals.auth as AuthContext;
  const user = await prisma.user.update({ where: { id: auth.userId }, data: parsed.data, select: profileSelect });
  response.json({ user });
});

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}

export { router as authRouter };
