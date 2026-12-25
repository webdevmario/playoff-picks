# Playoff Picks

NBA playoffs bracket challenge for family and friends. Express 5 and SQLite (`node:sqlite`) API, React and Vite page, plain
JavaScript. How it's used: `README.md`. How it runs, deploys and is restored: `docs/OPERATIONS.md`.

**This repo is public.** No player names, PINs, hostnames or database contents in code, commits, PRs or this file.

## Layout

- `shared/nba.js`: teams, bracket, scoring and season status. The server and the page both import it, so a rule lives once.
- `server/app.js` builds the API over a database you pass in; `server/admin.js` is everything under `/api/admin`;
  `server/lib/sync.js` puts ESPN's results in; `server/index.js` only starts it.
- `client/src`: `App.jsx` loads seasons and saves picks, `views/` has one file per tab.

## Code standards

Rules: `~/Documents/claude/projects/code-standards/core.md`. `npm install` in the root installs `server/` and `client/` too.
`npm run format` writes the shared Prettier formatting (110 characters). `npm run validate` runs lint (Oxlint, shared rules),
formatting and the tests; it passes before every commit, and GitHub runs it plus the build on every PR.

Tests: `server/test` (the bracket rules, ESPN's answers, the API on a database in memory) and `client/test` (the page against a
pretend server). They never touch the live database or ESPN.

## Gotchas

- With no `DATA_DIR`, everything opens the **live** database, `npm run dev` included. To try things, set `DATA_DIR` to a
  scratch folder and `PORT` to another port.
- A sync needs an answer from ESPN for every day. With one missing it changes nothing and tries again in 10 minutes. Before
  2026-12-24 a missing day counted as "no games" and wiped the saved scores.
- A pick is saved half a second later, so the save carries its own year and picks. Don't read them from the screen's current
  state: the year may have changed.
- Results set by hand always win over ESPN. Clearing one also clears later results that depended on it.
- Everyone else's picks stay hidden until the deadline (`picks: null` from the API, not just hidden on the page).

## Open work

As of **2026-12-24**:

1. Two layouts are wider than the screen: the bracket and standings header at tablet width (820px, by 22 to 49px) and Admin on a
   phone (390px, by 65px). They were like that before the code standards work.
2. Before the 2027 playoffs (April): `npm run db:backup`, then Admin → New season with the 16 seeds and the deadline.
3. Idea for later, not started (2026-12-25): regular-season picks for the NBA and NFL (pick each game's winner, with a leaderboard),
   carried over from the retired Nostradamus Sports app. Its old picks are backed up; the hub's `BOARD.md` says where.

Code standards are done ([PR #2](https://github.com/webdevmario/playoff-picks/pull/2), 2026-12-24): formatting, lint, checks on
GitHub, clear messages when something fails, Express 5 and the first tests. Dependencies are up to date (2026-12-24).
