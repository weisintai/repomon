import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { ProjectProfile } from "./types.js";

export async function readProjectProfile(repoPath: string): Promise<ProjectProfile | null> {
  const entries = await readdir(repoPath);
  const readme = entries.find((entry) => /^readme(\.(md|txt|rst))?$/i.test(entry));
  if (!readme) {
    return null;
  }

  const text = await readFile(path.join(repoPath, readme), "utf8");
  return buildProjectProfile(text);
}

function buildProjectProfile(markdown: string): ProjectProfile | null {
  const titleMatch = markdown.match(/^#\s+(.+)$/m)?.[1] ?? null;
  const title = titleMatch ? cleanMarkdown(titleMatch).replace(/\s+/g, " ").trim() || null : null;
  const cleaned = cleanMarkdown(markdown);
  if (!cleaned) {
    return null;
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(isUsefulSentence);
  const summary = sentences.slice(0, 3).join(" ").slice(0, 900) || cleaned.slice(0, 500);
  const bullets = extractBullets(markdown);
  const features = bullets.slice(0, 5);

  return {
    title,
    summary,
    purpose: findPurpose(sentences, title, features),
    audience: inferAudience(cleaned),
    features,
    domains: inferDomains(cleaned),
  };
}

function cleanMarkdown(markdown: string) {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/&middot;|&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned;
}

function extractBullets(markdown: string) {
  return markdown
    .split("\n")
    .map((line) => line.match(/^\s*[-*]\s+(.+)$/)?.[1]?.trim())
    .filter((line): line is string => Boolean(line))
    .map((line) => cleanMarkdown(line).replace(/[.:]$/, ""))
    .filter((line) => line.length > 18 && line.length < 140 && !/^https?:\/\//.test(line))
    .slice(0, 8);
}

function inferAudience(text: string) {
  const lower = text.toLowerCase();
  if (/\bdeveloper|devs|programmers|engineers\b/.test(lower)) {
    return "developers";
  }
  if (/\bdesigner|designers\b/.test(lower)) {
    return "designers";
  }
  if (/\bteam|companies|business\b/.test(lower)) {
    return "teams";
  }
  return null;
}

function inferDomains(text: string) {
  const lower = text.toLowerCase();
  const domains = [
    ["web app", /\b(web|browser|frontend|full-stack|react|next\.js)\b/],
    ["documentation", /\b(readme|docs|documentation|guide|awesome|curated)\b/],
    ["developer tool", /\b(cli|tool|framework|library|package|plugin|sdk)\b/],
    ["automation", /\b(ci|workflow|deploy|build|automation)\b/],
    ["security", /\b(security|secret|token|auth|permission)\b/],
  ] as const;

  return domains.filter(([, pattern]) => pattern.test(lower)).map(([domain]) => domain);
}

function findPurpose(sentences: string[], title: string | null, features: string[]) {
  const lowerTitle = title?.toLowerCase();
  return (
    sentences.find(
      (sentence) =>
        /\b(is|lets|enables|helps|provides|allows|creates|builds)\b/i.test(sentence) &&
        !/^(check out|special thanks|sponsor|sponsors|supported by)\b/i.test(sentence) &&
        (!features.length || (lowerTitle ? sentence.toLowerCase().includes(lowerTitle) : false)),
    ) ?? null
  );
}

function isUsefulSentence(sentence: string) {
  return (
    sentence.length > 40 &&
    !/^(npm|pnpm|yarn|bun|install|usage|example|examples|sponsor|sponsors|special thanks)\b/i.test(sentence)
  );
}
