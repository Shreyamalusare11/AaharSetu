import { photos } from "./routes/photos.js";
import { operations } from "./routes/operations.js";
import express from "express";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { donationsRouter } from "./routes/donations.js";
import { requirementsRouter } from "./routes/requirements.js";
import { claimsRouter } from "./routes/claims.js";
import { matchingRouter } from "./routes/matching.js";

export const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use("/api/operations", operations);
app.use("/api/photos", photos);
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/donations", donationsRouter);
app.use("/api/requirements", requirementsRouter);
app.use("/api/claims", claimsRouter);
app.use("/api/matching", matchingRouter);

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if ((error as {status?:number})?.status === 413) { response.status(413).json({ error: "Upload too large." }); return; }
  if (error instanceof SyntaxError) {
    response.status(400).json({ error: "Invalid JSON request body." });
    return;
  }
  response.status(500).json({ error: "An unexpected server error occurred." });
});
