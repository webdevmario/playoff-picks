import { describe, expect, it } from "vitest";
import {
  MAX_POINTS,
  eliminatedTeams,
  fromEspnAbbr,
  sanitize,
  scoreEntry,
  seasonStatus,
  seedOf,
  teamsFor,
  validateSeeds,
} from "../../shared/nba.js";
import { BRACKET, CHALK, SEEDS } from "./seeds.js";

describe("the bracket", () => {
  it("pairs 1v8, 4v5, 3v6 and 2v7", () => {
    expect(BRACKET.r1).toMatchObject({
      E1: ["BOS", "MIA"],
      E2: ["CLE", "ORL"],
      E3: ["MIL", "IND"],
      E4: ["NYK", "PHI"],
      W4: ["DEN", "LAL"],
    });
    expect(seedOf(BRACKET, "PHI")).toBe(7);
    expect(seedOf(BRACKET, "CHI")).toBeNull();
  });

  it("fills later rounds from the winners before them", () => {
    expect(teamsFor("ES1", BRACKET, { E1: "BOS" })).toEqual(["BOS", null]);
    expect(teamsFor("FINALS", BRACKET, CHALK)).toEqual(["BOS", "OKC"]);
  });

  it("says what's wrong with a set of seeds", () => {
    expect(validateSeeds(SEEDS)).toBeNull();
    expect(validateSeeds(null)).toBe("Seeds are required");
    expect(validateSeeds({ ...SEEDS, W: SEEDS.W.slice(1) })).toBe("Pick all 8 West seeds");
    expect(validateSeeds({ ...SEEDS, E: ["OKC", ...SEEDS.E.slice(1)] })).toBe("OKC isn't in the East");
    expect(validateSeeds({ ...SEEDS, E: ["NYK", ...SEEDS.E.slice(1)] })).toBe("NYK is seeded twice");
  });

  it("knows ESPN's own short names", () => {
    expect(["NY", "GS", "WSH", "UTAH", "bos", "XYZ"].map(fromEspnAbbr)).toEqual([
      "NYK",
      "GSW",
      "WAS",
      "UTA",
      "BOS",
      null,
    ]);
  });
});

describe("picks", () => {
  it("drops every later pick that depended on a changed one", () => {
    const kept = sanitize(BRACKET, { ...CHALK, E1: "MIA" });
    expect(kept.E1).toBe("MIA");
    expect(kept).not.toHaveProperty("ES1");
    expect(kept).not.toHaveProperty("ECF");
    expect(kept).not.toHaveProperty("FINALS");
    expect(kept.WCF).toBe("OKC");
  });
});

describe("the score", () => {
  it("gives 1, 2, 4 and 8 points a round, 32 in all", () => {
    expect(scoreEntry(BRACKET, CHALK, CHALK)).toEqual({
      points: 32,
      correct: 15,
      decided: 15,
      maxPoints: 32,
    });
    expect(MAX_POINTS).toBe(32);
    expect(scoreEntry(BRACKET, CHALK, { E1: "BOS", E2: "CLE", ES1: "BOS" }).points).toBe(4);
  });

  it("stops counting on a team once it's out", () => {
    const results = { E1: "MIA" };
    expect([...eliminatedTeams(BRACKET, results)]).toEqual(["BOS"]);
    // Boston was picked for 1 + 2 + 4 + 8 points
    expect(scoreEntry(BRACKET, CHALK, results)).toMatchObject({ points: 0, maxPoints: 32 - 15 });
  });
});

it("a season goes from setup to open to live to final", () => {
  const season = { bracket: BRACKET, lockAt: 1000 };
  expect(seasonStatus({ bracket: null }, {}, 0)).toBe("setup");
  expect(seasonStatus(season, {}, 999)).toBe("open");
  expect(seasonStatus(season, {}, 1000)).toBe("live");
  expect(seasonStatus({ ...season, lockAt: null }, {}, 5000)).toBe("open");
  expect(seasonStatus(season, { FINALS: "BOS" }, 5000)).toBe("final");
});
