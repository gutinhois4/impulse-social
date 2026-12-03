import { NextResponse } from "next/server";
import { worker } from "@/lib/worker";

/** Gera um link de uso único e redireciona para o login da Meta. */
export async function GET() {
  try {
    const { url } = await worker<{ url: string }>("/oauth-link", { method: "POST" });
    return NextResponse.redirect(url);
  } catch (e) {
    return new NextResponse(`Erro: ${(e as Error).message}`, { status: 500 });
  }
}
