import type { EvidenceGroup, Lore, RepoStats, ScanMetrics, ToolResults } from "./types.js";

export function scoreRepo(metrics: ScanMetrics, tools: ToolResults): RepoStats {
  const slop = clamp(
    metric(metrics, "TODO") * 2 +
      metric(metrics, "FIXME") * 2 +
      metric(metrics, "HACK") * 4 +
      metric(metrics, "XXX") * 3 +
      metric(metrics, "eslint-disable") * 3 +
      metric(metrics, "ts-ignore") * 3 +
      metric(metrics, "@ts-ignore") * 3 +
      metric(metrics, "console.log") +
      metric(metrics, "debugger") * 4 +
      metrics.longFiles500 * 3 +
      metrics.longFiles1000 * 8 +
      tools.duplicateBlocks * 2 +
      (metrics.testFiles === 0 ? 12 : 0),
  );

  const ritualComplexity = clamp(
    metrics.configFiles * 5 +
      metrics.packageManagerFiles * 6 +
      metrics.packageScripts * 3 +
      metrics.dockerFiles * 5 +
      metrics.ciWorkflows * 4,
  );

  const forbiddenKnowledge = clamp(
    tools.gitleaksFindings * 18 +
      metrics.envLikeFiles * 22 +
      metric(metrics, "password") * 3 +
      metric(metrics, "secret") * 3 +
      metric(metrics, "private_key") * 10 +
      metric(metrics, "id_rsa") * 15,
  );

  const hp = clamp(logScore(metrics.totalLines, 60_000) * 0.55 + logScore(metrics.totalFiles, 7_000) * 0.45);
  const attack = clamp(logScore(metrics.totalBytes, 250_000_000) * 0.45 + metrics.ciWorkflows * 7 + metrics.packageScripts * 2);
  const defense = clamp(
    30 +
      Math.min(metrics.testFiles, 20) * 2 +
      Math.min(metrics.ciWorkflows, 6) * 5 +
      (metrics.readmeBytes > 200 ? 12 : -8) -
      tools.duplicateBlocks * 1.5 -
      forbiddenKnowledge * 0.35 -
      slop * 0.25,
  );
  const speed = clamp(
    88 -
      logScore(metrics.totalBytes, 250_000_000) * 0.35 -
      metrics.configFiles * 1.5 -
      metrics.packageManagerFiles * 3 -
      metrics.longFiles1000 * 2,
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

  return [
    {
      category: "Slop",
      lines: [
        `${todoCount} TODO/FIXME/HACK markers found`,
        `${metrics.longFiles500} files over 500 lines`,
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
      ],
    },
  ].map((group) => ({ ...group, lines: group.lines.slice(0, 8) }));
}

export function buildFallbackLore(repoName: string, primaryLanguage: string, stats: RepoStats): Lore {
  const natures = ["Avoidant", "Nocturnal", "Recursive", "Overfit", "Highly Ceremonial"];
  const suffixes = ["asaur", "bat", "wyrm", "oyster", "odile"];
  const index = hash(repoName) % suffixes.length;
  const typeTwo = stats.ritualComplexity > stats.slop ? "Ritual" : "Slop";
  const baseName = repoName.replace(/[^A-Za-z0-9]/g, "");
  const nameRoot = baseName ? baseName.slice(0, Math.min(baseName.length, 10)) : "Repo";
  const focus =
    stats.ritualComplexity > 65
      ? "keeps its favorite build charms close"
      : "pads around the codebase looking for loose threads";

  return {
    name: `${nameRoot.charAt(0).toUpperCase()}${nameRoot.slice(1)}${suffixes[index]}`,
    type: `${primaryLanguage || "Unknown"} / ${typeTwo}`,
    nature: natures[index],
    ability: stats.defense > 60 ? "Passes On Rerun" : "Works On My Machine",
    move: stats.forbiddenKnowledge > 35 ? "Redact Beam" : "Force Install",
    text: `${repoName} ${focus}. It smiles politely at tidy folders, then drags one suspicious note back to its nest.`,
  };
}

function metric(metrics: ScanMetrics, key: string) {
  return metrics.keywordCounts[key] ?? 0;
}

function clamp(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function logScore(value: number, cap: number) {
  return (Math.log10(Math.max(1, value)) / Math.log10(cap)) * 100;
}

function hash(input: string) {
  return input.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
}
