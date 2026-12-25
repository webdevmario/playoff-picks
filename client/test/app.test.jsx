import React from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../src/App.jsx";
import { ErrorScreen } from "../src/components/ErrorScreen.jsx";
import { fmtAgo, fmtCountdown, fromLocalInput, ordinal, toLocalInput } from "../src/lib/util.js";
import { BRACKET, CHALK } from "../../server/test/seeds.js";

// A pretend server. `broken` maps "METHOD /path" to a status (0: no answer at all).
let me, players, seasons, broken, sent, held;
const entry = (player, picks) => ({
  playerId: player.id,
  name: player.name,
  favTeam: null,
  pickCount: Object.keys(picks).length,
  updatedAt: 1,
  picks,
});
const season = (year, extra = {}) => ({
  year,
  status: "open",
  bracket: BRACKET,
  lockAt: null,
  results: {},
  resultSources: {},
  series: {},
  syncedAt: null,
  entries: [],
  ...extra,
});
const answer = async (url, { method = "GET", body } = {}) => {
  const key = `${method} ${url}`;
  if (key in broken) {
    if (!broken[key]) throw new TypeError("Failed to fetch");
    return Response.json({ error: "It broke" }, { status: broken[key] });
  }
  if (body) sent.push([key, JSON.parse(body)]);
  if (held[key]) await held[key];
  if (key === "GET /api/me") return Response.json(me);
  if (key === "GET /api/players") return Response.json(players);
  if (key === "POST /api/session") return Response.json({ token: "t", player: me });
  if (key === "GET /api/seasons") return Response.json(Object.values(seasons).toReversed());
  if (key === "GET /api/admin/players") return Response.json(players);
  if (key === "GET /api/admin/info") return Response.json({ dbPath: "/tmp/x.db" });
  const year = /^GET \/api\/seasons\/(\d+)$/.exec(key)?.[1];
  if (year)
    return seasons[year] ? Response.json(seasons[year]) : Response.json({ error: "No" }, { status: 404 });
  return Response.json({ ok: true });
};
const ann = { id: "A", name: "Ann", favTeam: null, isAdmin: true, hasPin: true };
const bo = { id: "B", name: "Bo", favTeam: null, isAdmin: false, hasPin: true };

let user;
beforeEach(() => {
  me = ann;
  players = [ann, bo];
  seasons = { 2025: season(2025), 2026: season(2026) };
  broken = {};
  sent = [];
  held = {};
  user = userEvent.setup();
  window.location.hash = "";
  localStorage.setItem("pp.session", "t");
  vi.stubGlobal("fetch", vi.fn(answer));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const go = (hash) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
const team = async (name) => (await screen.findAllByRole("button", { name }))[0];

it("signs in with a name and a PIN, once", async () => {
  localStorage.clear();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: /Bo/ }));
  await user.keyboard("12345");
  await screen.findByText("My bracket");
  expect(sent).toEqual([["POST /api/session", { playerId: "B", pin: "1234" }]]);
});

it("offers another try when the players don't load", async () => {
  localStorage.clear();
  broken["GET /api/players"] = 500;
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toBe("It broke");
  broken = {};
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: /Bo/ });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("saves picks after a short pause, all in one go", async () => {
  render(<App />);
  await user.click(await team(/Boston\s*Celtics/));
  await user.click(await team(/Cleveland\s*Cavaliers/));
  await screen.findByText("All changes saved");
  expect(sent).toEqual([["PUT /api/seasons/2026/picks", { picks: { E1: "BOS", E2: "CLE" } }]]);
});

it("saves a pick to its own season when the year changes right after", async () => {
  seasons[2025].entries = [entry(ann, CHALK)];
  render(<App />);
  await user.click(await team(/Boston\s*Celtics/));
  await go("#/2025/bracket");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual(["PUT /api/seasons/2026/picks", { picks: { E1: "BOS" } }]);
});

it("ignores a late answer about the year before", async () => {
  let release;
  held["GET /api/seasons/2026"] = new Promise((done) => (release = done));
  seasons[2025] = season(2025, { status: "final", results: CHALK });
  render(<App />);
  await screen.findByRole("combobox", { name: "Season" });
  await go("#/2025/bracket");
  await screen.findByText("Picks are locked");
  await act(async () => release());
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.getByText("Picks are locked")).toBeTruthy();
});

it("says when a pick wasn't saved, and asks to sign in again if the session ended", async () => {
  broken["PUT /api/seasons/2026/picks"] = 500;
  render(<App />);
  await user.click(await team(/Boston\s*Celtics/));
  await screen.findByText(/Couldn't save/);
  broken["PUT /api/seasons/2026/picks"] = 401;
  await user.click(await team(/Cleveland\s*Cavaliers/));
  await screen.findByText("Who's picking?");
  expect(localStorage.getItem("pp.session")).toBeNull();
});

it("says when a season doesn't load, and tries again", async () => {
  broken["GET /api/seasons/2026"] = 500;
  render(<App />);
  await screen.findByText("This season didn't load");
  broken = {};
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("My bracket");
});

it("goes to the newest season when the address names one that isn't there", async () => {
  window.location.hash = "#/1999/standings";
  render(<App />);
  await screen.findByText("No brackets yet");
  expect(window.location.hash).toBe("#//standings");
});

it("opens a player's bracket from the standings with the keyboard", async () => {
  seasons[2026] = season(2026, { status: "live", results: { E1: "BOS" } });
  seasons[2026].entries = [entry(ann, {}), entry(bo, CHALK)];
  window.location.hash = "#/2026/standings";
  render(<App />);
  const rows = within(await screen.findByRole("table")).getAllByRole("row");
  expect(rows[1].textContent).toContain("Bo"); // 1 point, so first
  within(rows[1]).getByRole("button", { name: "Bo" }).focus();
  await user.keyboard("{Enter}");
  await screen.findByText("Bo's bracket");
});

it("starts the season form afresh for another year, and keeps typing through a refresh", async () => {
  window.location.hash = "#/2026/admin";
  render(<App />);
  const first = () => screen.getByRole("combobox", { name: "East seed 1" });
  await screen.findByText("2026 season");
  await user.selectOptions(first(), "CHI");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(first().value).toBe("CHI");
  await go("#/2025/admin");
  await screen.findByText("2025 season");
  expect(first().value).toBe("BOS");
});

it("says when the player list doesn't load", async () => {
  broken["GET /api/admin/players"] = 500;
  window.location.hash = "#/2026/admin";
  render(<App />);
  expect((await screen.findByRole("alert")).textContent).toContain("The player list didn't load");
});

it("shows a way back when the page breaks", () => {
  vi.spyOn(console, "error").mockImplementation(() => null);
  window.addEventListener("error", (e) => e.preventDefault(), { signal: AbortSignal.timeout(500) });
  const Broken = () => {
    throw new Error("no");
  };
  render(
    <ErrorScreen>
      <Broken />
    </ErrorScreen>,
  );
  expect(screen.getByRole("button", { name: "Open it again" })).toBeTruthy();
});

it("writes times and places the way people say them", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 112].map(ordinal).join(" ")).toBe(
    "1st 2nd 3rd 4th 11th 12th 13th 21st 112th",
  );
  expect([0, 59 * 60_000, 90 * 60_000, 25 * 3600_000].map(fmtCountdown)).toEqual([
    "now",
    "59m",
    "1h 30m",
    "1d 1h",
  ]);
  expect(fmtAgo(null)).toBe("never");
  expect(fmtAgo(1, 7200_001)).toBe("2 hr ago");
  const at = new Date(2026, 3, 18, 13, 5).getTime();
  expect(toLocalInput(at)).toBe("2026-04-18T13:05");
  expect(fromLocalInput(toLocalInput(at))).toBe(at);
});
