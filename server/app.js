import express from "express";
import fs from "node:fs";
import path from "node:path";
import { MATCHUP_BY_ID, sanitize, seasonStatus } from "../shared/nba.js";
import { adminRoutes } from "./admin.js";
import {
  PIN_RE,
  checkPin,
  clearFails,
  hashPin,
  hashToken,
  lockoutRemaining,
  recordFail,
} from "./lib/auth.js";
import { newId } from "./lib/db.js";
import { cleanName, createStore, favTeamValue, now, parse, playerJson } from "./lib/store.js";
import { createSync } from "./lib/sync.js";

/** The API and the built client. Tests pass their own database and a pretend ESPN. */
export const createApp = ({ db, dist, fetchSeason }) => {
  const store = createStore(db);
  const { nameError, getSeason, getResults, issueSession } = store;
  const { syncSeason, autoSync } = createSync(db, store, fetchSeason);

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.use((req, _res, next) => {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
    if (token) {
      const th = hashToken(token);
      const row = db
        .prepare("SELECT p.* FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?")
        .get(th);
      if (row) {
        req.player = row;
        req.tokenHash = th;
        db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(now(), th);
      }
    }
    next();
  });

  const requirePlayer = (req, res, next) =>
    req.player ? next() : res.status(401).json({ error: "Please sign in" });
  const requireAdmin = (req, res, next) =>
    req.player?.is_admin ? next() : res.status(403).json({ error: "Admins only" });

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  // ============================================================
  // Players & sessions
  // ============================================================
  app.get("/api/players", (_req, res) => {
    const rows = db.prepare("SELECT * FROM players ORDER BY name COLLATE NOCASE").all();
    res.json(rows.map(playerJson));
  });

  app.post("/api/players", (req, res) => {
    const name = cleanName(req.body?.name);
    const pin = String(req.body?.pin ?? "");
    const err = nameError(name);
    if (err) return res.status(400).json({ error: err });
    if (!PIN_RE.test(pin)) return res.status(400).json({ error: "PIN must be 4 digits" });

    const id = newId();
    const t = now();
    const noAdmins = !db.prepare("SELECT 1 FROM players WHERE is_admin = 1").get();
    db.prepare(
      "INSERT INTO players (id, name, fav_team, pin_hash, is_admin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(id, name, favTeamValue(req.body?.favTeam), hashPin(pin), noAdmins ? 1 : 0, t, t);
    const player = db.prepare("SELECT * FROM players WHERE id = ?").get(id);
    res.json({ token: issueSession(id), player: playerJson(player) });
  });

  app.post("/api/session", (req, res) => {
    const { playerId } = req.body || {};
    const pin = String(req.body?.pin ?? "");
    const player = db.prepare("SELECT * FROM players WHERE id = ?").get(String(playerId ?? ""));
    if (!player) return res.status(404).json({ error: "Player not found" });
    if (!PIN_RE.test(pin)) return res.status(400).json({ error: "PIN must be 4 digits" });

    const wait = lockoutRemaining(player.id);
    if (wait)
      return res.status(429).json({ error: `Too many tries. Try again in ${Math.ceil(wait / 60000)} min.` });

    // Players carried over from the old app have no PIN yet: the first one they enter becomes it.
    if (!player.pin_hash) {
      db.prepare("UPDATE players SET pin_hash = ?, updated_at = ? WHERE id = ?").run(
        hashPin(pin),
        now(),
        player.id,
      );
      const updated = db.prepare("SELECT * FROM players WHERE id = ?").get(player.id);
      return res.json({ token: issueSession(player.id), player: playerJson(updated), pinCreated: true });
    }

    if (!checkPin(pin, player.pin_hash)) {
      const left = recordFail(player.id);
      const wait2 = lockoutRemaining(player.id);
      return res.status(401).json({
        error: wait2
          ? "Too many tries. Try again in 5 min."
          : `Wrong PIN${left <= 2 ? ` (${left} ${left === 1 ? "try" : "tries"} left)` : ""}`,
      });
    }
    clearFails(player.id);
    res.json({ token: issueSession(player.id), player: playerJson(player) });
  });

  app.delete("/api/session", (req, res) => {
    if (req.tokenHash) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.tokenHash);
    res.json({ ok: true });
  });

  app.get("/api/me", requirePlayer, (req, res) => res.json(playerJson(req.player)));

  app.patch("/api/me", requirePlayer, (req, res) => {
    const me = req.player;
    const name = req.body?.name !== undefined ? cleanName(req.body.name) : me.name;
    const err = nameError(name, me.id);
    if (err) return res.status(400).json({ error: err });
    const fav = req.body?.favTeam !== undefined ? favTeamValue(req.body.favTeam) : me.fav_team;
    db.prepare("UPDATE players SET name = ?, fav_team = ?, updated_at = ? WHERE id = ?").run(
      name,
      fav,
      now(),
      me.id,
    );
    res.json(playerJson(db.prepare("SELECT * FROM players WHERE id = ?").get(me.id)));
  });

  app.post("/api/me/pin", requirePlayer, (req, res) => {
    const current = String(req.body?.currentPin ?? "");
    const next = String(req.body?.newPin ?? "");
    if (!checkPin(current, req.player.pin_hash))
      return res.status(401).json({ error: "Current PIN is wrong" });
    if (!PIN_RE.test(next)) return res.status(400).json({ error: "New PIN must be 4 digits" });
    db.prepare("UPDATE players SET pin_hash = ?, updated_at = ? WHERE id = ?").run(
      hashPin(next),
      now(),
      req.player.id,
    );
    // Sign out other devices.
    db.prepare("DELETE FROM sessions WHERE player_id = ? AND token_hash != ?").run(
      req.player.id,
      req.tokenHash,
    );
    res.json({ ok: true });
  });

  // ============================================================
  // Seasons
  // ============================================================
  app.get("/api/seasons", (_req, res) => {
    const rows = db.prepare("SELECT year FROM seasons ORDER BY year DESC").all();
    res.json(
      rows.map(({ year }) => {
        const s = getSeason(year);
        const { winners } = getResults(year);
        return { year, status: seasonStatus(s, winners), lockAt: s.lockAt, champion: winners.FINALS || null };
      }),
    );
  });

  app.get("/api/seasons/:year", (req, res) => {
    const year = Number(req.params.year);
    const season = getSeason(year);
    if (!season) return res.status(404).json({ error: "No such season" });
    const { winners, sources } = getResults(year);
    const status = seasonStatus(season, winners);
    const revealAll = status !== "open";
    const me = req.player?.id;

    const rows = db
      .prepare(
        `
    SELECT e.player_id, e.picks, e.updated_at, p.name, p.fav_team
    FROM entries e JOIN players p ON p.id = e.player_id
    WHERE e.season = ? ORDER BY p.name COLLATE NOCASE
  `,
      )
      .all(year);
    const entries = rows.map((r) => {
      const picks = parse(r.picks, {});
      const visible = revealAll || r.player_id === me;
      return {
        playerId: r.player_id,
        name: r.name,
        favTeam: r.fav_team,
        pickCount: Object.keys(picks).length,
        updatedAt: r.updated_at,
        picks: visible ? picks : null,
      };
    });

    res.json({
      year,
      status,
      bracket: season.bracket,
      lockAt: season.lockAt,
      results: winners,
      resultSources: sources,
      series: season.series,
      syncedAt: season.syncedAt,
      entries,
    });
  });

  app.put("/api/seasons/:year/picks", requirePlayer, (req, res) => {
    const year = Number(req.params.year);
    const season = getSeason(year);
    if (!season) return res.status(404).json({ error: "No such season" });
    const { winners } = getResults(year);
    if (seasonStatus(season, winners) !== "open")
      return res.status(403).json({ error: "Picks are locked for this season" });

    const raw = req.body?.picks;
    if (!raw || typeof raw !== "object") return res.status(400).json({ error: "Invalid picks" });
    for (const id of Object.keys(raw))
      if (!MATCHUP_BY_ID[id]) return res.status(400).json({ error: `Unknown matchup ${id}` });
    const picks = sanitize(season.bracket, raw);

    const t = now();
    db.prepare(
      `
    INSERT INTO entries (season, player_id, picks, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(season, player_id) DO UPDATE SET picks = excluded.picks, updated_at = excluded.updated_at
  `,
    ).run(year, req.player.id, JSON.stringify(picks), t, t);
    res.json({ picks, updatedAt: t });
  });

  app.get("/api/export", requirePlayer, (_req, res) => {
    const seasons = db
      .prepare("SELECT year FROM seasons ORDER BY year")
      .all()
      .map(({ year }) => {
        const s = getSeason(year);
        const { winners } = getResults(year);
        const entries = db
          .prepare(
            "SELECT p.name, e.picks, e.updated_at FROM entries e JOIN players p ON p.id = e.player_id WHERE e.season = ?",
          )
          .all(year)
          .map((e) => ({
            player: e.name,
            picks: parse(e.picks, {}),
            updatedAt: new Date(e.updated_at).toISOString(),
          }));
        return {
          year,
          bracket: s.bracket,
          lockAt: s.lockAt && new Date(s.lockAt).toISOString(),
          results: winners,
          entries,
        };
      });
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="playoff-picks-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    res.json({ exportedAt: new Date().toISOString(), schemaVersion: 2, seasons });
  });

  app.use("/api/admin", requirePlayer, requireAdmin, adminRoutes(db, store, syncSeason));
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  if (dist && fs.existsSync(dist)) {
    app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y" }));
    app.use(express.static(dist, { index: false }));
    app.get("/{*path}", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      // With a root, a dot folder above it (a work copy in .claude/) is fine
      res.sendFile("index.html", { root: dist });
    });
  }

  // Anything a route throws lands here. A .status means the message is meant for the player.
  app.use((err, req, res, next) => {
    if (!err.status) console.error(`${req.method} ${req.path}:`, err);
    if (res.headersSent) return next(err);
    res
      .status(err.status || 500)
      .json({ error: err.status ? err.message : "Something went wrong on the server" });
  });

  return { app, autoSync };
};
