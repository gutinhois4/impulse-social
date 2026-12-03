import { NextResponse } from "next/server";
import { worker } from "@/lib/worker";

/** Link de uso único para o "Entrar com Instagram" (login direto da conta do cliente). */
export async function GET() {
  try {
    const { url } = await worker<{ url: string }>("/oauth-link?kind=instagram", { method: "POST" });
    return NextResponse.redirect(url);
  } catch (e) {
    return new NextResponse(`Erro: ${(e as Error).message}`, { status: 500 });
  }
}
