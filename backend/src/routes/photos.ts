import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { fileURLToPath } from "node:url";
import express from "express";
import { rateLimit } from "express-rate-limit";
import sharp from "sharp";
import { getVerifiedOrganization } from "../lib/verified-organization.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";

const directory = new URL("../../uploads/", import.meta.url);
export const photos = express.Router();
photos.get("/:name", async (req, res) => {
  if (!/^[a-f0-9-]{36}\.webp$/.test(req.params.name)) return void res.sendStatus(404);
  const id=req.params.name.slice(0,-5);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return void res.sendStatus(404);
  const stored=await prisma.donationPhoto.findUnique({where:{id},select:{bytes:true}});
  res.set("Cache-Control","public, max-age=86400");
  if(stored) return void res.type("image/webp").send(Buffer.from(stored.bytes));
  // Older local installations used opaque filenames under backend/uploads.
  res
    .set("X-Content-Type-Options", "nosniff")
    .sendFile(req.params.name, { root: fileURLToPath(directory) }, (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    });
});

photos.post(
  "/",
  requireAuth,
  requireRoles("DONOR"),
  rateLimit({ windowMs: 60000, limit: 20, keyGenerator: (_req, res) => res.locals.auth.userId }),
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "5mb", inflate: false }),
  async (req, res) => {
    if (!(await getVerifiedOrganization(res.locals.auth.userId, "DONOR", "DONOR"))) {
      return void res.status(403).json({ error: "Verified donor required." });
    }
    let bytes: Buffer;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error();
      const image = sharp(req.body, { limitInputPixels: 24000000 });
      if (!["jpeg", "png", "webp"].includes((await image.metadata()).format)) throw new Error();
      bytes = await image
        .rotate()
        .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
        .webp()
        .toBuffer();
    } catch {
      return void res.status(400).json({ error: "Use a valid JPEG, PNG or WebP up to 24 megapixels." });
    }
    const id=randomUUID();
    await prisma.donationPhoto.create({data:{id,bytes:new Uint8Array(bytes)},select:{id:true}});
    const name=id+".webp";
    const url = "/api/photos/" + name;
    res.location(url).status(201).json({ url });
  },
);
