import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ToolResults } from "./types.js";

const execFileAsync = promisify(execFile);

export async function runToolAnalyzers(repoPath: string): Promise<ToolResults> {
  const [scc, gitleaks, jscpd] = await Promise.all([
    runScc(repoPath),
    runGitleaks(repoPath),
    runJscpd(repoPath),
  ]);

  return {
    sccAvailable: scc.available,
    gitleaksAvailable: gitleaks.available,
    jscpdAvailable: jscpd.available,
    duplicateBlocks: jscpd.duplicateBlocks,
    gitleaksFindings: gitleaks.findings,
    languages: scc.languages,
  };
}

async function runScc(repoPath: string) {
  try {
    const { stdout } = await execFileAsync("scc", ["--format", "json", repoPath], {
      timeout: 30_000,
      maxBuffer: 20_000_000,
    });
    const parsed = JSON.parse(stdout) as Array<Record<string, unknown>>;
    const languages: ToolResults["languages"] = {};

    for (const entry of parsed) {
      const language = String(entry.Name ?? entry.Language ?? "Unknown");
      const files = toNumber(entry.Count ?? entry.Files);
      const lines = toNumber(entry.Lines ?? entry.Code ?? entry.Bytes);
      if (language && language !== "Total") {
        languages[language] = { files, lines };
      }
    }

    return { available: true, languages };
  } catch {
    return { available: false, languages: {} };
  }
}

async function runGitleaks(repoPath: string) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "repomon-gitleaks-"));
  const reportPath = path.join(tempDir, "report.json");

  try {
    await execFileAsync(
      "gitleaks",
      ["detect", "--source", repoPath, "--report-format", "json", "--report-path", reportPath, "--redact", "--no-git"],
      { timeout: 45_000, maxBuffer: 8_000_000 },
    );
  } catch {
    // gitleaks exits non-zero when leaks are found; the report is still usable.
  }

  try {
    const raw = await readFile(reportPath, "utf8");
    const parsed = JSON.parse(raw) as unknown[];
    return { available: true, findings: Array.isArray(parsed) ? parsed.length : 0 };
  } catch {
    return { available: false, findings: 0 };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function runJscpd(repoPath: string) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "repomon-jscpd-"));

  try {
    await execFileAsync(
      "pnpm",
      [
        "exec",
        "jscpd",
        repoPath,
        "--reporters",
        "json",
        "--output",
        tempDir,
        "--silent",
        "--ignore",
        "**/.git/**,**/node_modules/**,**/dist/**,**/build/**,**/.next/**,**/coverage/**,**/vendor/**",
      ],
      { timeout: 45_000, maxBuffer: 16_000_000 },
    );

    const raw = await readFile(path.join(tempDir, "jscpd-report.json"), "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return { available: true, duplicateBlocks: extractCloneCount(parsed) };
  } catch {
    return { available: false, duplicateBlocks: 0 };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

function toNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function extractCloneCount(report: Record<string, unknown>) {
  const statistics = report.statistics as Record<string, unknown> | undefined;
  const total = statistics?.total as Record<string, unknown> | undefined;
  const clones = total?.clones ?? total?.duplicatedLines;
  if (typeof clones === "number") {
    return clones;
  }

  const duplicates = report.duplicates;
  return Array.isArray(duplicates) ? duplicates.length : 0;
}
