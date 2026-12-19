import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../backend/src/generated/prisma/client.js";

if (process.env.NODE_ENV !== "development") {
  throw new Error("Database seeding is restricted to NODE_ENV=development.");
}
const seedPassword = process.env.DEV_SEED_PASSWORD ?? "";
if (Buffer.byteLength(seedPassword, "utf8") < 12 || Buffer.byteLength(seedPassword, "utf8") > 72) {
  throw new Error("Set DEV_SEED_PASSWORD to a temporary 12–72 byte password before seeding.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const passwordHash = await bcrypt.hash(seedPassword, 12);
const records = [
  { email: "admin@aaharsetu.local", displayName: "Development Admin", role: "ADMIN" as const, orgName: null, orgType: null },
  { email: "donor@aaharsetu.local", displayName: "Development Donor", role: "DONOR" as const, orgName: "Sample Donor Kitchen", orgType: "DONOR" as const },
  { email: "ngo@aaharsetu.local", displayName: "Development NGO", role: "NGO" as const, orgName: "Sample Community NGO", orgType: "NGO" as const },
  { email: "partner@aaharsetu.local", displayName: "Development Delivery Partner", role: "DELIVERY_PARTNER" as const, orgName: "Sample Delivery Partner", orgType: "DELIVERY_PARTNER" as const },
];

try {
  for (const record of records) {
    await prisma.user.upsert({
      where: { email: record.email },
      update: {},
      create: {
        email: record.email,
        displayName: record.displayName,
        role: record.role,
        ...(record.orgName && record.orgType ? { organization: { create: { name: record.orgName, type: record.orgType, status: "VERIFIED" } } } : {}),
        credential: { create: { passwordHash } },
      },
    });
  }
  console.log("Development seed accounts are ready; the password is not displayed.");
} finally {
  await prisma.$disconnect();
}
