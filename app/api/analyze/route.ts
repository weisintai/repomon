import { createAnalysisJob } from "@/lib/job-store";
import { parseGitHubRepo } from "@/lib/repomon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected JSON body." }, { status: 400 });
  }

  const repoUrl = typeof body === "object" && body !== null && "repoUrl" in body ? body.repoUrl : null;
  if (typeof repoUrl !== "string") {
    return Response.json({ error: "repoUrl must be a string." }, { status: 400 });
  }

  const repo = parseGitHubRepo(repoUrl);
  if (!repo) {
    return Response.json(
      { error: "Only public GitHub repos like owner/repo or github.com/owner/repo can enter the lab." },
      { status: 400 },
    );
  }

  const job = createAnalysisJob(repo);
  return Response.json({ jobId: job.jobId, status: job.status });
}
