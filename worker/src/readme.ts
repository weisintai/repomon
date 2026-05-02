import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export async function readProjectSummary(repoPath: string) {
  const entries = await readdir(repoPath);
  const readme = entries.find((entry) => /^readme(\.(md|txt|rst))?$/i.test(entry));
  if (!readme) {
    return null;
  }

  const text = await readFile(path.join(repoPath, readme), "utf8");
  return summarizeReadme(text);
}

function summarizeReadme(markdown: string) {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[[^\]]+]\(([^)]+)\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence.length > 40 && !/^(npm|pnpm|yarn|install|usage)\b/i.test(sentence))
    .slice(0, 3);

  const summary = sentences.join(" ");
  return summary ? summary.slice(0, 900) : cleaned.slice(0, 500) || null;
}
