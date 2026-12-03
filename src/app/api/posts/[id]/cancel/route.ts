import { NextResponse } from "next/server";
import { worker } from "@/lib/worker";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await worker(`/posts/${id}/cancel`, { method: "POST" }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
