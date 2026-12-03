import { NextResponse } from "next/server";
import { worker, workerConfigured } from "@/lib/worker";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  if (!workerConfigured()) return NextResponse.json([]);
  const { id } = await params;
  try {
    return NextResponse.json(await worker<string[]>(`/clients/${encodeURIComponent(id)}/accounts`));
  } catch {
    return NextResponse.json([]);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return NextResponse.json(await worker(`/clients/${encodeURIComponent(id)}/accounts`, { method: "PUT", body: await req.json() }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
