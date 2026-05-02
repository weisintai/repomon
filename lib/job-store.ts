import "server-only";

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  BattleProfile,
  JobResponse,
  JobState,
  MonsterArchetype,
  ParsedRepo,
  RepomonRosterEntry,
  RepoAnalysisResult,
  SpecialPower,
} from "./repomon";

type InternalJob = JobResponse & {
  createdAt: number;
};

const maxOutputBytes = 16_000_000;
const jobTimeoutMs = 180_000;
const persistedJobsPath =
  process.env.REPOMON_JOBS_PATH ??
  path.join("data", "repomon-jobs.json");

const store = globalThis as typeof globalThis & {
  __repomonJobs?: Map<string, InternalJob>;
  __repomonPersistPromise?: Promise<void>;
  __repomonPersistQueued?: boolean;
};

const jobs = store.__repomonJobs ?? loadPersistedJobs();
store.__repomonJobs = jobs;
store.__repomonPersistPromise ??= Promise.resolve();
store.__repomonPersistQueued ??= false;
pruneOldJobs();
pruneAllSupersededRepoJobs();

export function createAnalysisJob(repo: ParsedRepo) {
  pruneOldJobs();

  const reusableJob = findReusableJob(repo.url);
  if (reusableJob) {
    return serializeJob(reusableJob);
  }

  const activeJob = findActiveJob(repo.url);
  if (activeJob) {
    return serializeJob(activeJob);
  }

  const id = crypto.randomUUID();
  const job: InternalJob = {
    jobId: id,
    status: "queued",
    repo: {
      owner: repo.owner,
      name: repo.name,
      url: repo.url,
    },
    result: null,
    error: null,
    createdAt: Date.now(),
  };

  jobs.set(id, job);
  persistJobsSoon();
  runDockerAnalyzer(job, repo).catch((error: unknown) => {
    failJob(job, error instanceof Error ? error.message : String(error));
  });

  return serializeJob(job);
}

export function getAnalysisJob(id: string) {
  const job = jobs.get(id);
  return job ? serializeJob(job) : null;
}

export function listRepomonRoster(limit = 24): RepomonRosterEntry[] {
  pruneOldJobs();
  return [...jobs.values()]
    .filter((job) => job.status === "done" && job.result)
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, limit)
    .map((job) => ({
      jobId: job.jobId,
      createdAt: job.createdAt,
      repo: job.repo,
      result: normalizeResult(job.result!),
    }));
}

function runDockerAnalyzer(job: InternalJob, repo: ParsedRepo) {
  return new Promise<void>((resolve, reject) => {
    const image = process.env.REPOMON_ANALYZER_IMAGE ?? "repomon-worker";
    const args = ["run", "--rm"];
    if (process.env.OPENAI_API_KEY) {
      args.push("-e", "OPENAI_API_KEY");
    }
    if (process.env.OPENAI_MODEL) {
      args.push("-e", "OPENAI_MODEL");
    }
    args.push(image, repo.cloneTarget);

    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let outputBytes = 0;

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Analyzer timed out after 180 seconds."));
    }, jobTimeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > maxOutputBytes) {
        child.kill("SIGKILL");
        reject(new Error("Analyzer output exceeded the safety cap."));
        return;
      }

      stdout += chunk.toString("utf8");
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      applyStatusEvents(job, text);
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(summarizeDockerError(stderr, code)));
        return;
      }

      try {
        job.result = extractResult(stdout);
        job.status = "done";
        pruneSupersededRepoJobs(job.repo.url, job.jobId);
        persistJobsSoon();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}

function extractResult(stdout: string): RepoAnalysisResult {
  const jsonStart = stdout.indexOf("{");
  const jsonEnd = stdout.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
    throw new Error("Analyzer did not emit JSON.");
  }

  return normalizeResult(JSON.parse(stdout.slice(jsonStart, jsonEnd + 1)) as RepoAnalysisResult);
}

function failJob(job: InternalJob, message: string) {
  job.status = "failed";
  job.error = classifyAnalyzerError(message);
  persistJobsSoon();
}

function serializeJob(job: InternalJob): JobResponse {
  return {
    jobId: job.jobId,
    status: job.status,
    repo: job.repo,
    result: job.result ? normalizeResult(job.result) : null,
    error: job.error,
  };
}

function normalizeResult(result: RepoAnalysisResult): RepoAnalysisResult {
  return {
    ...result,
    powers: Array.isArray(result.powers) ? (result.powers as SpecialPower[]) : [],
    battle: normalizeBattleProfile(result),
  };
}

function normalizeBattleProfile(result: RepoAnalysisResult): BattleProfile {
  if (result.battle && !isLegacyBattleProfile(result.battle)) {
    return {
      ...result.battle,
      basicMove: {
        ...result.battle.basicMove,
        kind: "basic",
        cost: 0,
      },
      powerMove: {
        ...result.battle.powerMove,
        kind: "power",
        cost: clampInt(8, 40, result.battle.powerMove.cost),
      },
    };
  }

  const archetype = result.metadata.archetype;
  const basicMoveName = getBasicMoveName(archetype?.id);
  const basicPower = clampInt(16, 34, Math.round(12 + result.stats.attack * 0.17 + result.stats.speed * 0.06));
  const powerStrength = clampInt(
    28,
    56,
    Math.round(
      22 +
        result.stats.attack * 0.24 +
        Math.max(result.stats.slop, result.stats.ritualComplexity, result.stats.forbiddenKnowledge) * 0.12,
    ),
  );

  return {
    hp: clampInt(110, 320, Math.round(92 + result.stats.hp * 1.5 + result.stats.defense * 0.45)),
    mp: clampInt(
      36,
      140,
      Math.round(
        24 +
          result.stats.ritualComplexity * 0.48 +
          result.stats.forbiddenKnowledge * 0.2 +
          result.stats.speed * 0.16,
      ),
    ),
    basicMove: {
      name: basicMoveName,
      kind: "basic",
      cost: 0,
      power: basicPower,
      summary: getBasicMoveSummary(archetype?.id),
    },
    powerMove: {
      name: result.lore.move,
      kind: "power",
      cost: clampInt(12, 32, Math.round(8 + powerStrength * 0.28 - result.stats.speed * 0.04)),
      power: powerStrength,
      summary: getPowerMoveSummary(archetype?.id, result.metadata.primaryLanguage),
    },
  };
}

function isLegacyBattleProfile(battle: BattleProfile) {
  return (
    battle.basicMove.summary.startsWith("Recovered from a legacy card") ||
    battle.powerMove.summary.startsWith("Recovered from a legacy card")
  );
}

function getBasicMoveName(archetypeId: MonsterArchetype["id"] | undefined) {
  switch (archetypeId) {
    case "archivist":
      return "Index Jab";
    case "router":
      return "Tunnel Snap";
    case "toolsmith":
      return "Forge Tap";
    case "guardian":
      return "Check Peck";
    case "sludge":
      return "Ooze Slap";
    default:
      return "Byte Bonk";
  }
}

function getBasicMoveSummary(archetypeId: MonsterArchetype["id"] | undefined) {
  switch (archetypeId) {
    case "archivist":
      return "A quick hit with sharpened tags and loose documentation cards.";
    case "router":
      return "A short-range strike launched from a side tunnel.";
    case "toolsmith":
      return "A crisp wrench-like tap that never costs mana.";
    case "guardian":
      return "A fast peck meant to interrupt shaky openings.";
    case "sludge":
      return "A sticky slap that lands harder than it looks.";
    default:
      return "A basic physical hit with repo-shaped force.";
  }
}

function getPowerMoveSummary(archetypeId: MonsterArchetype["id"] | undefined, primaryLanguage: string) {
  switch (archetypeId) {
    case "archivist":
      return `Summons a curated ${primaryLanguage} storm that buries the arena in references.`;
    case "router":
      return "A blink-fast route burst that lands before stale screens can answer.";
    case "toolsmith":
      return "Converts stored scripts and build charms into a dense impact wave.";
    case "guardian":
      return "Drops from above with enough process pressure to crack weak defenses.";
    case "sludge":
      return "Unleashes glowing technical-debt ooze that hits like a bad merge night.";
    default:
      return "A signature move loaded with more mana and more repo chaos.";
  }
}

function summarizeDockerError(stderr: string, code: number | null) {
  const cleaned = stderr
    .trim()
    .split("\n")
    .filter((line) => !line.startsWith("REPOMON_STATUS "))
    .slice(-8)
    .join("\n");
  return cleaned || `Analyzer container exited with code ${code ?? "unknown"}.`;
}

function pruneOldJobs() {
  const cutoff = Date.now() - 30 * 60 * 1_000;
  let changed = false;
  for (const [id, job] of jobs.entries()) {
    if (job.createdAt < cutoff) {
      jobs.delete(id);
      changed = true;
    }
  }

  if (changed) {
    persistJobsSoon();
  }
}

function pruneSupersededRepoJobs(repoUrl: string, keepJobId?: string) {
  let changed = false;
  const reusable = [...jobs.values()]
    .filter((job) => job.repo.url === repoUrl && job.status === "done" && job.result && hasReusableResult(job.result))
    .sort((left, right) => right.createdAt - left.createdAt);
  const keepId = keepJobId ?? reusable[0]?.jobId;

  if (!keepId) {
    return;
  }

  for (const job of [...jobs.values()]) {
    if (job.repo.url !== repoUrl) {
      continue;
    }

    if (job.jobId === keepId) {
      continue;
    }

    jobs.delete(job.jobId);
    changed = true;
  }

  if (changed) {
    persistJobsSoon();
  }
}

function pruneAllSupersededRepoJobs() {
  const repoUrls = new Set([...jobs.values()].map((job) => job.repo.url));
  for (const repoUrl of repoUrls) {
    pruneSupersededRepoJobs(repoUrl);
  }
}

function applyStatusEvents(job: InternalJob, chunk: string) {
  let changed = false;
  for (const line of chunk.split("\n")) {
    if (!line.startsWith("REPOMON_STATUS ")) {
      continue;
    }

    const match = line.match(/"status":"(queued|cloning|scanning|scoring|generating_lore)"/);
    if (match?.[1] && job.status !== match[1]) {
      job.status = match[1] as JobState;
      changed = true;
    }
  }

  if (changed) {
    persistJobsSoon();
  }
}

function classifyAnalyzerError(message: string) {
  if (/repository not found|not found|could not read from remote repository/i.test(message)) {
    return "Repo not found or not public. Check owner/name and visibility.";
  }

  if (/timed out|timeout/i.test(message)) {
    return "Analyzer timed out. Repo may be too large for this cage.";
  }

  if (/Cannot connect to the Docker daemon|docker: command not found|spawn docker ENOENT/i.test(message)) {
    return "Docker is unavailable. Start Docker, then retry capture.";
  }

  if (/OPENAI|model|api key/i.test(message)) {
    return "LLM lore failed. Static scan survived; retry or check model config.";
  }

  return message
    .split("\n")
    .filter((line) => !line.startsWith("REPOMON_STATUS "))
    .slice(-4)
    .join("\n");
}

function findReusableJob(repoUrl: string) {
  return [...jobs.values()]
    .filter((job) => job.repo.url === repoUrl && job.status === "done" && job.result && hasReusableResult(job.result))
    .sort((left, right) => right.createdAt - left.createdAt)[0];
}

function findActiveJob(repoUrl: string) {
  return [...jobs.values()]
    .filter((job) => job.repo.url === repoUrl && !["done", "failed"].includes(job.status))
    .sort((left, right) => right.createdAt - left.createdAt)[0];
}

function hasReusableResult(result: RepoAnalysisResult) {
  const normalized = normalizeResult(result);
  return (
    normalized.powers.length > 0 &&
    Boolean(normalized.battle.basicMove.name) &&
    Boolean(normalized.battle.powerMove.name) &&
    normalized.battle.powerMove.cost > 0
  );
}

function loadPersistedJobs() {
  try {
    const raw = readFileSync(persistedJobsPath, "utf8");
    const parsed = JSON.parse(raw) as { jobs?: InternalJob[] } | null;
    const restored = new Map<string, InternalJob>();

    for (const entry of parsed?.jobs ?? []) {
      if (!entry?.jobId) {
        continue;
      }

      const status =
        entry.status === "done" || entry.status === "failed"
          ? entry.status
          : "failed";
      const error =
        status === "failed" && entry.error
          ? entry.error
          : status === "failed" && entry.status !== "failed"
            ? "Server restarted before this capture finished."
            : entry.error;

      restored.set(entry.jobId, {
        ...entry,
        status,
        error,
        result: entry.result ? normalizeResult(entry.result) : null,
        createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now(),
      });
    }

    return restored;
  } catch {
    return new Map<string, InternalJob>();
  }
}

function persistJobsSoon() {
  if (store.__repomonPersistQueued) {
    return;
  }

  store.__repomonPersistQueued = true;
  queueMicrotask(() => {
    store.__repomonPersistQueued = false;
    store.__repomonPersistPromise = (store.__repomonPersistPromise ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => persistJobsNow())
      .catch((error) => {
        console.error("Failed to persist RepoMon jobs:", error);
      });
  });
}

async function persistJobsNow() {
  await mkdir(path.dirname(persistedJobsPath), { recursive: true });
  await writeFile(
    persistedJobsPath,
    JSON.stringify(
      {
        version: 1,
        jobs: [...jobs.values()].map((job) => ({
          ...job,
          result: job.result ? normalizeResult(job.result) : null,
        })),
      },
      null,
      2,
    ),
    "utf8",
  );
}

function clampInt(min: number, max: number, value: number) {
  return Math.max(min, Math.min(max, value));
}
