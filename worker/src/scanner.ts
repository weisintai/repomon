import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { ScanMetrics } from "./types.js";

const ignoredDirs = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".nuxt",
  "coverage",
  "vendor",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".turbo",
  ".cache",
]);

const keywords = [
  "TODO",
  "FIXME",
  "HACK",
  "XXX",
  "temporary",
  "quick fix",
  "for now",
  "do not touch",
  "works on my machine",
  "legacy",
  "console.log",
  "print(",
  "debugger",
  "eslint-disable",
  "ts-ignore",
  "@ts-ignore",
  "any",
  "sleep(",
  "password",
  "secret",
  "private_key",
  "id_rsa",
  "final_final",
];

const configFilePatterns = [
  /^\.?[^/]*(config|rc)\.[cm]?[jt]s$/,
  /^\.?[^/]*(config|rc)\.(json|ya?ml|toml)$/,
  /^tsconfig.*\.json$/,
  /^eslint\.config\.[cm]?[jt]s$/,
  /^Dockerfile$/,
  /^docker-compose\.ya?ml$/,
  /^compose\.ya?ml$/,
  /^Makefile$/,
];

const packageManagerFiles = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "Gemfile.lock",
  "poetry.lock",
  "uv.lock",
]);

const textExtensions = new Set([
  ".c",
  ".cc",
  ".cpp",
  ".cs",
  ".css",
  ".go",
  ".graphql",
  ".h",
  ".html",
  ".java",
  ".js",
  ".json",
  ".jsx",
  ".kt",
  ".lua",
  ".md",
  ".mjs",
  ".php",
  ".py",
  ".rb",
  ".rs",
  ".scss",
  ".sh",
  ".sql",
  ".svelte",
  ".swift",
  ".toml",
  ".ts",
  ".tsx",
  ".txt",
  ".vue",
  ".xml",
  ".yaml",
  ".yml",
]);

const maxTextFileBytes = 1_000_000;
const maxFilesScanned = 20_000;

export async function scanRepo(root: string): Promise<ScanMetrics> {
  const metrics: ScanMetrics = {
    totalFiles: 0,
    scannedTextFiles: 0,
    totalBytes: 0,
    totalLines: 0,
    longFiles500: 0,
    longFiles1000: 0,
    largeJsonFiles: 0,
    configFiles: 0,
    packageManagerFiles: 0,
    packageScripts: 0,
    dockerFiles: 0,
    ciWorkflows: 0,
    testFiles: 0,
    readmeBytes: 0,
    envLikeFiles: 0,
    topLongFiles: [],
    topConfigFiles: [],
    topEnvFiles: [],
    keywordCounts: Object.fromEntries(keywords.map((keyword) => [keyword, 0])),
    topKeywordFiles: Object.fromEntries(keywords.map((keyword) => [keyword, []])),
    languageCounts: {},
  };

  await walk(root, root, metrics);
  return metrics;
}

async function walk(root: string, current: string, metrics: ScanMetrics) {
  if (metrics.totalFiles >= maxFilesScanned) {
    return;
  }

  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    if (metrics.totalFiles >= maxFilesScanned) {
      return;
    }

    const fullPath = path.join(current, entry.name);
    const relativePath = path.relative(root, fullPath);

    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) {
        await walk(root, fullPath, metrics);
      }
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    metrics.totalFiles += 1;

    const stat = await lstat(fullPath);
    metrics.totalBytes += stat.size;
    collectFileSignals(relativePath, entry.name, stat.size, metrics);

    if (!shouldScanText(entry.name, stat.size)) {
      continue;
    }

    const buffer = await readFile(fullPath);
    if (buffer.includes(0)) {
      continue;
    }

    const text = buffer.toString("utf8");
    metrics.scannedTextFiles += 1;
    const lineCount = countLines(text);
    metrics.totalLines += lineCount;
    collectTextSignals(relativePath, entry.name, text, lineCount, metrics);
  }
}

function collectFileSignals(
  relativePath: string,
  fileName: string,
  size: number,
  metrics: ScanMetrics,
) {
  const lowerName = fileName.toLowerCase();
  const normalizedPath = relativePath.split(path.sep).join("/");

  if (configFilePatterns.some((pattern) => pattern.test(fileName))) {
    metrics.configFiles += 1;
    pushReceipt(metrics.topConfigFiles, relativePath);
  }

  if (packageManagerFiles.has(fileName)) {
    metrics.packageManagerFiles += 1;
  }

  if (fileName === "Dockerfile" || lowerName.includes("docker-compose")) {
    metrics.dockerFiles += 1;
  }

  if (normalizedPath.startsWith(".github/workflows/")) {
    metrics.ciWorkflows += 1;
  }

  if (isTestFile(normalizedPath)) {
    metrics.testFiles += 1;
  }

  if (lowerName === "readme.md" || lowerName === "readme") {
    metrics.readmeBytes = Math.max(metrics.readmeBytes, size);
  }

  if (/^\.env($|\.|-)|\.env\./.test(fileName) || fileName.endsWith(".env")) {
    metrics.envLikeFiles += 1;
    pushReceipt(metrics.topEnvFiles, relativePath);
  }

  if (lowerName.endsWith(".json") && size > 500_000) {
    metrics.largeJsonFiles += 1;
  }

  const extension = path.extname(fileName).slice(1) || fileName;
  metrics.languageCounts[extension] = (metrics.languageCounts[extension] ?? 0) + 1;
}

function collectTextSignals(
  relativePath: string,
  fileName: string,
  text: string,
  lineCount: number,
  metrics: ScanMetrics,
) {
  if (lineCount > 500) {
    metrics.longFiles500 += 1;
    pushReceipt(metrics.topLongFiles, `${relativePath} (${lineCount} lines)`);
  }

  if (lineCount > 1_000) {
    metrics.longFiles1000 += 1;
  }

  if (fileName === "package.json") {
    metrics.packageScripts += countPackageScripts(text);
  }

  const lowerText = text.toLowerCase();
  for (const keyword of keywords) {
    const haystack = keyword === keyword.toUpperCase() ? text : lowerText;
    const needle = keyword === keyword.toUpperCase() ? keyword : keyword.toLowerCase();
    const count = countOccurrences(haystack, needle);
    if (count === 0) {
      continue;
    }

    metrics.keywordCounts[keyword] += count;
    const files = metrics.topKeywordFiles[keyword];
    if (files && files.length < 8) {
      files.push(`${relativePath} (${count})`);
    }
  }
}

function shouldScanText(fileName: string, size: number) {
  if (size > maxTextFileBytes) {
    return false;
  }

  if (packageManagerFiles.has(fileName) || fileName.endsWith(".tsbuildinfo")) {
    return false;
  }

  return textExtensions.has(path.extname(fileName).toLowerCase()) || fileName === "Dockerfile";
}

function countLines(text: string) {
  if (text.length === 0) {
    return 0;
  }

  return text.split("\n").length;
}

function countOccurrences(text: string, needle: string) {
  let count = 0;
  let index = text.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = text.indexOf(needle, index + needle.length);
  }
  return count;
}

function countPackageScripts(text: string) {
  try {
    const parsed = JSON.parse(text) as { scripts?: Record<string, unknown> };
    return parsed.scripts ? Object.keys(parsed.scripts).length : 0;
  } catch {
    return 0;
  }
}

function isTestFile(relativePath: string) {
  return (
    /(^|\/)(__tests__|tests?|spec)\//.test(relativePath) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(relativePath) ||
    /(^|\/)test_.*\.py$/.test(relativePath)
  );
}

function pushReceipt(target: string[], value: string) {
  if (target.length < 8) {
    target.push(value);
  }
}
