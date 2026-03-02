import express from "express";
import cors from "cors";
import documentsRouter from "./routes/documents.js";
import devicesRouter from "./routes/devices.js";
import syncRouter from "./routes/sync.js";
import authRouter from "./routes/auth.js";
import adminRouter from "./routes/admin.js";
import { ensureDefaultAdmin } from "./services/authService.js";

const app = express();
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "10mb" }));

ensureDefaultAdmin();

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/devices", devicesRouter);
app.use("/api/sync", syncRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof Error && "code" in err && (err as { code?: string }).code === "LIMIT_FILE_SIZE") {
    res.status(400).json({ error: "File size exceeds the configured limit" });
    return;
  }

  res.status(500).json({ error: "Internal server error" });
});

app.listen(port, host, () => {
  console.log(`Server is running on http://${host}:${port}`);
});
