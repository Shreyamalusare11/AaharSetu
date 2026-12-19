import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "../config/env.js";

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, options: "-c timezone=UTC", max: 5, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });

export const prisma = new PrismaClient({ adapter });
