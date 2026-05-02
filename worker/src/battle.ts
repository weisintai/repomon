import type { BattleProfile, Lore, MonsterArchetype, RepoStats } from "./types.js";

export function buildBattleProfile(input: {
  lore: Lore;
  archetype: MonsterArchetype;
  stats: RepoStats;
  primaryLanguage: string;
}): BattleProfile {
  const basicPower = clampInt(16, 34, Math.round(12 + input.stats.attack * 0.17 + input.stats.speed * 0.06));
  const powerStrength = clampInt(
    28,
    56,
    Math.round(
      22 +
        input.stats.attack * 0.24 +
        Math.max(input.stats.slop, input.stats.ritualComplexity, input.stats.forbiddenKnowledge) * 0.12,
    ),
  );
  const powerCost = clampInt(12, 32, Math.round(8 + powerStrength * 0.28 - input.stats.speed * 0.04));

  return {
    hp: clampInt(110, 320, Math.round(92 + input.stats.hp * 1.5 + input.stats.defense * 0.45)),
    mp: clampInt(
      36,
      140,
      Math.round(24 + input.stats.ritualComplexity * 0.48 + input.stats.forbiddenKnowledge * 0.2 + input.stats.speed * 0.16),
    ),
    basicMove: {
      name: basicMoveName(input.archetype),
      kind: "basic",
      cost: 0,
      power: basicPower,
      summary: basicMoveSummary(input.archetype),
    },
    powerMove: {
      name: input.lore.move,
      kind: "power",
      cost: powerCost,
      power: powerStrength,
      summary: powerMoveSummary(input.archetype, input.primaryLanguage),
    },
  };
}

function basicMoveName(archetype: MonsterArchetype) {
  switch (archetype.id) {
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

function basicMoveSummary(archetype: MonsterArchetype) {
  switch (archetype.id) {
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

function powerMoveSummary(archetype: MonsterArchetype, primaryLanguage: string) {
  switch (archetype.id) {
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

function clampInt(min: number, max: number, value: number) {
  return Math.max(min, Math.min(max, value));
}
