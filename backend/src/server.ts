import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`AaharSetu API listening on port ${env.PORT}`);
});

const shutdown = () => {
  server.close(error => {
    if (error) process.exitCode = 1;
    void prisma.$disconnect().catch(() => { process.exitCode = 1; });
  });
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
