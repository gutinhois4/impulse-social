import { NextResponse } from "next/server";
import { worker, workerConfigured, type ScheduledTarget } from "@/lib/worker";

export async function GET(req: Request) {
  if (!workerConfigured()) return NextResponse.json([]);
  const boardId = new URL(req.url).searchParams.get("boardId");
  try {
    return NextResponse.json(await worker<ScheduledTarget[]>(`/posts${boardId ? `?boardId=${encodeURIComponent(boardId)}` : ""}`));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
