import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { scanRepo } from "./scanner.js";
import { buildBattleProfile } from "./battle.js";
import { buildEvidence, scoreRepo } from "./scoring.js";
import { buildSprite } from "./sprite.js";
import { runToolAnalyzers } from "./tools.js";
import { emitLoreBootLog, generateLore } from "./lore.js";
import { chooseArchetype } from "./archetype.js";
import { buildSpecialPowers } from "./powers.js";
import { readProjectProfile } from "./readme.js";
import type { RepoAnalysisResult, RepoMetadata } from "./types.js";

const execFileAsync = promisify(execFile);

async function main() {
  const args = process.argv.slice(2);
  const target = args[0] === "analyze" ? args[1] : args[0];
  emitLoreBootLog();

  if (!target) {
    throw new Error("Usage: pnpm --filter @repomon/worker analyze <repo-path|github-url|owner/repo>");
  }

  const prepared = await prepareTarget(target);

  try {
    emitStatus("scanning");
    const [metrics, tools, projectProfile] = await Promise.all([
      scanRepo(prepared.path),
      runToolAnalyzers(prepared.path),
      readProjectProfile(prepared.path),
    ]);
    emitStatus("scoring");
    const primaryLanguage = findPrimaryLanguage(metrics.languageCounts, tools.languages);
    const stats = scoreRepo(metrics, tools);
    const evidence = buildEvidence(metrics, tools);
    const archetype = chooseArchetype({ repoName: prepared.metadata.name, primaryLanguage, metrics, stats, projectProfile });
    const traits = buildCardTraits(stats, metrics, archetype);
    emitStatus("generating_lore");
    const loreResult = await generateLore({
      repoName: prepared.metadata.name,
      primaryLanguage,
      projectProfile,
      archetype,
      stats,
      evidence,
    });
    const powers = buildSpecialPowers({
      archetype,
      lore: loreResult.lore,
      stats,
      metrics,
      primaryLanguage,
    });
    const battle = buildBattleProfile({
      lore: loreResult.lore,
      archetype,
      stats,
      primaryLanguage,
    });
    const result: RepoAnalysisResult = {
      metadata: {
        ...prepared.metadata,
        primaryLanguage,
        projectSummary: projectProfile?.summary ?? null,
        projectProfile,
        archetype,
        ...traits,
        loreMode: loreResult.mode,
        loreReason: loreResult.reason,
        analyzedAt: new Date().toISOString(),
      },
      metrics,
      tools,
      stats,
      sprite: buildSprite(prepared.metadata.name, primaryLanguage, stats, metrics, archetype),
      evidence,
      powers,
      battle,
      lore: loreResult.lore,
    };

    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    if (prepared.cleanupPath) {
      await rm(prepared.cleanupPath, { recursive: true, force: true });
    }
  }
}

async function prepareTarget(target: string): Promise<{
  path: string;
  cleanupPath: string | null;
  metadata: Omit<
    RepoMetadata,
    | "analyzedAt"
    | "primaryLanguage"
    | "projectSummary"
    | "projectProfile"
    | "archetype"
    | "rarity"
    | "habitat"
    | "weakness"
    | "loreMode"
    | "loreReason"
  >;
}> {
  const parsed = parseGitHubTarget(target);
  if (!parsed) {
    const repoPath = path.resolve(target);
    return {
      path: repoPath,
      cleanupPath: null,
      metadata: {
        owner: null,
        name: path.basename(repoPath),
        url: null,
      },
    };
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "repomon-clone-"));
  const clonePath = path.join(tempDir, parsed.name);
  emitStatus("cloning");
  await execFileAsync("git", ["clone", "--depth=1", parsed.url, clonePath], {
    timeout: 90_000,
    maxBuffer: 8_000_000,
  });

  return {
    path: clonePath,
    cleanupPath: tempDir,
    metadata: parsed,
  };
}

function buildCardTraits(
  stats: ReturnType<typeof scoreRepo>,
  metrics: Awaited<ReturnType<typeof scanRepo>>,
  archetype: ReturnType<typeof chooseArchetype>,
) {
  const pressure = Math.max(stats.hp, stats.slop, stats.ritualComplexity, stats.forbiddenKnowledge);
  const rarity = pressure > 90 ? "LEGENDARY" : pressure > 70 ? "RARE" : pressure > 45 ? "UNCOMMON" : "COMMON";
  const habitat =
    metrics.configFiles > metrics.testFiles
      ? "config thicket"
      : metrics.testFiles > 0
        ? "test preserve"
        : `${archetype.id} den`;
  const weakness =
    stats.forbiddenKnowledge > 65
      ? "bright redaction tape"
      : stats.ritualComplexity > 65
        ? "one clean setup script"
        : "small focused PRs";

  return { rarity, habitat, weakness } as const;
}

function emitStatus(status: "cloning" | "scanning" | "scoring" | "generating_lore") {
  process.stderr.write(`REPOMON_STATUS ${JSON.stringify({ status })}\n`);
}

function parseGitHubTarget(target: string) {
  const trimmed = target.trim().replace(/^https?:\/\//, "").replace(/\.git$/, "");
  const githubPrefix = "github.com/";
  const withoutHost = trimmed.startsWith(githubPrefix) ? trimmed.slice(githubPrefix.length) : trimmed;
  const [owner, name, ...rest] = withoutHost.split("/").filter(Boolean);

  if (!owner || !name || rest.length > 0) {
    return null;
  }

  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner) ||
    !/^[A-Za-z0-9._-]+$/.test(name)
  ) {
    return null;
  }

  return {
    owner,
    name,
    url: `https://github.com/${owner}/${name}`,
  };
}

function findPrimaryLanguage(
  languageCounts: Record<string, number>,
  toolLanguages: Record<string, { files: number; lines: number }>,
) {
  const [toolLanguage] = Object.entries(toolLanguages).sort(([, left], [, right]) => right.lines - left.lines)[0] ?? [];
  if (toolLanguage) {
    return toolLanguage;
  }

  return (
    Object.entries(languageCounts).sort(([, left], [, right]) => right - left)[0]?.[0] ?? "Unknown"
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`RepoMon analyzer failed: ${message}\n`);
    process.exitCode = 1;
  });
}
