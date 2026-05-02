"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { simulateBattle, type BattleSimulation } from "@/lib/battle";
import type { RepomonRosterEntry } from "@/lib/repomon";

type LoadState = "loading" | "ready" | "failed";

export default function BattlePage() {
  const [roster, setRoster] = useState<RepomonRosterEntry[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [battle, setBattle] = useState<BattleSimulation | null>(null);

  const left = useMemo(() => roster.find((entry) => entry.jobId === leftId) ?? null, [roster, leftId]);
  const right = useMemo(() => roster.find((entry) => entry.jobId === rightId) ?? null, [roster, rightId]);
  const winner = battle ? roster.find((entry) => entry.jobId === battle.winnerJobId) ?? null : null;

  useEffect(() => {
    void loadRoster();
  }, []);

  async function loadRoster() {
    setLoadState("loading");
    setError("");

    try {
      const response = await fetch("/api/jobs?limit=30", {
        cache: "no-store",
      });
      const body = (await response.json()) as { jobs?: RepomonRosterEntry[]; error?: string };

      if (!response.ok || !Array.isArray(body.jobs)) {
        throw new Error(body.error ?? "Could not load the battle roster.");
      }

      const jobs = body.jobs;
      setRoster(jobs);
      setLoadState("ready");
      setBattle(null);

      const [first, second] = jobs;
      setLeftId((current) => (jobs.some((entry) => entry.jobId === current) ? current : first?.jobId ?? ""));
      setRightId((current) => {
        if (jobs.some((entry) => entry.jobId === current && current !== first?.jobId)) {
          return current;
        }
        return second?.jobId ?? first?.jobId ?? "";
      });
    } catch (loadError) {
      setLoadState("failed");
      setError(loadError instanceof Error ? loadError.message : "Could not load the battle roster.");
    }
  }

  function startBattle() {
    if (!left || !right) {
      setError("Choose two captured RepoMons before starting the cage match.");
      return;
    }

    if (left.jobId === right.jobId) {
      setError("A RepoMon cannot fight its own shadow. Pick two different specimens.");
      return;
    }

    setError("");
    setBattle(simulateBattle(left, right));
  }

  function swapSides() {
    setBattle(null);
    setLeftId(rightId);
    setRightId(leftId);
  }

  const enoughRoster = roster.length >= 2;

  return (
    <main className="min-h-screen overflow-hidden bg-[var(--background)] px-4 py-5 text-[var(--foreground)] sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
        <section className="terminal-panel p-4 sm:p-5">
          <div className="nav-row">
            <div>
              <p className="terminal-kicker">Arena Mode</p>
              <h1 className="text-4xl font-black leading-none sm:text-6xl">RepoMon Battle Cage</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link className="sample-chip" href="/">
                [CAPTURE LAB]
              </Link>
              <button className="sample-chip" onClick={loadRoster} type="button">
                [REFRESH ROSTER]
              </button>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-[var(--muted)]">
            Autoplay first: select two captured RepoMons and let the cage simulate HP, MP, basic strikes, and signature
            power moves.
          </p>
        </section>

        <section className="terminal-panel p-4 sm:p-5">
          <div className="terminal-rule">Select Fighters</div>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <SelectPanel
              entries={roster}
              label="Left Corner"
              selectedId={leftId}
              onChange={setLeftId}
              disabled={loadState !== "ready" || roster.length === 0}
            />
            <SelectPanel
              entries={roster}
              label="Right Corner"
              selectedId={rightId}
              onChange={setRightId}
              disabled={loadState !== "ready" || roster.length === 0}
            />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button className="terminal-button" disabled={!enoughRoster || !left || !right} onClick={startBattle} type="button">
              AUTO BATTLE
            </button>
            <button className="terminal-button secondary" disabled={!enoughRoster} onClick={swapSides} type="button">
              SWAP SIDES
            </button>
          </div>

          {loadState === "loading" ? <div className="mt-5 terminal-output">Loading captured specimens...</div> : null}
          {error ? <div className="mt-5 terminal-output danger">{error}</div> : null}
          {loadState === "ready" && !enoughRoster ? (
            <div className="mt-5 terminal-output">
              Capture at least two RepoMons in the <Link href="/">lab</Link> before opening the battle cage.
            </div>
          ) : null}
        </section>

        <section className="terminal-panel p-4 sm:p-5">
          <div className="terminal-rule">Fighters</div>
          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            <RosterCard entry={left} corner="Left Corner" />
            <RosterCard entry={right} corner="Right Corner" />
          </div>
        </section>

        <section className="terminal-panel p-4 sm:p-5">
          <div className="terminal-rule">Arena Log</div>
          {battle && left && right ? (
            <BattleLog battle={battle} left={left} right={right} winnerName={winner?.result.lore.name ?? null} />
          ) : (
            <div className="capture-box mt-5">
              <p className="terminal-label">Battle Standby</p>
              <p className="mt-4 text-2xl leading-snug">
                {enoughRoster
                  ? "Select two fighters and launch autoplay."
                  : "The arena is empty until at least two RepoMons are captured."}
              </p>
              <p className="mt-5 text-[var(--muted)]">
                The first version runs automatically so the battle engine can stabilize before manual turn controls
                arrive.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SelectPanel({
  entries,
  label,
  selectedId,
  onChange,
  disabled,
}: {
  entries: RepomonRosterEntry[];
  label: string;
  selectedId: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div>
      <label className="terminal-label" htmlFor={label}>
        {label}
      </label>
      <select
        id={label}
        className="battle-select mt-2"
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        value={selectedId}
      >
        <option value="">Select RepoMon</option>
        {entries.map((entry) => (
          <option key={entry.jobId} value={entry.jobId}>
            {entry.result.lore.name} [{entry.repo.owner}/{entry.repo.name}]
          </option>
        ))}
      </select>
    </div>
  );
}

function RosterCard({ entry, corner }: { entry: RepomonRosterEntry | null; corner: string }) {
  if (!entry) {
    return (
      <div className="battle-card">
        <p className="terminal-label">{corner}</p>
        <p className="mt-4 text-[var(--muted)]">No fighter selected.</p>
      </div>
    );
  }

  return (
    <article className="battle-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="terminal-label">{corner}</p>
          <h2 className="mt-2 text-3xl font-black leading-none">{entry.result.lore.name}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {entry.repo.owner}/{entry.repo.name}
          </p>
        </div>
        <div className="terminal-kicker">#{entry.jobId.slice(0, 6)}</div>
      </div>

      <div className="battle-card-layout mt-4">
        <div className="battle-sprite-wrap">
          <pre className="battle-sprite">{entry.result.sprite}</pre>
        </div>

        <div className="battle-card-details">
          <div className="battle-stat-grid">
            <BattleMeta label="HP" value={entry.result.battle.hp.toString()} />
            <BattleMeta label="MP" value={entry.result.battle.mp.toString()} />
            <BattleMeta label="ATK" value={entry.result.stats.attack.toString()} />
            <BattleMeta label="DEF" value={entry.result.stats.defense.toString()} />
            <BattleMeta label="SPD" value={entry.result.stats.speed.toString()} />
            <BattleMeta label="Class" value={entry.result.metadata.rarity} />
          </div>

          <div className="mt-4 grid gap-3 xl:grid-cols-2">
            <MoveCard
              cost={entry.result.battle.basicMove.cost}
              moveName={entry.result.battle.basicMove.name}
              movePower={entry.result.battle.basicMove.power}
              summary={entry.result.battle.basicMove.summary}
            />
            <MoveCard
              cost={entry.result.battle.powerMove.cost}
              moveName={entry.result.battle.powerMove.name}
              movePower={entry.result.battle.powerMove.power}
              summary={entry.result.battle.powerMove.summary}
            />
          </div>
        </div>
      </div>
    </article>
  );
}

function MoveCard({
  moveName,
  cost,
  movePower,
  summary,
}: {
  moveName: string;
  cost: number;
  movePower: number;
  summary: string;
}) {
  return (
    <div className="meta-box">
      <span>{cost === 0 ? "Basic Move" : `Power Move · ${cost} MP`}</span>
      <strong>{moveName}</strong>
      <p className="mt-2 text-sm text-[var(--muted)]">Power {movePower}</p>
      <p className="mt-2 text-sm leading-6">{summary}</p>
    </div>
  );
}

function BattleLog({
  battle,
  left,
  right,
  winnerName,
}: {
  battle: BattleSimulation;
  left: RepomonRosterEntry;
  right: RepomonRosterEntry;
  winnerName: string | null;
}) {
  const leftFinal = battle.finalState[left.jobId];
  const rightFinal = battle.finalState[right.jobId];

  return (
    <div className="mt-5 space-y-5">
      <div className="arena-scoreboard">
        <FighterMeter entry={left} hp={leftFinal.hp} mp={leftFinal.mp} maxHp={leftFinal.maxHp} maxMp={leftFinal.maxMp} />
        <div className="arena-versus">VS</div>
        <FighterMeter
          entry={right}
          hp={rightFinal.hp}
          mp={rightFinal.mp}
          maxHp={rightFinal.maxHp}
          maxMp={rightFinal.maxMp}
        />
      </div>

      <div className="terminal-note">
        <span>Battle Result</span>
        <strong>{winnerName ? `${winnerName} wins the cage match.` : "Winner unresolved."}</strong>
      </div>

      <div className="battle-log">
        {battle.rounds.map((round) => (
          <section key={round.round} className="battle-round">
            <h3 className="terminal-label">Round {round.round}</h3>
            <ul className="mt-3 space-y-3">
              {round.actions.map((action, index) => (
                <li key={`${round.round}:${index}`} className="battle-log-line">
                  <strong>
                    {action.actorName} used {action.move.name}
                  </strong>
                  <span>
                    hit {action.targetName} for {action.damage} damage. {action.targetName} HP {action.targetHpAfter}.{" "}
                    {action.actorName} MP {action.actorMpAfter}.
                  </span>
                  <span className="text-[var(--muted)]">{action.note}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function FighterMeter({
  entry,
  hp,
  mp,
  maxHp,
  maxMp,
}: {
  entry: RepomonRosterEntry;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
}) {
  return (
    <div className="battle-meter-card">
      <p className="terminal-label">{entry.result.lore.name}</p>
      <Meter label="HP" value={hp} max={maxHp} />
      <Meter label="MP" value={mp} max={maxMp} tone="mana" />
    </div>
  );
}

function Meter({
  label,
  value,
  max,
  tone = "health",
}: {
  label: string;
  value: number;
  max: number;
  tone?: "health" | "mana";
}) {
  const width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
  return (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between text-sm">
        <span>{label}</span>
        <span>
          {value}/{max}
        </span>
      </div>
      <div className="battle-meter-track">
        <div className={`battle-meter-fill ${tone === "mana" ? "mana" : ""}`} style={{ width }} />
      </div>
    </div>
  );
}

function BattleMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="meta-box">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
