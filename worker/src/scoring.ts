import type {
  EvidenceGroup,
  Lore,
  MonsterArchetype,
  ProjectProfile,
  RepoStats,
  ScanMetrics,
  ToolResults,
} from "./types.js";

export function scoreRepo(metrics: ScanMetrics, tools: ToolResults): RepoStats {
  const todoCount = metric(metrics, "TODO") + metric(metrics, "FIXME") + metric(metrics, "HACK");
  const ignoreComments = metric(metrics, "eslint-disable") + metric(metrics, "ts-ignore") + metric(metrics, "@ts-ignore");
  const debugCount = metric(metrics, "console.log") + metric(metrics, "debugger");
  const secretLike =
    metric(metrics, "password") + metric(metrics, "secret") + metric(metrics, "private_key") + metric(metrics, "id_rsa");
  const slop = clamp(
    logScore(todoCount, 2_000) * 0.28 +
      logScore(ignoreComments, 1_000) * 0.22 +
      logScore(debugCount, 2_000) * 0.16 +
      logScore(metrics.longFiles500 + metrics.longFiles1000 * 2, 700) * 0.18 +
      logScore(tools.duplicateBlocks, 3_000) * 0.16 +
      (metrics.testFiles === 0 ? 12 : 0),
  );

  const ritualComplexity = clamp(
    logScore(metrics.configFiles, 300) * 0.34 +
      logScore(metrics.packageScripts, 500) * 0.28 +
      logScore(metrics.packageManagerFiles, 80) * 0.18 +
      logScore(metrics.ciWorkflows + metrics.dockerFiles, 80) * 0.2,
  );

  const forbiddenKnowledge = clamp(
    logScore(tools.gitleaksFindings, 30) * 0.42 +
      logScore(metrics.envLikeFiles, 50) * 0.3 +
      logScore(secretLike, 1_000) * 0.28,
  );

  const hp = clamp(logScore(metrics.totalLines, 1_500_000) * 0.58 + logScore(metrics.totalFiles, 25_000) * 0.42);
  const attack = clamp(
    logScore(metrics.totalBytes, 250_000_000) * 0.4 +
      logScore(metrics.packageScripts, 500) * 0.35 +
      logScore(metrics.ciWorkflows, 80) * 0.25,
  );
  const defense = clamp(
    18 +
      logScore(metrics.testFiles, 6_000) * 0.36 +
      logScore(metrics.ciWorkflows, 80) * 0.22 +
      (metrics.readmeBytes > 200 ? 10 : -6) -
      logScore(tools.duplicateBlocks, 3_000) * 0.16 -
      forbiddenKnowledge * 0.18 -
      slop * 0.12,
  );
  const speed = clamp(
    88 -
      logScore(metrics.totalBytes, 250_000_000) * 0.32 -
      logScore(metrics.configFiles, 300) * 0.22 -
      logScore(metrics.packageManagerFiles, 80) * 0.16 -
      logScore(metrics.longFiles1000, 250) * 0.18,
  );

  return {
    hp,
    attack,
    defense,
    speed,
    slop,
    ritualComplexity,
    forbiddenKnowledge,
  };
}

export function buildEvidence(metrics: ScanMetrics, tools: ToolResults): EvidenceGroup[] {
  const todoCount = metric(metrics, "TODO") + metric(metrics, "FIXME") + metric(metrics, "HACK");
  const secretLike =
    metric(metrics, "password") + metric(metrics, "secret") + metric(metrics, "private_key") + metric(metrics, "id_rsa");
  const todoReceipts = receiptLines(metrics.topKeywordFiles.TODO, "TODO nest");
  const configReceipts = receiptLines(metrics.topConfigFiles, "config charm");
  const envReceipts = receiptLines(metrics.topEnvFiles, "env fossil");

  return [
    {
      category: "Slop",
      lines: [
        `${todoCount} TODO/FIXME/HACK markers found`,
        `${metrics.longFiles500} files over 500 lines`,
        ...receiptLines(metrics.topLongFiles, "long-file lair").slice(0, 3),
        ...todoReceipts.slice(0, 3),
        `${metrics.longFiles1000} files over 1,000 lines`,
        `${tools.duplicateBlocks} duplicate blocks detected`,
        `${metric(metrics, "eslint-disable")} eslint-disable comments`,
        `${metric(metrics, "ts-ignore") + metric(metrics, "@ts-ignore")} ts-ignore comments`,
        metrics.testFiles === 0 ? "no test files detected" : `${metrics.testFiles} test files detected`,
      ],
    },
    {
      category: "Ritual",
      lines: [
        `${metrics.configFiles} config files detected`,
        ...configReceipts.slice(0, 3),
        `${metrics.packageManagerFiles} package manager artifacts`,
        `${metrics.packageScripts} package.json scripts`,
        `${metrics.dockerFiles} Docker/compose files`,
        metrics.ciWorkflows > 0 ? `${metrics.ciWorkflows} CI workflow files` : "no .github/workflows detected",
        metrics.readmeBytes > 200 ? "README has enough lore to survive" : "README is missing or under 200 bytes",
      ],
    },
    {
      category: "Secrets",
      lines: [
        `${tools.gitleaksFindings} gitleaks findings, raw values redacted`,
        `${secretLike} secret-like keyword hits`,
        `${metrics.envLikeFiles} committed .env-like files`,
        ...envReceipts.slice(0, 3),
      ],
    },
  ].map((group) => ({ ...group, lines: group.lines.slice(0, 8) }));
}

export function buildFallbackLore(
  repoName: string,
  primaryLanguage: string,
  stats: RepoStats,
  archetype: MonsterArchetype,
  projectProfile: ProjectProfile | null,
): Lore {
  const typeTwo = stats.ritualComplexity > stats.slop ? "Ritual" : "Slop";
  const baseName = repoName.replace(/[^A-Za-z0-9]/g, "");
  const nameRoot = baseName ? baseName.slice(0, Math.min(baseName.length, 10)) : "Repo";
  const job = describeProject(repoName, projectProfile, archetype);

  return {
    name: `${nameRoot.charAt(0).toUpperCase()}${nameRoot.slice(1)}${archetype.suffix}`,
    type: `${primaryLanguage || "Unknown"} / ${archetype.typeTrait || typeTwo}`,
    nature: archetype.nature,
    ability: archetype.ability,
    move: stats.forbiddenKnowledge > 35 ? "Redact Beam" : archetype.move,
    text: `${job}. It ${archetype.behavior}, then drags one suspicious note back to its nest.`,
  };
}

function describeProject(repoName: string, projectProfile: ProjectProfile | null, archetype: MonsterArchetype) {
  if (projectProfile?.purpose) {
    return `${repoName} ${lowercaseFirst(stripProjectPrefix(repoName, projectProfile.purpose))}`;
  }

  if (projectProfile?.features.length) {
    return `${repoName} curates ${projectProfile.features.slice(0, 2).join(" and ").toLowerCase()}`;
  }

  return `${repoName} ${archetype.behavior}`;
}

function stripProjectPrefix(repoName: string, sentence: string) {
  const escaped = repoName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = sentence
    .replace(new RegExp(`^${escaped}\\s+`, "i"), "")
    .replace(/^[A-Za-z0-9_.-]+\s+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?]+$/, "");

  return stripped.replace(new RegExp(`^${escaped}\\s+`, "i"), "");
}

function lowercaseFirst(value: string) {
  return value ? value.charAt(0).toLowerCase() + value.slice(1) : value;
}

function metric(metrics: ScanMetrics, key: string) {
  return metrics.keywordCounts[key] ?? 0;
}

function receiptLines(values: string[] | undefined, label: string) {
  return (values ?? []).map((value) => `${label}: ${value}`);
}

function clamp(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function logScore(value: number, cap: number) {
  return (Math.log10(Math.max(1, value)) / Math.log10(cap)) * 100;
}
