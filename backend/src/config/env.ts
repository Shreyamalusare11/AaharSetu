import { config } from "dotenv";
import { fileURLToPath } from "node:url";

const repositoryEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
// Windows PowerShell 5.1 treats dotenv's informational stderr banner as a pipeline error.
config({ path: repositoryEnv, quiet: true });

const nodeEnv = process.env.NODE_ENV ?? "development";
if (!["development", "test", "production"].includes(nodeEnv)) {
  throw new Error("NODE_ENV must be development, test, or production.");
}

const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required.");
}

let parsedDatabaseUrl: URL;
try {
  parsedDatabaseUrl = new URL(databaseUrl);
} catch {
  throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
}

if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)) {
  throw new Error("DATABASE_URL must use the PostgreSQL protocol.");
}

const production=nodeEnv==="production";
const clientUrl=process.env.CLIENT_URL || "";
const trustProxy=Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxy) || trustProxy<0 || trustProxy>5) throw new Error("Invalid TRUST_PROXY_HOPS.");
if(production){
  let origin:URL;
  try { origin=new URL(clientUrl); } catch { throw new Error("CLIENT_URL is required."); }
  if(origin.protocol!=="https:" || clientUrl!==origin.origin) throw new Error("CLIENT_URL must be an HTTPS origin.");
  if(!["localhost","127.0.0.1","[::1]"].includes(parsedDatabaseUrl.hostname) && parsedDatabaseUrl.searchParams.get("sslmode")!=="verify-full")
    throw new Error("Remote production database requires sslmode=verify-full.");
  if(/REPLACE|CHANGE_ME/i.test(process.env.JWT_SECRET??"")) throw new Error("Replace the placeholder JWT secret.");
}

export const env = {
  CLIENT_URL:clientUrl,
  TRUST_PROXY_HOPS:trustProxy,
  HOST:production?"0.0.0.0":"127.0.0.1",
  NODE_ENV: nodeEnv,
  PORT: port,
  DATABASE_URL: databaseUrl,
  JWT_SECRET: process.env.JWT_SECRET ?? "",
};

if (Buffer.byteLength(env.JWT_SECRET, "utf8") < 32) {
  throw new Error("JWT_SECRET must contain at least 32 bytes of secret material.");
}
