import { NextResponse } from "next/server";
import { worker, workerConfigured, type Account } from "@/lib/worker";

export async function GET() {
  if (!workerConfigured()) return NextResponse.json({ configured: false, accounts: [] });
  try {
    return NextResponse.json({ configured: true, accounts: await worker<Account[]>("/accounts") });
  } catch (e) {
    return NextResponse.json({ configured: true, accounts: [], error: (e as Error).message });
  }
}
