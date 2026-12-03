import { NextResponse } from "next/server";
import { worker } from "@/lib/worker";

export async function POST() {
  try {
    return NextResponse.json(await worker("/test-alert", { method: "POST" }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
