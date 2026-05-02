import type { Lore, MonsterArchetype, RepoStats, ScanMetrics, SpecialPower } from "./types.js";

type PowerCandidate = SpecialPower & { score: number };

export function buildSpecialPowers(input: {
  archetype: MonsterArchetype;
  lore: Lore;
  stats: RepoStats;
  metrics: ScanMetrics;
  primaryLanguage: string;
}): SpecialPower[] {
  const powers: SpecialPower[] = [
    {
      name: input.lore.ability,
      kind: "passive",
      effect: describePassivePower(input.archetype, input.stats, input.metrics),
    },
    {
      name: input.lore.move,
      kind: "signature",
      effect: describeSignaturePower(input.archetype, input.stats, input.metrics),
    },
  ];

  const takenNames = new Set(powers.map((power) => power.name.toLowerCase()));
  const bonusPowers = buildBonusCandidates(input)
    .sort((left, right) => right.score - left.score)
    .filter((power) => {
      const key = power.name.toLowerCase();
      if (takenNames.has(key)) {
        return false;
      }
      takenNames.add(key);
      return true;
    })
    .slice(0, 2)
    .map(({ score: _score, ...power }) => power);

  return [...powers, ...bonusPowers];
}

function describePassivePower(archetype: MonsterArchetype, stats: RepoStats, metrics: ScanMetrics) {
  switch (archetype.id) {
    case "archivist":
      return "Pulls badges, docs, and stray links into a tidy orbit that steadily raises team focus.";
    case "router":
      return stats.speed > 65
        ? "Cuts ahead in turn order by slipping through fresh routes before stale screens can react."
        : "Feels out hidden paths and pivots around blockers before the enemy can pin it down.";
    case "toolsmith":
      return metrics.packageScripts > 12
        ? "Turns stacked scripts and config charms into a forge aura that boosts every follow-up action."
        : "Keeps a pocket rack of build charms ready, hardening itself whenever setup pressure rises.";
    case "guardian":
      return metrics.ciWorkflows > 0
        ? "Summons vigilant check birds that swat away regressions and secret leaks mid-attack."
        : "Raises its guard the moment a threat appears, reducing damage from sloppy ambushes.";
    case "sludge":
      return stats.slop > 70
        ? "Feeds on loose TODO spores and grows harder to corner the messier the battlefield gets."
        : "Leaves a sticky trail of half-finished notes that slows pursuers and muddies their aim.";
    default:
      return "Keeps the repo spirit charged and ready for one more improbable escape.";
  }
}

function describeSignaturePower(archetype: MonsterArchetype, stats: RepoStats, metrics: ScanMetrics) {
  if (stats.forbiddenKnowledge > 70) {
    return "Fires a blinding burst of redaction tape that censors exposed secrets and stuns scanners.";
  }

  if (stats.attack > 72) {
    return "Launches a heavy combo of scripts and side effects that snowballs once the first hit lands.";
  }

  if (stats.speed > 72) {
    return "Hits first with a blink-fast strike, then vanishes into the cache before retaliation starts.";
  }

  if (metrics.testFiles > 0 && stats.defense > 58) {
    return "Dives behind its test shell, then counters the next attack with a clean, verified snapback.";
  }

  switch (archetype.id) {
    case "archivist":
      return "Unfurls a cascading index wave that buries opponents under labels, links, and reference dust.";
    case "router":
      return "Jumps screens in a flash and bites from a new angle before the page can settle.";
    case "toolsmith":
      return "Hammers together scripts, flags, and containers into a compact burst of build damage.";
    case "guardian":
      return "Stoops from above with a check-mark talon strike aimed straight at weak process gaps.";
    case "sludge":
      return "Spills glowing refactor ooze that sticks to the arena and punishes every clumsy step.";
    default:
      return "Crashes into the battlefield with enough repo weirdness to leave a lasting dent.";
  }
}

function buildBonusCandidates(input: {
  archetype: MonsterArchetype;
  stats: RepoStats;
  metrics: ScanMetrics;
  primaryLanguage: string;
}): PowerCandidate[] {
  const { archetype, stats, metrics, primaryLanguage } = input;
  const candidates: PowerCandidate[] = [
    {
      name: "Monorepo Stomp",
      kind: "burst",
      effect: "Uses raw project mass to shake the arena and flatten lighter opponents in one heavy turn.",
      score: stats.hp,
    },
    {
      name: "Script Stampede",
      kind: "burst",
      effect: "Chains build commands into a trampling combo that gets louder with every successful trigger.",
      score: stats.attack + metrics.packageScripts,
    },
    {
      name: "Test Shell",
      kind: "passive",
      effect: "Hardens its shell with tests and automation, reducing damage from regressions and panic fixes.",
      score: stats.defense + metrics.testFiles,
    },
    {
      name: "Cache Blink",
      kind: "burst",
      effect: "Skips to the front of the queue and leaves only a warm cache shimmer behind.",
      score: stats.speed,
    },
    {
      name: "TODO Swarm",
      kind: "field",
      effect: "Releases a cloud of glowing sticky notes that confuse enemies and clog clean exits.",
      score: stats.slop + metrics.longFiles500,
    },
    {
      name: "Config Totem",
      kind: "field",
      effect: "Plants a humming shrine of config files that boosts ritual-heavy allies and exhausts the impatient.",
      score: stats.ritualComplexity + metrics.configFiles,
    },
    {
      name: "Redact Beam",
      kind: "burst",
      effect: "Sweeps the field with censor light, blacking out dangerous leaks before they can spread.",
      score: stats.forbiddenKnowledge + metrics.envLikeFiles * 2,
    },
    {
      name: "Container Cloak",
      kind: "field",
      effect: "Wraps itself in a portable shell that shrugs off machine-specific hazards and environment drift.",
      score: metrics.dockerFiles * 16,
    },
    {
      name: "Workflow Ward",
      kind: "passive",
      effect: "Auto-raises a line of CI sentries that intercept flaky attacks and punish broken checks.",
      score: metrics.ciWorkflows * 18,
    },
    {
      name: languagePowerName(primaryLanguage),
      kind: "field",
      effect: languagePowerEffect(primaryLanguage),
      score: 40,
    },
    {
      name: archetypeReserveName(archetype),
      kind: "field",
      effect: archetypeReserveEffect(archetype),
      score: 38,
    },
  ];

  return candidates.filter((candidate) => candidate.score > 30);
}

function languagePowerName(primaryLanguage: string) {
  switch (primaryLanguage) {
    case "TypeScript":
      return "Type Shield";
    case "JavaScript":
      return "Closure Jam";
    case "Python":
      return "Indent Mirage";
    case "Go":
      return "Goroutine Rush";
    case "Rust":
      return "Borrow Guard";
    case "Markdown":
      return "README Halo";
    default:
      return "Syntax Surge";
  }
}

function languagePowerEffect(primaryLanguage: string) {
  switch (primaryLanguage) {
    case "TypeScript":
      return "Projects a typed barrier that blocks sloppy guesses and reflects undefined nonsense.";
    case "JavaScript":
      return "Traps enemies in a nest of callbacks and fake exits until timing itself turns hostile.";
    case "Python":
      return "Bends the battlefield into clean lines, then punishes anything that breaks formation.";
    case "Go":
      return "Splits into coordinated worker bursts that pressure multiple targets at once.";
    case "Rust":
      return "Locks the arena into strict ownership lanes that make reckless attacks backfire.";
    case "Markdown":
      return "Blinds the room with polished headings and badge glare while its allies reposition.";
    default:
      return "Floods the arena with language-native tricks tailored to its home ecosystem.";
  }
}

function archetypeReserveName(archetype: MonsterArchetype) {
  switch (archetype.id) {
    case "archivist":
      return "README Roost";
    case "router":
      return "Tunnel Coil";
    case "toolsmith":
      return "Forge Chant";
    case "guardian":
      return "Sentry Glide";
    case "sludge":
      return "Backlog Bog";
    default:
      return "Repo Pulse";
  }
}

function archetypeReserveEffect(archetype: MonsterArchetype) {
  switch (archetype.id) {
    case "archivist":
      return "Settles on the tallest docs shelf and rains organized receipts onto the whole field.";
    case "router":
      return "Coils through hidden tunnels, making the whole arena feel one turn shorter.";
    case "toolsmith":
      return "Beats a ritual rhythm that sharpens every scripted action in the next exchange.";
    case "guardian":
      return "Glides above the fight and tags weak spots for instant punishment by allied checks.";
    case "sludge":
      return "Turns the ground into a backlog mire that drags clean plans down into the mess.";
    default:
      return "Charges the atmosphere with enough repo weirdness to tilt the matchup.";
  }
}
