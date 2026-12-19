import express from "express";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";

export const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof SyntaxError) {
    response.status(400).json({ error: "Invalid JSON request body." });
    return;
  }
  response.status(500).json({ error: "An unexpected server error occurred." });
});
