import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { openDb } from "../lib/db.js";
import { CHALK, SEEDS } from "./seeds.js";

const YEAR = 2026;
let db, server, base, espn, autoSync;

const call = async (method, path, { token, body, raw } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body !== undefined || raw ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  return { status: res.status, body: await res.json() };
};
const join = async (name, pin = "1234") => (await call("POST", "/api/players", { body: { name, pin } })).body;
const season = (token) => call("GET", `/api/seasons/${YEAR}`, { token });
const result = (token, id, winner) =>
  call("PUT", `/api/admin/seasons/${YEAR}/results/${id}`, { token, body: { winner } });

beforeEach(async () => {
  db = openDb(":memory:");
  espn = vi.fn(async () => ({ winners: {}, series: {} }));
  const made = createApp({ db, fetchSeason: espn });
  autoSync = made.autoSync;
  server = await new Promise((done) => {
    const s = made.app.listen(0, "127.0.0.1", () => done(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  server.close();
  db.close();
});

describe("players", () => {
  it("makes only the first player an admin, and never sends a PIN hash", async () => {
    expect((await join("Ann")).player).toMatchObject({ name: "Ann", isAdmin: true, hasPin: true });
    expect((await join("Bo")).player.isAdmin).toBe(false);
    expect(JSON.stringify((await call("GET", "/api/players")).body)).not.toMatch(/hash|:[0-9a-f]{64}/);
  });

  it("turns down a taken or empty name and a bad PIN", async () => {
    await join("Ann");
    const add = async (body) => (await call("POST", "/api/players", { body })).body.error;
    expect(await add({ name: " ANN ", pin: "1234" })).toBe("Someone already has that name");
    expect(await add({ name: "  ", pin: "1234" })).toMatch(/1–24/);
    expect(await add({ name: "Bo", pin: "12345" })).toBe("PIN must be 4 digits");
  });

  it("locks a profile for 5 minutes after 5 wrong PINs", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { player } = await join("Ann");
    const signIn = (pin) => call("POST", "/api/session", { body: { playerId: player.id, pin } });
    for (let i = 0; i < 4; i++) expect((await signIn("0000")).body.error).toMatch(/^Wrong PIN/);
    expect((await signIn("0000")).body.error).toMatch(/Too many tries/);
    expect((await signIn("1234")).status).toBe(429);
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
    expect((await signIn("1234")).status).toBe(200);
  });

  it("answers 404, not 500, for a player id that isn't text", async () => {
    expect((await call("POST", "/api/session", { body: { playerId: { a: 1 }, pin: "1234" } })).status).toBe(
      404,
    );
  });

  it("signs out other devices when the PIN changes", async () => {
    const { token, player } = await join("Ann");
    const other = (await call("POST", "/api/session", { body: { playerId: player.id, pin: "1234" } })).body
      .token;
    const change = (currentPin) =>
      call("POST", "/api/me/pin", { token, body: { currentPin, newPin: "9999" } });
    expect((await change("0000")).status).toBe(401);
    expect((await change("1234")).status).toBe(200);
    expect((await call("GET", "/api/me", { token })).status).toBe(200);
    expect((await call("GET", "/api/me", { token: other })).status).toBe(401);
  });

  it("lets a player with a cleared PIN choose a new one", async () => {
    const admin = await join("Ann");
    const bo = await join("Bo");
    await call("POST", `/api/admin/players/${bo.player.id}/reset-pin`, { token: admin.token });
    expect((await call("GET", "/api/me", { token: bo.token })).status).toBe(401);
    const again = await call("POST", "/api/session", { body: { playerId: bo.player.id, pin: "4321" } });
    expect(again.body.pinCreated).toBe(true);
  });
});

describe("a season", () => {
  let ann, bo;
  beforeEach(async () => {
    ann = await join("Ann");
    bo = await join("Bo");
    const body = { year: YEAR, seeds: SEEDS, lockAt: Date.now() + 60_000 };
    expect((await call("POST", "/api/admin/seasons", { token: ann.token, body })).status).toBe(200);
  });
  const pick = (who, picks) =>
    call("PUT", `/api/seasons/${YEAR}/picks`, { token: who.token, body: { picks } });

  it("hides everyone else's picks until they lock", async () => {
    await pick(ann, CHALK);
    const seen = async (token) => (await season(token)).body.entries[0];
    expect((await seen(ann.token)).picks).toEqual(CHALK);
    expect(await seen(bo.token)).toMatchObject({ picks: null, pickCount: 15 });
    expect((await seen(undefined)).picks).toBeNull();
    db.prepare("UPDATE seasons SET lock_at = 1").run();
    expect((await seen(bo.token)).picks).toEqual(CHALK);
  });

  it("takes no picks after the deadline", async () => {
    db.prepare("UPDATE seasons SET lock_at = 1").run();
    expect((await pick(bo, CHALK)).status).toBe(403);
    expect((await season(bo.token)).body.entries).toEqual([]);
  });

  it("saves only picks that can happen", async () => {
    expect((await pick(bo, { E1: "OKC", E2: "CLE", ES1: "BOS" })).body.picks).toEqual({ E2: "CLE" });
    expect((await pick(bo, { NOPE: "BOS" })).status).toBe(400);
    expect((await call("PUT", `/api/seasons/${YEAR}/picks`, { body: { picks: CHALK } })).status).toBe(401);
  });

  it("clears later results when an earlier one is cleared", async () => {
    for (const id of ["E1", "E2", "ES1"]) await result(ann.token, id, CHALK[id]);
    expect((await result(ann.token, "ES1", "OKC")).body.error).toBe("That team isn't in this series");
    await result(ann.token, "E1", null);
    expect((await season()).body.results).toEqual({ E2: "CLE" });
  });

  it("keeps the picks that still fit when the seeds change", async () => {
    await pick(bo, CHALK);
    const seeds = { ...SEEDS, E: ["BOS", "NYK", "MIL", "CLE", "ORL", "IND", "PHI", "CHI"] };
    const E = seeds.E.with(0, "MIA");
    await call("PATCH", `/api/admin/seasons/${YEAR}`, { token: ann.token, body: { seeds: { ...seeds, E } } });
    const { picks } = (await season(bo.token)).body.entries[0];
    expect(picks).not.toHaveProperty("E1");
    expect(picks).not.toHaveProperty("FINALS");
    expect(picks.WCF).toBe("OKC");
  });

  it("changes nothing when part of an edit is wrong", async () => {
    const edit = (body) => call("PATCH", `/api/admin/seasons/${YEAR}`, { token: ann.token, body });
    const before = (await season()).body;
    expect((await edit({ seeds: { ...SEEDS, E: SEEDS.E.with(0, "MIA") } })).status).toBe(400);
    expect(
      (await edit({ seeds: { ...SEEDS, E: SEEDS.E.with(0, "CHI") }, lockAt: "tomorrow" })).body.error,
    ).toBe("Invalid deadline");
    expect((await season()).body).toEqual(before);
  });

  it("is for admins only to run", async () => {
    expect((await result(bo.token, "E1", "BOS")).status).toBe(403);
    expect((await result(undefined, "E1", "BOS")).status).toBe(401);
    expect((await call("DELETE", `/api/admin/players/${ann.player.id}`, { token: ann.token })).status).toBe(
      400,
    );
  });

  describe("synced from ESPN", () => {
    const sync = () => call("POST", `/api/admin/seasons/${YEAR}/sync`, { token: ann.token });

    it("fills in results but never over one set by hand", async () => {
      await result(ann.token, "E1", "MIA");
      espn.mockResolvedValue({
        winners: { E1: "BOS", E2: "CLE" },
        series: { E2: { summary: "CLE wins 4-2" } },
      });
      expect((await sync()).body).toEqual({ updated: 1 });
      expect(espn.mock.calls[0][2]).toEqual({ E1: "MIA" });
      expect((await season()).body).toMatchObject({
        results: { E1: "MIA", E2: "CLE" },
        resultSources: { E1: "manual", E2: "espn" },
      });
    });

    it("keeps the saved scores when ESPN doesn't answer", async () => {
      espn.mockResolvedValueOnce({ winners: { E1: "BOS" }, series: { E1: { summary: "BOS wins 4-0" } } });
      await sync();
      const before = (await season()).body;
      vi.spyOn(console, "error").mockImplementation(() => null);
      espn.mockRejectedValueOnce(new Error("ESPN 503"));
      expect(await sync()).toEqual({
        status: 502,
        body: { error: "ESPN didn't answer. The scores already here are unchanged." },
      });
      expect((await season()).body).toEqual(before);
    });

    it("syncs by itself only while there's something to wait for", async () => {
      vi.useFakeTimers({ now: new Date("2026-05-01T12:00:00Z"), toFake: ["Date"] });
      await autoSync();
      await autoSync();
      expect(espn).toHaveBeenCalledTimes(2);
      vi.setSystemTime(new Date("2026-08-01T12:00:00Z"));
      await autoSync();
      expect(espn).toHaveBeenCalledTimes(2);
    });
  });
});

describe("requests that go wrong", () => {
  it("answers in plain words", async () => {
    expect((await call("GET", "/api/nope")).status).toBe(404);
    expect((await call("GET", "/api/seasons/1999")).body.error).toBe("No such season");
    expect((await call("POST", "/api/players", { raw: "{oops" })).status).toBe(400);
  });

  it("logs a failure and keeps the details to itself", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => null);
    db.exec("ALTER TABLE players RENAME TO gone");
    expect(await call("GET", "/api/players")).toEqual({
      status: 500,
      body: { error: "Something went wrong on the server" },
    });
    expect(log).toHaveBeenCalledOnce();
    db.exec("ALTER TABLE gone RENAME TO players");
  });
});

it("serves the built page at any address, even from inside a dot folder", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-"));
  const dist = path.join(dir, ".work", "dist");
  fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
  fs.writeFileSync(path.join(dist, "index.html"), "<p>the page</p>");
  fs.writeFileSync(path.join(dist, "assets", "app-1.js"), "1");
  const { app } = createApp({ db, dist });
  const s = await new Promise((done) => {
    const started = app.listen(0, "127.0.0.1", () => done(started));
  });
  const get = (url) => fetch(`http://127.0.0.1:${s.address().port}${url}`);
  for (const url of ["/", "/any/where"]) {
    const res = await get(url);
    expect(await res.text()).toBe("<p>the page</p>");
    expect(res.headers.get("cache-control")).toBe("no-cache");
  }
  expect((await get("/assets/app-1.js")).headers.get("cache-control")).toContain("immutable");
  s.close();
  fs.rmSync(dir, { recursive: true });
});
