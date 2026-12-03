import { fetchAttachment, trelloConfigured } from "@/lib/trello/client";

/** Proxy dos anexos do Trello (o download exige a chave, que fica só no servidor). */
export async function GET(_req: Request, ctx: { params: Promise<{ cardId: string; attachmentId: string; name: string }> }) {
  const { cardId, attachmentId, name } = await ctx.params;

  if (!trelloConfigured()) {
    const hue = [...attachmentId].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 0);
    const label = decodeURIComponent(name).replace(/[<&>]/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 45%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 80% 30%)"/></linearGradient></defs>
<rect width="1080" height="1350" fill="url(#g)"/><text x="540" y="690" font-family="sans-serif" font-size="80" fill="white" text-anchor="middle">${label}</text></svg>`;
    return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
  }

  const res = await fetchAttachment(cardId, attachmentId, decodeURIComponent(name));
  if (!res.ok || !res.body) return new Response("Anexo não encontrado", { status: res.status || 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
