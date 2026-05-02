import type { MonsterArchetype, ProjectProfile, RepoStats, ScanMetrics } from "./types.js";

const archetypes: Record<MonsterArchetype["id"], MonsterArchetype> = {
  archivist: {
    id: "archivist",
    species: "blob",
    typeTrait: "Archive",
    nature: "Curious",
    ability: "Badge Magnet",
    move: "Index Bloom",
    behavior: "sorts knowledge into careful little piles",
    suffix: "mon",
  },
  router: {
    id: "router",
    species: "wyrm",
    typeTrait: "Routing",
    nature: "Restless",
    ability: "Route Sense",
    move: "Page Blink",
    behavior: "slips between screens before the cache can blink",
    suffix: "wyrm",
  },
  toolsmith: {
    id: "toolsmith",
    species: "beetle",
    typeTrait: "Tooling",
    nature: "Ceremonial",
    ability: "Config Forge",
    move: "Script Clatter",
    behavior: "keeps a tidy rack of scripts, flags, and tiny build charms",
    suffix: "asaur",
  },
  guardian: {
    id: "guardian",
    species: "bird",
    typeTrait: "Guard",
    nature: "Watchful",
    ability: "Workflow Ward",
    move: "Check Dive",
    behavior: "circles overhead, pecking at broken checks and exposed secrets",
    suffix: "wing",
  },
  sludge: {
    id: "sludge",
    species: "blob",
    typeTrait: "Slop",
    nature: "Jubilant",
    ability: "TODO Glow",
    move: "Refactor Ooze",
    behavior: "absorbs loose TODOs and leaves sticky notes in the margins",
    suffix: "mire",
  },
};

export function chooseArchetype(input: {
  repoName: string;
  primaryLanguage: string;
  metrics: ScanMetrics;
  stats: RepoStats;
  projectProfile: ProjectProfile | null;
}): MonsterArchetype {
  const text = [
    input.repoName,
    input.primaryLanguage,
    input.projectProfile?.summary,
    input.projectProfile?.purpose,
    input.projectProfile?.audience,
    ...(input.projectProfile?.features ?? []),
    ...(input.projectProfile?.domains ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const scores = {
    archivist:
      score(text, [
        "awesome",
        "list",
        "collection",
        "curated",
        "readme",
        "docs",
        "documentation",
        "front-end",
        "back-end",
      ]) +
      (input.primaryLanguage === "Markdown" ? 4 : 0),
    router: score(text, [
      "web",
      "react",
      "next",
      "route",
      "page",
      "component",
      "ui",
      "interface",
      "browser",
      "application",
    ]),
    toolsmith:
      score(text, ["cli", "tool", "build", "package", "plugin", "framework", "automation"]) +
      Math.min(input.metrics.packageScripts, 4),
    guardian: score(text, ["security", "test", "ci", "workflow", "lint", "safe"]) +
      Math.min(input.metrics.ciWorkflows, 3) +
      (input.metrics.testFiles > 0 ? 3 : 0),
    sludge:
      (input.stats.slop > 70 ? 6 : 0) +
      (input.stats.forbiddenKnowledge > 70 ? 4 : 0) +
      (input.metrics.longFiles1000 > 20 ? 4 : 0),
  } satisfies Record<MonsterArchetype["id"], number>;

  const [winner] = Object.entries(scores).sort(([, left], [, right]) => right - left)[0] as [
    MonsterArchetype["id"],
    number,
  ];

  return archetypes[winner];
}

function score(text: string, words: string[]) {
  return words.reduce((total, word) => total + (text.includes(word) ? 4 : 0), 0);
}
