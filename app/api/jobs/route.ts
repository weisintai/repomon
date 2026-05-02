import { listRepomonRoster } from "@/lib/job-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedLimit = Number(searchParams.get("limit") ?? "24");
  const limit = Number.isFinite(requestedLimit) ? Math.max(2, Math.min(48, requestedLimit)) : 24;

  return Response.json({ jobs: listRepomonRoster(limit) });
}
