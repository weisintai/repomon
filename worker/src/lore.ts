import { openai } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { buildFallbackLore } from "./scoring.js";
import type { EvidenceGroup, Lore, MonsterArchetype, ProjectProfile, RepoStats } from "./types.js";

export type LoreResult = {
  lore: Lore;
  mode: "ai" | "fallback";
  reason: string | null;
};

const styleExamples = [
  {
    input: "repo: react, traits: component forest, old magic, crowded helpers",
    output: {
      name: "Reactaur",
      type: "JavaScript / Component",
      nature: "Restless",
      ability: "Hook Shed",
      move: "Component Pounce",
      text: "Reactaur rustles through component trees, leaving tiny hooks caught on every branch. It looks friendly from a distance, but startle it with a refactor and the whole forest rerenders.",
    },
  },
  {
    input: "repo: next.js, traits: routing tunnels, build rituals, fresh commits",
    output: {
      name: "Nextwyrm",
      type: "TypeScript / Routing",
      nature: "Impatient",
      ability: "Hot Reload",
      move: "Route Snap",
      text: "Nextwyrm lives between routes, blinking pages into existence before anyone sees it move. It hoards build charms under its scales and hisses whenever a cache goes stale.",
    },
  },
  {
    input: "repo: awesome, traits: markdown hoard, lists, badges",
    output: {
      name: "Awesomon",
      type: "Markdown / Hoard",
      nature: "Curious",
      ability: "Badge Magnet",
      move: "List Avalanche",
      text: "Awesomon waddles through README shelves, collecting shiny badges and suspiciously perfect headings. It never attacks directly; it simply adds one more link until the page becomes a maze.",
    },
  },
];

const loreSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(28)
    .describe("A punchy monster name inspired by the repository name. Blend, mutate, or pun on the repo name."),
  type: z.string().min(1).max(36).describe("Two short type labels separated by /, like Markdown / Ritual."),
  nature: z.string().min(1).max(24).describe("One short personality trait."),
  ability: z.string().min(1).max(28).describe("A short ability name only. No explanation, punctuation, or sentence."),
  move: z.string().min(1).max(32).describe("A short signature move name only. No command longer than four words."),
  text: z.string().min(1).max(320).describe("Two funny sentences under 65 words total."),
});

export async function generateLore(input: {
  repoName: string;
  primaryLanguage: string;
  projectProfile: ProjectProfile | null;
  archetype: MonsterArchetype;
  stats: RepoStats;
  evidence: EvidenceGroup[];
}): Promise<LoreResult> {
  const baseFallback = buildFallbackLore(
    input.repoName,
    input.primaryLanguage,
    input.stats,
    input.archetype,
    input.projectProfile,
  );
  const fallback = {
    ...baseFallback,
    name: nameFromRepo(input.repoName, baseFallback.name),
  };
  if (!process.env.OPENAI_API_KEY) {
    emitLoreMode("fallback", "missing_key");
    return { lore: fallback, mode: "fallback", reason: "missing_key" };
  }

  try {
    const { object } = await generateObject({
      model: openai(process.env.OPENAI_MODEL ?? "gpt-5-mini"),
      schema: loreSchema,
      system:
        "Generate a RepoMon monster card. Match the taste of the examples: vivid creature behavior, one concrete visual gag, affectionate developer humor. The name must visibly derive from the repository name by punning, mutating, suffixing, or blending it. Never use a generic code smell name unless it contains the repo-name root. Write like a tiny creature field guide, not an audit summary. Do not list numeric stats, raw counts, camelCase stat names, or report language. Do not claim code was executed. Do not reveal or invent secret values. Avoid em dashes. Ability and move must be title-like labels, not explanations.",
      prompt: JSON.stringify({
        repoName: input.repoName,
        primaryLanguage: input.primaryLanguage,
        projectProfile: input.projectProfile,
        archetype: input.archetype,
        traits: buildLoreTraits(input.stats, input.evidence),
        examples: styleExamples,
        constraints: {
          name: `must visibly include, mutate, or pun on "${input.repoName}". Do not use a generic code smell name unless it also contains the repo-name root.`,
          type: `two-part type ending with ${input.archetype.typeTrait}`,
          nature: `use or riff on ${input.archetype.nature}`,
          ability: `2-3 word ability name only; should fit ${input.archetype.ability}`,
          move: `2-3 word move name only; should fit ${input.archetype.move}`,
          text: "two vivid field-guide sentences under 55 words; first reflect the actual project purpose/features from projectProfile, then weave in the archetype behavior and one code-smell trait; no stat names, no numbers, no report wording; do not copy the examples",
        },
      }),
      temperature: 0.8,
      abortSignal: AbortSignal.timeout(30_000),
    });

    emitLoreMode("ai", null);
    return {
      mode: "ai",
      reason: null,
      lore: {
        ...object,
        name: nameFromRepo(input.repoName, object.name),
        ability: compactLabel(object.ability, fallback.ability, 28),
        move: compactLabel(object.move, fallback.move, 32),
        text: cleanLoreText(object.text, fallback.text),
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    emitLoreMode("fallback", reason);
    return { lore: fallback, mode: "fallback", reason };
  }
}

export function emitLoreBootLog() {
  process.stderr.write(
    `REPOMON_LORE ${JSON.stringify({
      event: "boot",
      hasOpenAIKey: Boolean(process.env.OPENAI_API_KEY),
      model: process.env.OPENAI_MODEL ?? "gpt-5-mini",
    })}\n`,
  );
}

function emitLoreMode(mode: "ai" | "fallback", reason: string | null) {
  process.stderr.write(`REPOMON_LORE ${JSON.stringify({ event: "mode", mode, reason })}\n`);
}

function compactLabel(value: string, fallback: string, maxLength: number) {
  const [label] = value.split(/\s(?:-|–|—|draws|flings|keeps|with|that|who|which|to|and)\s|[.,;:]/i);
  const words = titleCase(label).split(/\s+/).slice(0, 3).join(" ");

  return words ? words.slice(0, maxLength).trim() : fallback;
}

function cleanLoreText(value: string, fallback: string) {
  if (/\b(HP|SPD|ATK|DEF|Slop|Ritual Complexity|Forbidden Knowledge|forbiddenKnowledge)\b/i.test(value)) {
    return fallback;
  }

  if (/\d{2,}/.test(value)) {
    return fallback;
  }

  return value.trim();
}

function buildLoreTraits(stats: RepoStats, evidence: EvidenceGroup[]) {
  const traits = [
    stats.slop > 70 ? "messy but lively code smell aura" : "surprisingly tidy habits",
    stats.ritualComplexity > 60 ? "many setup rituals and config charms" : "low-ceremony movement",
    stats.forbiddenKnowledge > 40 ? "censored forbidden artifacts nearby" : "keeps secrets mostly out of sight",
    stats.defense > 55 ? "protected by tests or automation" : "soft underbelly around maintainability",
    stats.speed > 60 ? "quick and skittish" : "heavy-footed and deliberate",
  ];

  const hints = evidence.flatMap((group) =>
    group.lines.slice(0, 2).map((line) => line.replace(/\d+/g, "several").replace(/\b0\b/g, "no")),
  );

  return [...traits, ...hints].slice(0, 10);
}

function nameFromRepo(repoName: string, generatedName: string) {
  const cleanRepo = repoName.replace(/[^A-Za-z0-9]/g, "");
  const cleanGenerated = generatedName.replace(/[^A-Za-z0-9]/g, "");
  if (!cleanRepo || sharesPrefix(cleanRepo, cleanGenerated)) {
    return generatedName;
  }

  const base = cleanRepo.slice(0, Math.min(cleanRepo.length, 10));
  const suffix = generatedName.match(/[A-Z][a-z]+$/)?.[0] ?? "mon";
  return `${titleCase(base)}${suffix}`.slice(0, 28);
}

function sharesPrefix(left: string, right: string) {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  return a.slice(0, 4) === b.slice(0, 4) || b.includes(a.slice(0, 5));
}

function titleCase(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
