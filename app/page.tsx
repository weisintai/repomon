"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { parseGitHubRepo } from "@/lib/repomon";
import type { JobResponse, JobState, RepoAnalysisResult, SpecialPower } from "@/lib/repomon";

type UiJobState = JobState | "idle";

type Tab = "stats" | "evidence" | "powers" | "lore";

const jobFlow: Exclude<JobState, "done" | "failed">[] = [
  "queued",
  "cloning",
  "scanning",
  "scoring",
  "generating_lore",
];

const jobLabels: Record<UiJobState, string> = {
  idle: "trap empty",
  queued: "baiting repo trap",
  cloning: "lowering git cage",
  scanning: "checking code tracks",
  scoring: "measuring horns",
  generating_lore: "naming the creature",
  done: "repomon contained",
  failed: "trap sprung empty",
};

const trapSprite = String.raw`      __________________
     /                  \
    /   REPO CAGE 01    \
   /______________________\
       |  []      []  |
       |              |
       |      ?       |
       |              |
       |  []      []  |
       |______________|
          /  ||  \
         /___||___\
      awaiting capture`;

const demoRepos = [
  "vercel/next.js",
  "facebook/react",
  "expressjs/express",
  "sindresorhus/awesome",
];

function bar(value: number) {
  const filled = Math.round(value / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

export default function Home() {
  const [repoInput, setRepoInput] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<JobResponse | null>(null);
  const [status, setStatus] = useState<UiJobState>("idle");
  const [result, setResult] = useState<RepoAnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("stats");
  const [shareText, setShareText] = useState("SHARE");

  const parsedInput = useMemo(() => parseGitHubRepo(repoInput), [repoInput]);
  const displayRepo = job?.repo ?? parsedInput;
  const stats = result ? toStatRows(result) : [];
  const repomonNumber = result && displayRepo ? getRepomonNumber(`${displayRepo.owner}/${displayRepo.name}`) : null;
  const flowIndex = jobFlow.findIndex((step) => step === status);

  useEffect(() => {
    if (!jobId || status === "done" || status === "failed") {
      return;
    }

    const controller = new AbortController();
    const interval = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/jobs/${jobId}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = (await response.json()) as JobResponse | { error: string };

        if (!response.ok) {
          throw new Error("error" in body && body.error ? body.error : "Job polling failed.");
        }

        const nextJob = body as JobResponse;
        setJob(nextJob);
        setStatus(nextJob.status);

        if (nextJob.result) {
          setResult(nextJob.result);
        }

        if (nextJob.status === "failed") {
          setError(nextJob.error ?? "Analyzer failed.");
        }

        if (nextJob.status === "done" || nextJob.status === "failed") {
          window.clearInterval(interval);
        }
      } catch (pollError) {
        if (!controller.signal.aborted) {
          setStatus("failed");
          setError(pollError instanceof Error ? pollError.message : "Job polling failed.");
          window.clearInterval(interval);
        }
      }
    }, 900);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [jobId, status]);

  async function runScan(event?: FormEvent<HTMLFormElement>, nextInput = repoInput) {
    event?.preventDefault();

    const parsed = parseGitHubRepo(nextInput);
    if (!parsed) {
      setStatus("failed");
      setError("Only public GitHub repos like owner/repo or github.com/owner/repo can enter the lab.");
      return;
    }

    setRepoInput(`${parsed.owner}/${parsed.name}`);
    setJob(null);
    setJobId(null);
    setResult(null);
    setStatus("queued");
    setError("");
    setShareText("SHARE");
    setActiveTab("stats");

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ repoUrl: nextInput }),
      });
      const body = (await response.json()) as { jobId?: string; status?: JobState; error?: string };

      if (!response.ok || !body.jobId || !body.status) {
        throw new Error(body.error ?? "Could not create analysis job.");
      }

      setJobId(body.jobId);
      setStatus(body.status);
    } catch (scanError) {
      setStatus("failed");
      setError(scanError instanceof Error ? scanError.message : "Could not create analysis job.");
    }
  }

  async function copyShare() {
    if (!displayRepo) {
      return;
    }

    const text = `RepoMon captured ${result?.lore.name ?? "a specimen"}: ${displayRepo.url}`;
    await navigator.clipboard?.writeText(text);
    setShareText("COPIED");
    window.setTimeout(() => setShareText("SHARE"), 1200);
  }

  const isRunning = !["idle", "done", "failed"].includes(status);
  return (
    <main className="min-h-screen overflow-hidden bg-[var(--background)] px-4 py-5 text-[var(--foreground)] sm:px-6 lg:px-8">
      <div className="mx-auto grid w-full max-w-7xl gap-5 lg:grid-cols-[minmax(320px,0.78fr)_minmax(0,1.22fr)]">
        <section className="terminal-panel min-h-[calc(100vh-2.5rem)] p-4 sm:p-5">
          <div className="border-b border-dashed border-[var(--line)] pb-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <h1 className="max-w-[10ch] text-5xl font-black leading-[0.9] tracking-normal sm:text-7xl">
                RepoMon
              </h1>
              <Link className="sample-chip" href="/battle">
                [BATTLE CAGE]
              </Link>
            </div>
          </div>

          <form className="mt-7" onSubmit={runScan}>
            <label htmlFor="repo" className="terminal-label">
              SPECIMEN URL
            </label>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input
                id="repo"
                value={repoInput}
                onChange={(event) => setRepoInput(event.target.value)}
                placeholder="github.com/owner/repo"
                className="terminal-input"
                spellCheck={false}
              />
              <button className="terminal-button" disabled={isRunning}>
                {isRunning ? "CAPTURING..." : "CAPTURE"}
              </button>
            </div>
            {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
          </form>

          <div className="mt-5 flex flex-wrap gap-2">
            {demoRepos.map((sample) => (
              <button
                key={sample}
                className="sample-chip"
                onClick={() => runScan(undefined, sample)}
                disabled={isRunning}
                type="button"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="mt-8">
            <div className="terminal-rule">CAPTURE FLOW</div>
            <ol className="mt-4 space-y-3">
              {jobFlow.map((step) => {
                const stepIndex = jobFlow.indexOf(step);
                const complete = status === "done" || (flowIndex !== -1 && stepIndex < flowIndex);
                const active = status === step;

                return (
                  <li
                    key={step}
                    className={`scan-line ${complete ? "complete" : ""} ${active ? "active" : ""}`}
                  >
                    <span>{complete ? "OK" : active ? ">>" : "--"}</span>
                    <span>{jobLabels[step]}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          {error ? <div className="mt-8 terminal-output danger">{error}</div> : null}
        </section>

        <section className="terminal-panel min-h-[calc(100vh-2.5rem)] p-4 sm:p-5 lg:p-6">
          <div className="result-layout">
            <div>
              <div className="terminal-rule">CAPTURED SPECIMEN</div>
              <pre className="sprite mt-4" aria-label="Procedural ASCII monster sprite">
                {result?.sprite ?? trapSprite}
              </pre>
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <Meta
                  label="repo"
                  value={displayRepo ? `${displayRepo.owner}/${displayRepo.name}` : "--"}
                />
                <Meta label="files" value={result ? result.metrics.totalFiles.toLocaleString() : "--"} />
                <Meta label="LOC" value={result ? result.metrics.totalLines.toLocaleString() : "--"} />
                <Meta label="primary" value={result?.metadata.primaryLanguage ?? "--"} />
                <Meta label="class" value={result?.metadata.rarity ?? "--"} />
                <Meta label="battle hp" value={result ? result.battle.hp.toString() : "--"} />
                <Meta label="battle mp" value={result ? result.battle.mp.toString() : "--"} />
                <Meta label="power cost" value={result ? `${result.battle.powerMove.cost} MP` : "--"} />
              </div>
            </div>

            <div className="min-w-0 result-details">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="terminal-kicker">No. {repomonNumber ?? "???"}</p>
                  <h2 className="specimen-title">
                    {result ? result.lore.name : isRunning ? "Capturing..." : "No Specimen"}
                  </h2>
                </div>
                {result ? (
                  <button className="terminal-button secondary" onClick={copyShare} type="button">
                    {shareText}
                  </button>
                ) : null}
              </div>

              {result ? (
                <>
                  <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="RepoMon card sections">
                    {(["stats", "evidence", "powers", "lore"] as const).map((tab) => (
                      <button
                        key={tab}
                        className={`tab-button ${activeTab === tab ? "selected" : ""}`}
                        onClick={() => setActiveTab(tab)}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab}
                      >
                        [{tab.toUpperCase()}]
                      </button>
                    ))}
                  </div>

                  <div className="mt-5 min-h-[438px] border-t border-dashed border-[var(--line)] pt-5">
                    {activeTab === "stats" ? <StatsPanel stats={stats} /> : null}
                    {activeTab === "evidence" ? <EvidencePanel result={result} /> : null}
                    {activeTab === "powers" ? <PowersPanel result={result} /> : null}
                    {activeTab === "lore" ? <LorePanel result={result} /> : null}
                  </div>
                </>
              ) : (
                <CapturePanel status={status} repoLabel={displayRepo ? `${displayRepo.owner}/${displayRepo.name}` : null} />
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="meta-box">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function StatsPanel({
  stats,
}: {
  stats: Array<{
    label: string;
    value: number;
    hint: string;
  }>;
}) {
  if (stats.length === 0) {
    return <EmptyPanel text="No stats yet. Start an analysis job to fill the card." />;
  }

  return (
    <div className="space-y-4">
      {stats.map(({ label, value, hint }) => (
        <div key={label} className="stat-row">
          <div className="flex items-baseline justify-between gap-4">
            <span>{label}</span>
            <span>{value.toString().padStart(3, "0")}/100</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-sm">
            <code>{bar(value)}</code>
            <span>{hint}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function EvidencePanel({ result }: { result: RepoAnalysisResult | null }) {
  if (!result) {
    return <EmptyPanel text="Receipts will appear here after the static analyzers finish." />;
  }

  return (
    <div className="space-y-5">
      {result.evidence.map((group) => (
        <section key={group.category}>
          <h3 className="terminal-label">{group.category} Evidence</h3>
          <ul className="mt-2 space-y-2">
            {group.lines.map((line) => (
              <li key={line} className="evidence-line">
                <span>!</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CapturePanel({ status, repoLabel }: { status: UiJobState; repoLabel: string | null }) {
  return (
    <div className="mt-5 min-h-[438px] border-t border-dashed border-[var(--line)] pt-5">
      <div className="capture-box">
        <p className="terminal-label">TRAP MONITOR</p>
        <p className="mt-4 text-2xl leading-snug">
          {status === "idle"
            ? "Paste a public GitHub repo to bait the trap."
            : `The cage is stalking ${repoLabel ?? "the specimen"}.`}
        </p>
        <p className="mt-5 text-[var(--muted)]">
          Current operation: {jobLabels[status]}. No monster card is printed until the RepoMon is actually contained.
        </p>
      </div>
    </div>
  );
}

function LorePanel({ result }: { result: RepoAnalysisResult }) {
  const { lore, metadata } = result;
  return (
    <div className="grid gap-4">
      <Meta label="type" value={lore.type} />
      <Meta label="habitat" value={metadata.habitat} />
      <Meta label="nature" value={lore.nature} />
      <Meta label="weakness" value={metadata.weakness} />
      <Meta label="ability" value={lore.ability} />
      <Meta label="signature move" value={lore.move} />
      {metadata.loreMode === "fallback" ? (
        <div className="terminal-note">
          <span>LORE FALLBACK</span>
          <strong>{metadata.loreReason === "missing_key" ? "OPENAI_API_KEY not loaded" : "AI generation failed"}</strong>
        </div>
      ) : null}
      <div className="lore-box">
        <p>{lore.text}</p>
      </div>
    </div>
  );
}

function PowersPanel({ result }: { result: RepoAnalysisResult | null }) {
  if (!result) {
    return <EmptyPanel text="Special powers will materialize after a specimen is captured." />;
  }

  const powers = result.powers ?? [];
  if (powers.length === 0) {
    return <EmptyPanel text="This specimen was captured before the power registry existed. Run a fresh scan to mint special powers." />;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {powers.map((power) => (
        <PowerCard key={`${power.kind}:${power.name}`} power={power} />
      ))}
    </div>
  );
}

function PowerCard({ power }: { power: SpecialPower }) {
  return (
    <article className="power-card">
      <div className="terminal-label">{powerKindLabel[power.kind]}</div>
      <h3 className="mt-2 text-2xl font-black leading-none">{power.name}</h3>
      <p className="mt-3 text-[0.95rem] leading-6 text-[var(--foreground)]">{power.effect}</p>
    </article>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className="lore-box">
      <p>{text}</p>
    </div>
  );
}

function toStatRows(result: RepoAnalysisResult) {
  return [
    { label: "HP", value: result.stats.hp, hint: "repo mass" },
    { label: "ATK", value: result.stats.attack, hint: "project impact" },
    { label: "DEF", value: result.stats.defense, hint: "maintainability armor" },
    { label: "SPD", value: result.stats.speed, hint: "freshness" },
    { label: "SLOP", value: result.stats.slop, hint: "smell pressure" },
    { label: "RITUAL", value: result.stats.ritualComplexity, hint: "ceremony" },
    { label: "FORBID", value: result.stats.forbiddenKnowledge, hint: "forbidden knowledge" },
  ];
}

function getRepomonNumber(input: string) {
  let hash = 0;
  for (const char of input) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }

  return String((hash % 999) + 1).padStart(3, "0");
}

const powerKindLabel: Record<SpecialPower["kind"], string> = {
  passive: "Passive Ability",
  signature: "Signature Move",
  field: "Field Power",
  burst: "Burst Move",
};
