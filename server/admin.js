import express from "express";
import { MATCHUP_BY_ID, bracketFromSeeds, sanitize, teamsFor, validateSeeds } from "../shared/nba.js";
import { clearFails } from "./lib/auth.js";
import { DB_PATH, tx } from "./lib/db.js";
import { cleanName, lockAtValue, now, parse, playerJson } from "./lib/store.js";

/** Everything under /api/admin. The caller checks that it's an admin asking. */
export const adminRoutes = (db, { nameError, getSeason, getResults, resanitizeResults }, syncSeason) => {
  const admin = express.Router();

  admin.get("/info", (_req, res) => res.json({ dbPath: DB_PATH }));

  admin.post("/seasons", (req, res) => {
    const year = Number(req.body?.year);
    if (!Number.isInteger(year) || year < 2020 || year > 2100)
      return res.status(400).json({ error: "Invalid year" });
    if (getSeason(year)) return res.status(409).json({ error: `${year} already exists` });
    const err = validateSeeds(req.body?.seeds);
    if (err) return res.status(400).json({ error: err });
    const lockAt = lockAtValue(req.body?.lockAt);
    const t = now();
    db.prepare(
      "INSERT INTO seasons (year, bracket, lock_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run(year, JSON.stringify(bracketFromSeeds(req.body.seeds)), lockAt, t, t);
    res.json({ ok: true });
  });

  admin.patch("/seasons/:year", (req, res) => {
    const year = Number(req.params.year);
    const season = getSeason(year);
    if (!season) return res.status(404).json({ error: "No such season" });
    tx(db, () => {
      if (req.body?.seeds) {
        const err = validateSeeds(req.body.seeds);
        if (err) throw Object.assign(new Error(err), { status: 400 });
        const bracket = bracketFromSeeds(req.body.seeds);
        db.prepare("UPDATE seasons SET bracket = ?, updated_at = ? WHERE year = ?").run(
          JSON.stringify(bracket),
          now(),
          year,
        );
        // Keep whatever picks still make sense with the new seeds.
        for (const e of db.prepare("SELECT player_id, picks FROM entries WHERE season = ?").all(year)) {
          db.prepare("UPDATE entries SET picks = ? WHERE season = ? AND player_id = ?").run(
            JSON.stringify(sanitize(bracket, parse(e.picks, {}))),
            year,
            e.player_id,
          );
        }
        resanitizeResults(year, bracket);
      }
      if (req.body && "lockAt" in req.body) {
        const lockAt = lockAtValue(req.body.lockAt);
        db.prepare("UPDATE seasons SET lock_at = ?, updated_at = ? WHERE year = ?").run(lockAt, now(), year);
      }
    });
    res.json({ ok: true });
  });

  admin.put("/seasons/:year/results/:matchupId", (req, res) => {
    const year = Number(req.params.year);
    const season = getSeason(year);
    if (!season?.bracket) return res.status(404).json({ error: "No such season" });
    const id = req.params.matchupId;
    if (!MATCHUP_BY_ID[id]) return res.status(400).json({ error: "Unknown matchup" });
    const winner = req.body?.winner ?? null;
    tx(db, () => {
      if (winner === null) {
        db.prepare("DELETE FROM results WHERE season = ? AND matchup_id = ?").run(year, id);
      } else {
        const [a, b] = teamsFor(id, season.bracket, getResults(year).winners);
        if (winner !== a && winner !== b)
          throw Object.assign(new Error("That team isn't in this series"), { status: 400 });
        db.prepare(
          `
        INSERT INTO results (season, matchup_id, winner, source, updated_at) VALUES (?, ?, ?, 'manual', ?)
        ON CONFLICT(season, matchup_id) DO UPDATE SET winner = excluded.winner, source = 'manual', updated_at = excluded.updated_at
      `,
        ).run(year, id, winner, now());
      }
      resanitizeResults(year, season.bracket);
    });
    res.json({ ok: true });
  });

  admin.post("/seasons/:year/sync", async (req, res) => {
    try {
      res.json(await syncSeason(Number(req.params.year)));
    } catch (e) {
      console.error(`[espn] ${req.params.year} sync failed:`, e.message);
      res.status(502).json({ error: "ESPN didn't answer. The scores already here are unchanged." });
    }
  });

  admin.get("/players", (_req, res) => {
    const rows = db
      .prepare(
        `
    SELECT p.*, (SELECT MAX(last_seen_at) FROM sessions s WHERE s.player_id = p.id) AS last_seen
    FROM players p ORDER BY p.name COLLATE NOCASE
  `,
      )
      .all();
    res.json(rows.map((p) => ({ ...playerJson(p), lastSeenAt: p.last_seen })));
  });

  admin.patch("/players/:id", (req, res) => {
    const p = db.prepare("SELECT * FROM players WHERE id = ?").get(req.params.id);
    if (!p) return res.status(404).json({ error: "Player not found" });
    if ("isAdmin" in (req.body || {})) {
      if (!req.body.isAdmin && p.id === req.player.id)
        return res.status(400).json({ error: "You can't remove your own admin access" });
      db.prepare("UPDATE players SET is_admin = ?, updated_at = ? WHERE id = ?").run(
        req.body.isAdmin ? 1 : 0,
        now(),
        p.id,
      );
    }
    if (req.body?.name !== undefined) {
      const name = cleanName(req.body.name);
      const err = nameError(name, p.id);
      if (err) return res.status(400).json({ error: err });
      db.prepare("UPDATE players SET name = ?, updated_at = ? WHERE id = ?").run(name, now(), p.id);
    }
    res.json({ ok: true });
  });

  // Clears the PIN; the player picks a new one the next time they sign in.
  admin.post("/players/:id/reset-pin", (req, res) => {
    const p = db.prepare("SELECT id FROM players WHERE id = ?").get(req.params.id);
    if (!p) return res.status(404).json({ error: "Player not found" });
    tx(db, () => {
      db.prepare("UPDATE players SET pin_hash = NULL, updated_at = ? WHERE id = ?").run(now(), p.id);
      db.prepare("DELETE FROM sessions WHERE player_id = ?").run(p.id);
    });
    clearFails(p.id);
    res.json({ ok: true });
  });

  admin.delete("/players/:id", (req, res) => {
    if (req.params.id === req.player.id) return res.status(400).json({ error: "You can't remove yourself" });
    db.prepare("DELETE FROM players WHERE id = ?").run(req.params.id);
    res.json({ ok: true });
  });

  return admin;
};
