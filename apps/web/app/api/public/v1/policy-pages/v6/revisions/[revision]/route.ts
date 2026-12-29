import { NextResponse } from "next/server";
import { v6PagesResponse } from "@/lib/v6-pages-response";
import { readPublishedV6Revision } from "@/lib/policy-v6-published";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ revision: string }> }) {
  const { revision: rawRevision } = await params;
  const revision = rawRevision.replace(/\.json$/, "");
  const data = readPublishedV6Revision(revision);
  if (!data) return NextResponse.json({ error: "Revision not found" }, { status: 404 });
  return v6PagesResponse(data, request.signal);
}
