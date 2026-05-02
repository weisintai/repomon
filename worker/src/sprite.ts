import type { MonsterArchetype, RepoStats, ScanMetrics } from "./types.js";

export function buildSprite(
  repoName: string,
  primaryLanguage: string,
  stats: RepoStats,
  metrics: ScanMetrics,
  archetype: MonsterArchetype,
) {
  const seed = hash(`${repoName}:${primaryLanguage}`);
  const parts = {
    accessory: accessoryFor(archetype.id),
    badge: metrics.ciWorkflows > 0 ? "<CI>" : metrics.dockerFiles > 0 ? "<DK>" : "<-->",
    belly: stats.slop > 65 ? "TODO" : primaryLanguage.slice(0, 4).toUpperCase().padEnd(4, "_"),
    chest: stats.forbiddenKnowledge > 35 ? "███" : stats.defense > 60 ? "###" : "===",
    eyes: pick(["o_o", "@_@", "^_^", "-_-", "0_0"], seed),
    feet: stats.ritualComplexity > 60 ? "cfg cfg" : metrics.packageScripts > 8 ? "npm npm" : "bin bin",
    head: stats.ritualComplexity > 65 ? "\\WWW/" : metrics.ciWorkflows > 0 ? "\\CI/" : pick(["/^^\\", "/~~\\", "/==\\"], seed),
    shield: metrics.testFiles > 0 ? "< SHIELD >" : "< NO TEST >",
    tail: stats.speed > 55 ? "~>" : stats.hp > 70 ? "==>" : "-->",
  };

  const sprites = {
    beetle: beetleSprite,
    wyrm: wyrmSprite,
    blob: blobSprite,
    bird: birdSprite,
  };

  return sprites[archetype.species](parts);
}

type SpriteParts = {
  accessory: string;
  badge: string;
  belly: string;
  chest: string;
  eyes: string;
  feet: string;
  head: string;
  shield: string;
  tail: string;
};

function beetleSprite(parts: SpriteParts) {
  return [
    center(parts.head),
    center(parts.badge),
    center(parts.accessory),
    "       .-Y-Y-.",
    `     _(  ${parts.eyes}  )_`,
    `    / |  ${parts.chest}  | \\`,
    `   /__| ${parts.belly} |__\\`,
    "      |#____#|",
    "      |  ||  |",
    "      |__||__|",
    "       / /\\ \\",
    "      /_/  \\_\\",
    center(parts.shield),
    center(parts.feet),
    "       \"\" \"\"",
  ].join("\n");
}

function wyrmSprite(parts: SpriteParts) {
  return [
    center(parts.head),
    `        ${parts.badge}`,
    `        ${parts.accessory}`,
    "        __/\\__",
    `   ${parts.tail} ( ${parts.eyes} )`,
    `      /[ ${parts.chest} ]\\`,
    `   __/ |${parts.belly}| \\__`,
    "  /    |____|    \\",
    " /__  /|    |\\  __\\",
    "    \\/ |____| \\/",
    "       / /\\ \\",
    "      /_/  \\_\\",
    center(parts.shield),
    center(parts.feet),
  ].join("\n");
}

function blobSprite(parts: SpriteParts) {
  return [
    center(parts.head),
    center(parts.badge),
    center(parts.accessory),
    "      .-~~~~~~-.",
    `    .'  ${parts.eyes}   '.`,
    `   /   [${parts.chest}]   \\`,
    `  |    ${parts.belly}    |`,
    "  |  _        _  |",
    "   \\( )______( )/",
    "    '._      _.'",
    `       / ${parts.tail}`,
    center(parts.shield),
    center(parts.feet),
  ].join("\n");
}

function birdSprite(parts: SpriteParts) {
  return [
    center(parts.head),
    center(parts.badge),
    center(parts.accessory),
    "         /\\",
    `    ___( ${parts.eyes} )___`,
    `  <___  ${parts.chest}  ___>`,
    `      | ${parts.belly} |`,
    "     /|_____|\\",
    "    /_/|   |\\_\\",
    "       |___|",
    "       /   \\",
    `      /_/ \\_\\ ${parts.tail}`,
    center(parts.shield),
    center(parts.feet),
  ].join("\n");
}

function pick<T>(values: T[], seed: number) {
  return values[seed % values.length];
}

function center(value: string) {
  return value.padStart(Math.floor((30 + value.length) / 2), " ");
}

function accessoryFor(id: MonsterArchetype["id"]) {
  const accessories: Record<MonsterArchetype["id"], string> = {
    archivist: "[IDX]",
    router: "<==>",
    toolsmith: "{cfg}",
    guardian: "[!!!]",
    sludge: "~oo~",
  };

  return accessories[id];
}

function hash(input: string) {
  return input.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
}
