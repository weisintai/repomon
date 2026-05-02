export type JobState =
  | "queued"
  | "cloning"
  | "scanning"
  | "scoring"
  | "generating_lore"
  | "done"
  | "failed";

export type ParsedRepo = {
  owner: string;
  name: string;
  url: string;
  cloneTarget: string;
};

export type RepoMetadata = {
  owner: string | null;
  name: string;
  url: string | null;
  analyzedAt: string;
  primaryLanguage: string;
  projectSummary: string | null;
};

export type RepoStats = {
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  slop: number;
  ritualComplexity: number;
  forbiddenKnowledge: number;
};

export type EvidenceGroup = {
  category: string;
  lines: string[];
};

export type Lore = {
  name: string;
  type: string;
  nature: string;
  ability: string;
  move: string;
  text: string;
};

export type ScanMetrics = {
  totalFiles: number;
  scannedTextFiles: number;
  totalBytes: number;
  totalLines: number;
  longFiles500: number;
  longFiles1000: number;
  largeJsonFiles: number;
  configFiles: number;
  packageManagerFiles: number;
  packageScripts: number;
  dockerFiles: number;
  ciWorkflows: number;
  testFiles: number;
  readmeBytes: number;
  envLikeFiles: number;
  keywordCounts: Record<string, number>;
  topKeywordFiles: Record<string, string[]>;
  languageCounts: Record<string, number>;
};

export type ToolResults = {
  sccAvailable: boolean;
  gitleaksAvailable: boolean;
  jscpdAvailable: boolean;
  duplicateBlocks: number;
  gitleaksFindings: number;
  languages: Record<string, { files: number; lines: number }>;
};

export type RepoAnalysisResult = {
  metadata: RepoMetadata;
  metrics: ScanMetrics;
  tools: ToolResults;
  stats: RepoStats;
  sprite: string;
  evidence: EvidenceGroup[];
  lore: Lore;
};

export type JobResponse = {
  jobId: string;
  status: JobState;
  repo: {
    owner: string;
    name: string;
    url: string;
  };
  result: RepoAnalysisResult | null;
  error: string | null;
};

export function parseGitHubRepo(value: string): ParsedRepo | null {
  const trimmed = value.trim().replace(/^https?:\/\//, "").replace(/\.git$/, "");
  const githubPrefix = "github.com/";
  const withoutHost = trimmed.startsWith(githubPrefix) ? trimmed.slice(githubPrefix.length) : trimmed;
  const [owner, name, ...rest] = withoutHost.split("/").filter(Boolean);

  if (!owner || !name || rest.length > 0) {
    return null;
  }

  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner) ||
    !/^[A-Za-z0-9._-]+$/.test(name)
  ) {
    return null;
  }

  return {
    owner,
    name,
    url: `https://github.com/${owner}/${name}`,
    cloneTarget: `${owner}/${name}`,
  };
}
