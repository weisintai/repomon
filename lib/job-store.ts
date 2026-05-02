import "server-only";

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import type { JobResponse, JobState, ParsedRepo, RepoAnalysisResult } from "./repomon";

type InternalJob = JobResponse & {
  createdAt: number;
};

const maxOutputBytes = 16_000_000;
const jobTimeoutMs = 180_000;

const store = globalThis as typeof globalThis & {
  __repomonJobs?: Map<string, InternalJob>;
};

const jobs = store.__repomonJobs ?? new Map<string, InternalJob>();
store.__repomonJobs = jobs;

export function createAnalysisJob(repo: ParsedRepo) {
  const id = crypto.randomUUID();
  const job: InternalJob = {
    jobId: id,
    status: "queued",
    repo: {
      owner: repo.owner,
      name: repo.name,
      url: repo.url,
    },
    result: null,
    error: null,
    createdAt: Date.now(),
  };

  jobs.set(id, job);
  runDockerAnalyzer(job, repo).catch((error: unknown) => {
    failJob(job, error instanceof Error ? error.message : String(error));
  });

  pruneOldJobs();
  return serializeJob(job);
}

export function getAnalysisJob(id: string) {
  const job = jobs.get(id);
  return job ? serializeJob(job) : null;
}

function runDockerAnalyzer(job: InternalJob, repo: ParsedRepo) {
  return new Promise<void>((resolve, reject) => {
    const image = process.env.REPOMON_ANALYZER_IMAGE ?? "repomon-worker";
    const args = ["run", "--rm"];
    if (process.env.OPENAI_API_KEY) {
      args.push("-e", "OPENAI_API_KEY");
    }
    if (process.env.OPENAI_MODEL) {
      args.push("-e", "OPENAI_MODEL");
    }
    args.push(image, repo.cloneTarget);

    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let outputBytes = 0;

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Analyzer timed out after 180 seconds."));
    }, jobTimeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > maxOutputBytes) {
        child.kill("SIGKILL");
        reject(new Error("Analyzer output exceeded the safety cap."));
        return;
      }

      stdout += chunk.toString("utf8");
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      applyStatusEvents(job, text);
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(summarizeDockerError(stderr, code)));
        return;
      }

      try {
        job.result = extractResult(stdout);
        job.status = "done";
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}

function extractResult(stdout: string): RepoAnalysisResult {
  const jsonStart = stdout.indexOf("{");
  const jsonEnd = stdout.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
    throw new Error("Analyzer did not emit JSON.");
  }

  return JSON.parse(stdout.slice(jsonStart, jsonEnd + 1)) as RepoAnalysisResult;
}

function failJob(job: InternalJob, message: string) {
  job.status = "failed";
  job.error = classifyAnalyzerError(message);
}

function serializeJob(job: InternalJob): JobResponse {
  return {
    jobId: job.jobId,
    status: job.status,
    repo: job.repo,
    result: job.result,
    error: job.error,
  };
}

function summarizeDockerError(stderr: string, code: number | null) {
  const cleaned = stderr
    .trim()
    .split("\n")
    .filter((line) => !line.startsWith("REPOMON_STATUS "))
    .slice(-8)
    .join("\n");
  return cleaned || `Analyzer container exited with code ${code ?? "unknown"}.`;
}

function pruneOldJobs() {
  const cutoff = Date.now() - 30 * 60 * 1_000;
  for (const [id, job] of jobs.entries()) {
    if (job.createdAt < cutoff) {
      jobs.delete(id);
    }
  }
}

function applyStatusEvents(job: InternalJob, chunk: string) {
  for (const line of chunk.split("\n")) {
    if (!line.startsWith("REPOMON_STATUS ")) {
      continue;
    }

    const match = line.match(/"status":"(queued|cloning|scanning|scoring|generating_lore)"/);
    if (match?.[1]) {
      job.status = match[1] as JobState;
    }
  }
}

function classifyAnalyzerError(message: string) {
  if (/repository not found|not found|could not read from remote repository/i.test(message)) {
    return "Repo not found or not public. Check owner/name and visibility.";
  }

  if (/timed out|timeout/i.test(message)) {
    return "Analyzer timed out. Repo may be too large for this cage.";
  }

  if (/Cannot connect to the Docker daemon|docker: command not found|spawn docker ENOENT/i.test(message)) {
    return "Docker is unavailable. Start Docker, then retry capture.";
  }

  if (/OPENAI|model|api key/i.test(message)) {
    return "LLM lore failed. Static scan survived; retry or check model config.";
  }

  return message
    .split("\n")
    .filter((line) => !line.startsWith("REPOMON_STATUS "))
    .slice(-4)
    .join("\n");
}
