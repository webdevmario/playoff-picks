import React, { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Shield, KeyRound, Trash2 } from "lucide-react";
import { TEAMS, MATCHUPS, ROUNDS, teamsFor, validateSeeds } from "@shared/nba.js";
import { api, downloadExport } from "../lib/api.js";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  TeamLogo,
  cx,
  inputClass,
  useUi,
} from "../components/ui.jsx";
import { fmtAgo, fmtDateTime, fromLocalInput, toLocalInput } from "../lib/util.js";

const SeedPicker = ({ seeds, onChange }) => (
  <div className="grid gap-4 sm:grid-cols-2">
    {[
      ["E", "East"],
      ["W", "West"],
    ].map(([conf, label]) => {
      const teams = Object.values(TEAMS).filter((t) => t.conf === conf);
      return (
        <div key={conf} className="space-y-1.5">
          <div className="text-xs font-semibold text-muted">{label}</div>
          {Array.from({ length: 8 }, (_, i) => {
            const value = seeds[conf][i] || "";
            const taken = new Set(seeds[conf].filter((x, j) => x && j !== i));
            return (
              <div key={i} className="flex items-center gap-2">
                <span className="tabular w-5 text-right text-xs text-faint">{i + 1}</span>
                <TeamLogo team={value} size={22} />
                <select
                  aria-label={`${label} seed ${i + 1}`}
                  value={value}
                  onChange={(e) => {
                    const next = [...seeds[conf]];
                    next[i] = e.target.value;
                    onChange({ ...seeds, [conf]: next });
                  }}
                  className={cx(inputClass, "h-9!")}
                >
                  <option value="">Select team</option>
                  {teams.map((t) => (
                    <option key={t.abbr} value={t.abbr} disabled={taken.has(t.abbr)}>
                      {t.city} {t.name}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      );
    })}
  </div>
);

const emptySeeds = () => ({ E: Array(8).fill(""), W: Array(8).fill("") });

const SeasonSetup = ({ seasons, season, reloadAll }) => {
  const { toast, confirm } = useUi();
  const latest = seasons[0]?.year;
  const [mode, setMode] = useState(season ? "edit" : "new");
  const [year, setYear] = useState((latest || new Date().getFullYear() - 1) + 1);
  const [seeds, setSeeds] = useState(
    season?.bracket?.seeds ? structuredClone(season.bracket.seeds) : emptySeeds(),
  );
  const [lockAt, setLockAt] = useState(toLocalInput(season?.lockAt));
  const [busy, setBusy] = useState(false);
  const hasEntries = season?.entries?.some((e) => e.pickCount > 0);

  const switchMode = (m) => {
    setMode(m);
    if (m === "new") {
      setSeeds(emptySeeds());
      setLockAt("");
    } else {
      setSeeds(structuredClone(season.bracket.seeds));
      setLockAt(toLocalInput(season.lockAt));
    }
  };

  const seedError = validateSeeds(seeds);

  const save = async () => {
    setBusy(true);
    try {
      if (mode === "new") {
        await api.admin.createSeason({ year: Number(year), seeds, lockAt: fromLocalInput(lockAt) });
        toast(`${year} season created`);
        await reloadAll(Number(year));
      } else {
        const seedsChanged = JSON.stringify(seeds) !== JSON.stringify(season.bracket.seeds);
        if (
          seedsChanged &&
          hasEntries &&
          !(await confirm({
            title: "Change seeds?",
            confirmLabel: "Change seeds",
            danger: true,
            message: "Picks that no longer fit the new matchups will be cleared from everyone's bracket.",
          }))
        ) {
          setBusy(false);
          return;
        }
        await api.admin.updateSeason(season.year, {
          lockAt: fromLocalInput(lockAt),
          ...(seedsChanged ? { seeds } : {}),
        });
        toast("Season saved");
        await reloadAll(season.year);
      }
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={mode === "new" ? "Start a new season" : `${season.year} season`}
        subtitle={
          mode === "new" ? "Enter the 16 playoff seeds once the play-in is done." : "Seeds and pick deadline"
        }
        action={
          season && (
            <Button size="sm" variant="ghost" onClick={() => switchMode(mode === "new" ? "edit" : "new")}>
              {mode === "new" ? `Edit ${season.year}` : "New season"}
            </Button>
          )
        }
      />
      <div className="space-y-4 px-4 pb-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {mode === "new" && (
            <Field label="Playoff year">
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className={inputClass}
              />
            </Field>
          )}
          <Field
            label="Picks lock at"
            hint="Usually tip-off of the first playoff game. Brackets stay hidden until then."
          >
            <input
              type="datetime-local"
              value={lockAt}
              onChange={(e) => setLockAt(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <SeedPicker seeds={seeds} onChange={setSeeds} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">
            {seedError ||
              (lockAt ? `Locks ${fmtDateTime(fromLocalInput(lockAt))}` : "No deadline set: picks stay open")}
          </span>
          <Button onClick={save} disabled={busy || !!seedError}>
            {mode === "new" ? "Create season" : "Save"}
          </Button>
        </div>
      </div>
    </Card>
  );
};

const ResultsEditor = ({ season, reload }) => {
  const { toast } = useUi();
  const [busy, setBusy] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const set = async (id, winner) => {
    setBusy(id);
    try {
      await api.admin.setResult(season.year, id, winner);
      await reload();
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(null);
    }
  };
  const sync = async () => {
    setSyncing(true);
    try {
      const r = await api.admin.sync(season.year);
      await reload();
      toast(r.updated ? `Updated ${r.updated} series from ESPN` : "Already up to date");
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Results"
        subtitle={`ESPN fills these in automatically. A result you set by hand wins over ESPN. Last sync ${fmtAgo(season.syncedAt)}.`}
        action={
          <Button size="sm" variant="secondary" onClick={sync} disabled={syncing}>
            <RefreshCw size={14} className={syncing ? "animate-spin" : ""} /> Sync ESPN
          </Button>
        }
      />
      <div className="space-y-4 px-4 pb-4">
        {ROUNDS.map((r) => (
          <div key={r.round}>
            <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">
              {r.label}
            </div>
            <div className="divide-y divide-line rounded-lg border border-line">
              {MATCHUPS.filter((m) => m.round === r.round).map((m) => {
                const [a, b] = teamsFor(m.id, season.bracket, season.results);
                const winner = season.results[m.id];
                const source = season.resultSources?.[m.id];
                return (
                  <div key={m.id} className="flex items-center gap-2 px-3 py-2">
                    <span className="w-14 text-xs text-faint">{m.id}</span>
                    {a && b ? (
                      <div className="flex flex-1 flex-wrap items-center gap-1.5">
                        {[a, b].map((t) => (
                          <button
                            key={t}
                            disabled={busy === m.id}
                            onClick={() => set(m.id, winner === t ? null : t)}
                            className={cx(
                              "flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors",
                              winner === t
                                ? "border-good bg-good/10 text-good"
                                : "border-line text-muted hover:bg-surface2 hover:text-ink",
                            )}
                          >
                            <TeamLogo team={t} size={16} /> {t}
                          </button>
                        ))}
                        {winner && <Badge>{source === "manual" ? "Set by hand" : "ESPN"}</Badge>}
                      </div>
                    ) : (
                      <span className="flex-1 text-xs text-faint">Waiting on earlier round</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

const PlayersAdmin = ({ me }) => {
  const { toast, confirm } = useUi();
  const [players, setPlayers] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const load = useCallback(
    () =>
      api.admin
        .players()
        .then((list) => {
          setPlayers(list);
          setLoadError(null);
        })
        .catch((e) => setLoadError(e.message)),
    [],
  );
  useEffect(() => void load(), [load]);

  const act = async (fn, msg) => {
    try {
      await fn();
      toast(msg);
      await load();
    } catch (e) {
      toast(e.message, "bad");
    }
  };

  return (
    <Card>
      <CardHeader
        title="Players"
        subtitle="Reset a forgotten PIN: they'll choose a new one next time they sign in."
      />
      <div className="divide-y divide-line border-t border-line">
        {loadError && (
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-bad" role="alert">
              The player list didn't load. {loadError}.
            </p>
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
        {players.map((p) => (
          <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
            <Avatar player={p} size={32} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{p.name}</span>
                {p.isAdmin && <Badge tone="accent">Admin</Badge>}
                {!p.hasPin && <Badge>No PIN yet</Badge>}
              </div>
              <div className="text-xs text-muted">Last seen {fmtAgo(p.lastSeenAt)}</div>
            </div>
            <div className="flex items-center gap-1">
              {p.id !== me.id && (
                <Button
                  size="sm"
                  variant="ghost"
                  title={p.isAdmin ? "Remove admin" : "Make admin"}
                  onClick={() =>
                    act(
                      () => api.admin.updatePlayer(p.id, { isAdmin: !p.isAdmin }),
                      p.isAdmin ? `${p.name} is no longer an admin` : `${p.name} is now an admin`,
                    )
                  }
                >
                  <Shield size={14} />
                </Button>
              )}
              {p.hasPin && (
                <Button
                  size="sm"
                  variant="ghost"
                  title="Reset PIN"
                  onClick={async () => {
                    if (
                      await confirm({
                        title: `Reset ${p.name}'s PIN?`,
                        message: "They'll be signed out everywhere and pick a new PIN next time.",
                        confirmLabel: "Reset PIN",
                      })
                    )
                      await act(() => api.admin.resetPin(p.id), "PIN reset");
                  }}
                >
                  <KeyRound size={14} />
                </Button>
              )}
              {p.id !== me.id && (
                <Button
                  size="sm"
                  variant="ghost"
                  title="Remove player"
                  onClick={async () => {
                    if (
                      await confirm({
                        title: `Remove ${p.name}?`,
                        message: "This deletes their brackets in every season. It can't be undone.",
                        confirmLabel: "Remove",
                        danger: true,
                      })
                    )
                      await act(() => api.admin.removePlayer(p.id), `${p.name} removed`);
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

const DataCard = () => {
  const { toast } = useUi();
  const [info, setInfo] = useState(null);
  useEffect(() => {
    api.admin
      .info()
      .then(setInfo)
      .catch(() => null); // only the line saying where the file is
  }, []);
  return (
    <Card>
      <CardHeader title="Data" subtitle="Every season's brackets and results." />
      <div className="space-y-3 px-4 pb-4">
        {info && (
          <div className="text-xs break-all text-muted">
            Stored in <code className="text-ink">{info.dbPath}</code>
          </div>
        )}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => downloadExport().catch((e) => toast(e.message, "bad"))}
        >
          <Download size={14} /> Export JSON
        </Button>
      </div>
    </Card>
  );
};

export default function AdminView({ me, season, seasons, reload, reloadAll }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {/* The key starts the form afresh for another season, but not on every refresh */}
        <SeasonSetup key={season?.year ?? "none"} seasons={seasons} season={season} reloadAll={reloadAll} />
        {season?.bracket && <ResultsEditor season={season} reload={reload} />}
      </div>
      <div className="space-y-4">
        <PlayersAdmin me={me} />
        <DataCard />
      </div>
    </div>
  );
}
