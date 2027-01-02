import { guard } from "../../guard.mjs";
import { syncArtifacts, SyncError } from "../../github-sync.mjs";

export async function POST(req) {
  const blocked = guard(req, 8192);
  if (blocked) return blocked;
  const headers = { "Cache-Control": "no-store" };
  try {
    const result = await syncArtifacts(
      await req.json(),
      process.env.DIFFQUAY_GITHUB_TOKEN,
    );
    return Response.json(result, { headers });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof SyncError
            ? e.message
            : "GitHub sync unavailable. Check the connection and retry.",
      },
      { status: e instanceof SyncError ? 400 : 502, headers },
    );
  }
}
