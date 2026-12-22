import { env } from "./config/env.js";
import { fileURLToPath } from "node:url";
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
app.set("trust proxy",env.TRUST_PROXY_HOPS);
app.use((req,res,next)=>{
  res.set("X-Content-Type-Options","nosniff").set("Referrer-Policy","no-referrer");
  if(env.NODE_ENV==="production"){
    res.set("Strict-Transport-Security","max-age=31536000")
      .set("Permissions-Policy","geolocation=(self), camera=(self), microphone=()")
      .set("Content-Security-Policy","default-src 'self'; img-src 'self' data: https:; frame-src https://www.openstreetmap.org; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const origin=req.get("origin");
    if(req.path.startsWith("/api/") && origin && origin!==env.CLIENT_URL){
      res.status(403).json({error:"Origin not allowed."});return;
    }
  }
  next();
});
app.use(express.json({ limit: "32kb" }));
app.use("/api/operations", operations);
app.use("/api/photos", photos);
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/donations", donationsRouter);
app.use("/api/requirements", requirementsRouter);
app.use("/api/claims", claimsRouter);
app.use("/api/matching", matchingRouter);

app.use("/api",(_req,res)=>{res.status(404).json({error:"Endpoint not found."});});
if(env.NODE_ENV==="production"){
  const dist=fileURLToPath(new URL("../../frontend/dist/",import.meta.url));
  app.use("/assets",express.static(dist+"assets",{immutable:true,maxAge:"1y"}));
  app.use(express.static(dist,{index:false,maxAge:0}));
  app.get(["/","/login","/forgot-password","/reset-password","/register","/profile","/dashboard","/dashboard/:role"],(_req,res)=>{
    res.set("Cache-Control","no-cache").sendFile("index.html",{root:dist});
  });
}

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if ((error as {status?:number})?.status === 413) { response.status(413).json({ error: "Upload too large." }); return; }
  if (error instanceof SyntaxError) {
    response.status(400).json({ error: "Invalid JSON request body." });
    return;
  }
  response.status(500).json({ error: "An unexpected server error occurred." });
});
