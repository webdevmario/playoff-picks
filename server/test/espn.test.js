import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRACKET } from "./seeds.js";

// A made-up scoreboard: "YYYYMMDD" -> games. `down` is a day ESPN doesn't answer for.
let scoreboard, down, asked;

const game = (id, date, home, away, homeScore, awayScore, state = "post") => ({
  id,
  date,
  season: { slug: "post-season" },
  competitions: [
    {
      series: { type: "playoff" },
      status: { type: { state, completed: state === "post", shortDetail: "Q3" } },
      competitors: [
        { homeAway: "home", score: String(homeScore), team: { abbreviation: home } },
        { homeAway: "away", score: String(awayScore), team: { abbreviation: away } },
      ],
    },
  ],
});
const sweep = (winner, loser, month) => {
  for (let i = 1; i <= 4; i++) {
    const day = `2026${month}${20 + i}`;
    const date = `2026-${month}-${20 + i}T23:00Z`;
    (scoreboard[day] ??= []).push(game(`${winner}${loser}${i}`, date, winner, loser, 110, 100));
  }
};

beforeEach(() => {
  scoreboard = {};
  down = null;
  asked = [];
  vi.resetModules();
  vi.useFakeTimers({ now: new Date("2026-07-15T12:00:00Z"), toFake: ["Date"] });
  vi.stubGlobal("fetch", async (url) => {
    const day = new URL(url).searchParams.get("dates");
    asked.push(day);
    if (day === down) return new Response("", { status: 503 });
    return Response.json({ events: scoreboard[day] ?? [] });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const load = async () => (await import("../lib/espn.js")).fetchSeason;

describe("a season from ESPN", () => {
  it("counts wins and lets winners into the next round", async () => {
    sweep("BOS", "MIA", "04");
    sweep("CLE", "ORL", "04");
    scoreboard["20260510"] = [game("n1", "2026-05-10T23:00Z", "BOS", "CLE", 90, 95)];
    const { winners, series } = await (await load())(2026, BRACKET);
    expect(winners).toEqual({ E1: "BOS", E2: "CLE" });
    expect(series.E1).toMatchObject({ wins: [4, 0], summary: "BOS wins 4-0" });
    expect(series.ES1).toMatchObject({ teams: ["BOS", "CLE"], wins: [0, 1], summary: "CLE leads 1-0" });
  });

  it("needs four wins, not three", async () => {
    sweep("BOS", "MIA", "04");
    delete scoreboard["20260424"];
    const { winners, series } = await (await load())(2026, BRACKET);
    expect(winners).toEqual({});
    expect(series.E1.summary).toBe("BOS leads 3-0");
  });

  it("shows the next game and one being played", async () => {
    scoreboard["20260421"] = [game("a", "2026-04-21T23:00Z", "NY", "PHI", 50, 48, "in")];
    const { winners, series } = await (await load())(2026, BRACKET);
    expect(winners).toEqual({});
    expect(series.E4.next).toMatchObject({ game: 1, state: "in", detail: "Q3" });
    expect(series.E4.games).toHaveLength(1);
  });

  it("lets a result set by hand decide who plays next", async () => {
    sweep("BOS", "MIA", "04");
    scoreboard["20260510"] = [game("n1", "2026-05-10T23:00Z", "MIA", "CLE", 99, 90)];
    const { series } = await (await load())(2026, BRACKET, { E1: "MIA", E2: "CLE" });
    expect(series.ES1.teams).toEqual(["MIA", "CLE"]);
  });

  it("fails when one day is missing, then asks only for that day", async () => {
    sweep("BOS", "MIA", "04");
    down = "20260423";
    const fetchSeason = await load();
    await expect(fetchSeason(2026, BRACKET)).rejects.toThrow("ESPN 503");
    down = null;
    await fetchSeason(2026, BRACKET);
    asked = [];
    await fetchSeason(2026, BRACKET);
    expect(asked).toEqual([]);
  });
});
