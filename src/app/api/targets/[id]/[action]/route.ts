import { NextResponse } from "next/server";
import { worker } from "@/lib/worker";

export async function POST(_: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await params;
  if (!["retry", "mark-published"].includes(action)) return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  try {
    return NextResponse.json(await worker(`/targets/${id}/${action}`, { method: "POST" }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
