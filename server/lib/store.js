// Reads and rules shared by the routes, over one open database.
import { TEAMS, sanitize } from "../../shared/nba.js";
import { hashToken, newToken } from "./auth.js";

export const now = () => Date.now();
export const parse = (s, fallback) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};

export const playerJson = (p) =>
  p && { id: p.id, name: p.name, favTeam: p.fav_team, isAdmin: !!p.is_admin, hasPin: !!p.pin_hash };

export const cleanName = (name) => (typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "");

export const favTeamValue = (t) => (t && TEAMS[t] ? t : null);

/** A deadline as milliseconds, or null for none. Throws a 400 for anything that isn't a date. */
export const lockAtValue = (value) => {
  if (!value) return null;
  const ms = Number(value);
  if (!Number.isFinite(ms)) throw Object.assign(new Error("Invalid deadline"), { status: 400 });
  return ms;
};

export const createStore = (db) => {
  const nameError = (name, exceptId = null) => {
    if (!name || name.length > 24) return "Name must be 1–24 characters";
    const clash = db.prepare("SELECT id FROM players WHERE name = ? COLLATE NOCASE").get(name);
    if (clash && clash.id !== exceptId) return "Someone already has that name";
    return null;
  };
  const getSeason = (year) => {
    const row = db.prepare("SELECT * FROM seasons WHERE year = ?").get(year);
    if (!row) return null;
    return {
      year: row.year,
      bracket: parse(row.bracket, null),
      lockAt: row.lock_at,
      series: parse(row.series, {}),
      syncedAt: row.synced_at,
    };
  };

  const getResults = (year) => {
    const rows = db.prepare("SELECT matchup_id, winner, source FROM results WHERE season = ?").all(year);
    const winners = {},
      sources = {};
    for (const r of rows) {
      winners[r.matchup_id] = r.winner;
      sources[r.matchup_id] = r.source;
    }
    return { winners, sources };
  };

  // Remove results that no longer fit the bracket (e.g. an earlier result was cleared).
  const resanitizeResults = (year, bracket) => {
    const { winners } = getResults(year);
    const keep = sanitize(bracket, winners);
    for (const id of Object.keys(winners)) {
      if (!keep[id]) db.prepare("DELETE FROM results WHERE season = ? AND matchup_id = ?").run(year, id);
    }
  };

  const issueSession = (playerId) => {
    const token = newToken();
    db.prepare(
      "INSERT INTO sessions (token_hash, player_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)",
    ).run(hashToken(token), playerId, now(), now());
    return token;
  };

  return { nameError, getSeason, getResults, resanitizeResults, issueSession };
};
