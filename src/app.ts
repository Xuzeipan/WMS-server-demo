import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import { initDb } from "./db/index.js";
import { apiRouter } from "./routes/index.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || "127.0.0.1";

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

app.use("/api", apiRouter);

app.get("/", (_req, res) => {
  res.json({ ok: true, service: "wms-server" });
});

await initDb();

app.listen(port, host, () => {
  console.log(`[wms-server] listening on http://${host}:${port}`);
});
