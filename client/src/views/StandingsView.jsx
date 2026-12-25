import React from "react";
import { ChevronRight, Users, Check } from "lucide-react";
import { TEAMS, TOTAL_PICKS, ROUNDS, MAX_POINTS, scoreEntry } from "@shared/nba.js";
import { Avatar, Badge, Card, CardHeader, EmptyState, TeamLogo, cx } from "../components/ui.jsx";
import { fmtAgo, fmtDateTime, go, useNow } from "../lib/util.js";

const RankCell = ({ rank }) => (
  <span
    className={cx(
      "tabular inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
      rank === 1
        ? "bg-warn text-black"
        : rank === 2
          ? "bg-faint/40 text-ink"
          : rank === 3
            ? "bg-accent/20 text-accent"
            : "text-muted",
    )}
  >
    {rank}
  </span>
);

export default function StandingsView({ season, me }) {
  const now = useNow(60000);
  const revealed = season.status !== "open";
  const rows = season.entries
    .map((e) => ({
      ...e,
      ...(e.picks
        ? scoreEntry(season.bracket, e.picks, season.results)
        : { points: 0, correct: 0, decided: 0, maxPoints: 0 }),
    }))
    .sort((a, b) =>
      revealed
        ? b.points - a.points || b.maxPoints - a.maxPoints || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name),
    );
  // Ties share a rank.
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1;
  });

  const champCounts = {};
  if (revealed)
    for (const r of rows)
      if (r.picks?.FINALS) champCounts[r.picks.FINALS] = (champCounts[r.picks.FINALS] || 0) + 1;
  const champList = Object.entries(champCounts).sort((a, b) => b[1] - a[1]);

  const openRow = (r) =>
    r.picks
      ? go({ year: season.year, tab: "bracket", playerId: r.playerId === me.id ? null : r.playerId })
      : null;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader
          title="Standings"
          subtitle={
            revealed
              ? `${rows.length} ${rows.length === 1 ? "bracket" : "brackets"} · ${Object.keys(season.results).length} of 15 series decided`
              : `Brackets are hidden until picks lock${season.lockAt ? ` ${fmtDateTime(season.lockAt)}` : ""}`
          }
        />
        {rows.length === 0 ? (
          <EmptyState icon={Users} title="No brackets yet">
            Be the first to fill one out.
          </EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-[11px] tracking-wider text-muted uppercase">
                {revealed && <th className="w-12 py-2 pl-4 text-left font-semibold">#</th>}
                <th className={cx("py-2 text-left font-semibold", !revealed && "pl-4")}>Player</th>
                {revealed ? (
                  <>
                    <th className="py-2 text-left font-semibold">Champ</th>
                    <th className="hidden py-2 text-right font-semibold sm:table-cell">Correct</th>
                    <th
                      className="hidden py-2 text-right font-semibold sm:table-cell"
                      title="Points still possible"
                    >
                      Max
                    </th>
                    <th className="py-2 pr-2 text-right font-semibold">Pts</th>
                  </>
                ) : (
                  <>
                    <th className="py-2 text-left font-semibold">Picks</th>
                    <th className="hidden py-2 pr-2 text-right font-semibold sm:table-cell">Updated</th>
                  </>
                )}
                <th className="w-8">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isMe = r.playerId === me.id;
                const clickable = !!r.picks;
                return (
                  <tr
                    key={r.playerId}
                    onClick={() => openRow(r)}
                    className={cx(
                      "border-b border-line last:border-0",
                      isMe && "bg-accent/5",
                      clickable && "cursor-pointer hover:bg-surface2",
                    )}
                  >
                    {revealed && (
                      <td className="py-2.5 pl-4">
                        <RankCell rank={r.rank} />
                      </td>
                    )}
                    <td className={cx("py-2.5", !revealed && "pl-4")}>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar player={{ name: r.name, favTeam: r.favTeam }} size={28} />
                        {clickable ? (
                          <button className="truncate font-semibold" onClick={() => openRow(r)}>
                            {r.name}
                          </button>
                        ) : (
                          <span className="truncate font-semibold">{r.name}</span>
                        )}
                        {isMe && <Badge tone="accent">You</Badge>}
                      </div>
                    </td>
                    {revealed ? (
                      <>
                        <td className="py-2.5">
                          {r.picks?.FINALS ? (
                            <TeamLogo
                              team={r.picks.FINALS}
                              size={24}
                              className={
                                season.results.FINALS && season.results.FINALS !== r.picks.FINALS
                                  ? "opacity-40 grayscale"
                                  : ""
                              }
                            />
                          ) : (
                            <span className="text-faint">–</span>
                          )}
                        </td>
                        <td className="tabular hidden py-2.5 text-right text-muted sm:table-cell">
                          {r.correct}/{r.decided}
                        </td>
                        <td className="tabular hidden py-2.5 text-right text-muted sm:table-cell">
                          {r.maxPoints}
                        </td>
                        <td className="py-2.5 pr-2 text-right">
                          <span className="tabular font-display text-xl font-bold">{r.points}</span>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5">
                          {r.pickCount === TOTAL_PICKS ? (
                            <Badge tone="good">
                              <Check size={11} /> Complete
                            </Badge>
                          ) : (
                            <span className="tabular text-muted">
                              {r.pickCount}/{TOTAL_PICKS}
                            </span>
                          )}
                        </td>
                        <td className="hidden py-2.5 pr-2 text-right text-xs text-muted sm:table-cell">
                          {fmtAgo(r.updatedAt, now)}
                        </td>
                      </>
                    )}
                    <td className="pr-3 text-right">
                      {clickable && <ChevronRight size={16} className="inline text-faint" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <div className="space-y-4">
        {revealed && champList.length > 0 && (
          <Card>
            <CardHeader title="Champion picks" subtitle="Who the group has winning it all" />
            <div className="space-y-2.5 px-4 pb-4">
              {champList.map(([team, n]) => (
                <div key={team} className="flex items-center gap-2.5">
                  <TeamLogo team={team} size={24} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold">{TEAMS[team].name}</span>
                      <span className="tabular text-muted">
                        {n} of {rows.length}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(n / rows.length) * 100}%`, backgroundColor: TEAMS[team].color }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
        <Card>
          <CardHeader title="Scoring" subtitle="Points double each round" />
          <dl className="space-y-1.5 px-4 pb-4 text-sm">
            {ROUNDS.map((r) => (
              <div key={r.round} className="flex justify-between">
                <dt className="text-muted">{r.label}</dt>
                <dd className="tabular font-semibold">
                  {r.points} {r.points === 1 ? "pt" : "pts"}
                </dd>
              </div>
            ))}
            <div className="mt-2 flex justify-between border-t border-line pt-2">
              <dt className="font-semibold">Perfect bracket</dt>
              <dd className="tabular font-bold text-accent">{MAX_POINTS} pts</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
