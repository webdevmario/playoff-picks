// Results from ESPN: on demand, every 10 minutes during the playoffs, and once for any past
// season that has never been synced.
import { seasonStatus } from "../../shared/nba.js";
import { tx } from "./db.js";
import { fetchSeason as fetchFromEspn, inPlayoffWindow } from "./espn.js";
import { now } from "./store.js";

export const createSync = (db, { getSeason, getResults, resanitizeResults }, fetchSeason = fetchFromEspn) => {
  const syncSeason = async (year) => {
    const season = getSeason(year);
    if (!season?.bracket) return { updated: 0 };
    const manual = Object.fromEntries(
      db
        .prepare("SELECT matchup_id, winner FROM results WHERE season = ? AND source = 'manual'")
        .all(year)
        .map((r) => [r.matchup_id, r.winner]),
    );
    const { winners, series } = await fetchSeason(year, season.bracket, manual);
    let updated = 0;
    tx(db, () => {
      const current = getResults(year);
      for (const [id, w] of Object.entries(winners)) {
        if (current.sources[id] === "manual" || current.winners[id] === w) continue;
        db.prepare(
          `
        INSERT INTO results (season, matchup_id, winner, source, updated_at) VALUES (?, ?, ?, 'espn', ?)
        ON CONFLICT(season, matchup_id) DO UPDATE SET winner = excluded.winner, source = 'espn', updated_at = excluded.updated_at
      `,
        ).run(year, id, w, now());
        updated++;
      }
      resanitizeResults(year, season.bracket);
      db.prepare("UPDATE seasons SET series = ?, synced_at = ? WHERE year = ?").run(
        JSON.stringify(series),
        now(),
        year,
      );
    });
    if (updated) console.log(`[espn] ${year}: ${updated} series result(s) updated`);
    return { updated };
  };

  const autoSync = async () => {
    for (const { year } of db.prepare("SELECT year FROM seasons WHERE bracket IS NOT NULL").all()) {
      const s = getSeason(year);
      const final = seasonStatus(s, getResults(year).winners) === "final";
      const neverSynced = !s.syncedAt && year <= new Date().getFullYear();
      if ((inPlayoffWindow(year) && !final) || neverSynced) {
        await syncSeason(year).catch((e) => console.error(`[espn] ${year} sync failed:`, e.message));
      }
    }
  };

  return { syncSeason, autoSync };
};
