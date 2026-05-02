import type { RepoStats, ScanMetrics } from "./types.js";

export function buildSprite(repoName: string, primaryLanguage: string, stats: RepoStats, metrics: ScanMetrics) {
  const head = stats.ritualComplexity > 60 ? "\\WWW/" : " /^^\\";
  const badge = metrics.ciWorkflows > 0 ? "          <CI>" : "              ";
  const eyes = hash(repoName) % 2 === 0 ? "o_o" : "@_@";
  const chest = stats.forbiddenKnowledge > 30 ? "███" : "===";
  const belly = stats.slop > 65 ? " TODO " : ` ${primaryLanguage.slice(0, 4).padEnd(4, "_")} `;
  const scars = stats.hp > 70 ? "#____#" : "______";
  const shield = metrics.testFiles > 0 ? "      < SHIELD >" : "      < NO TEST >";
  const feet = stats.ritualComplexity > 60 ? "       cfg cfg" : "       bin bin";

  return [
    center(head),
    badge,
    "        .-Y-Y-.",
    `      _(  ${eyes}  )_`,
    `     / |  ${chest}  | \\`,
    `    /__|${belly}|__\\`,
    `       |${scars}|`,
    "       |  ||  |",
    "       |__||__|",
    "        / /\\ \\",
    "       /_/  \\_\\",
    shield,
    feet,
    "        \"\" \"\"",
  ].join("\n");
}

function center(value: string) {
  return value.padStart(Math.floor((32 + value.length) / 2), " ");
}

function hash(input: string) {
  return input.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
}
