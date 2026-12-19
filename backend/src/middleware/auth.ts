import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { jwtVerify } from "jose";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

export type AuthContext = { userId: string; role: string; sessionId: string };
export const cookieName = env.NODE_ENV === "production" ? "__Host-aaharsetu" : "aaharsetu";
export const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: env.NODE_ENV === "production",
  path: env.NODE_ENV === "production" ? "/" : "/api",
};
export function sessionCookie(request: Request) {
  return request.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
}
const key = new TextEncoder().encode(env.JWT_SECRET);

export async function requireAuth(_request: Request, response: Response, next: NextFunction) {
  response.set("Cache-Control", "no-store");
  const bearer = _request.header("authorization");
  const cookie = sessionCookie(_request);
  if (
    !bearer &&
    cookie &&
    (_request.header("X-AaharSetu") !== "web" ||
      (_request.header("Sec-Fetch-Site") && _request.header("Sec-Fetch-Site") !== "same-origin"))
  ) {
    response.status(403).json({ error: "Same-origin application request required." });
    return;
  }
  const authorization = bearer ?? (cookie ? "Bearer " + cookie : undefined);
  if (!authorization?.startsWith("Bearer ")) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(authorization.slice(7), key, {
      algorithms: ["HS256"],
      issuer: "aaharsetu",
      audience: "aaharsetu-api",
    }));
  } catch {
    response.status(401).json({ error: "Invalid or expired authentication token." });
    return;
  }

  const sessionId = payload.sid;
  const tokenId = payload.jti;
  if (typeof sessionId !== "string" || !tokenId || !payload.sub) {
    response.status(401).json({ error: "Invalid or expired authentication token." });
    return;
  }

  const session = await prisma.authSession.findFirst({
    where: {
      id: sessionId,
      userId: payload.sub,
      tokenHash: createHash("sha256").update(tokenId).digest("hex"),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { status: "ACTIVE" },
    },
    select: { id: true, userId: true, user: { select: { role: true } } },
  });
  if (
    !session ||
    (!bearer && _request.header("X-Account") && _request.header("X-Account") !== session.userId)
  ) {
    response.status(401).json({ error: "Invalid or expired authentication token." });
    return;
  }
  response.locals.expiresIn = Math.max(1, (payload.exp ?? 0) - Math.floor(Date.now() / 1000));
  response.locals.auth = {
    userId: session.userId,
    role: session.user.role,
    sessionId: session.id,
  } satisfies AuthContext;
  next();
}

export function requireRoles(...roles: string[]) {
  return (_request: Request, response: Response, next: NextFunction) => {
    const auth = response.locals.auth as AuthContext | undefined;
    if (!auth) {
      response.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!roles.includes(auth.role)) {
      response.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}
