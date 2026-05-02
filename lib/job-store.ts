import "server-only";

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import type { JobResponse, JobState, ParsedRepo, RepoAnalysisResult } from "./repomon";

type InternalJob = JobResponse & {
  createdAt: number;
  timers: NodeJS.Timeout[];
};

const jobFlow: JobState[] = ["cloning", "scanning", "scoring", "generating_lore"];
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
    timers: [],
  };

  jobs.set(id, job);
  scheduleStatusProgression(job);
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

function scheduleStatusProgression(job: InternalJob) {
  jobFlow.forEach((status, index) => {
    const timer = setTimeout(() => {
      if (job.status !== "done" && job.status !== "failed") {
        job.status = status;
      }
    }, index * 1_100);
    job.timers.push(timer);
  });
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
      stderr += chunk.toString("utf8");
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
        clearJobTimers(job);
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
  job.error = message;
  clearJobTimers(job);
}

function clearJobTimers(job: InternalJob) {
  for (const timer of job.timers) {
    clearTimeout(timer);
  }
  job.timers = [];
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
  const cleaned = stderr.trim().split("\n").slice(-8).join("\n");
  return cleaned || `Analyzer container exited with code ${code ?? "unknown"}.`;
}

function pruneOldJobs() {
  const cutoff = Date.now() - 30 * 60 * 1_000;
  for (const [id, job] of jobs.entries()) {
    if (job.createdAt < cutoff) {
      clearJobTimers(job);
      jobs.delete(id);
    }
  }
}
