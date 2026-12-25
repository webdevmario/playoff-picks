import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env"), quiet: true });

// After dotenv: the database's folder can come from .env
const { DB_PATH, openDb } = await import("./lib/db.js");
const { createApp } = await import("./app.js");

const PORT = Number(process.env.PORT || 5174);
// Loopback only: `tailscale serve` is the way in from other devices.
const HOST = process.env.HOST || "127.0.0.1";
const dist = path.join(__dirname, "..", "client", "dist");

const { app, autoSync } = createApp({ db: openDb(), dist });
setTimeout(() => void autoSync(), 3000);
setInterval(() => void autoSync(), 10 * 60 * 1000);

app.listen(PORT, HOST, (err) => {
  if (err) throw err;
  console.log(`Playoff Picks on http://${HOST}:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  if (!fs.existsSync(dist)) console.log("No client build found; use the Vite dev server (port 5173).");
});
