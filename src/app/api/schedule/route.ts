import { NextResponse } from "next/server";
import { listPosts } from "@/lib/trello/client";
import { worker } from "@/lib/worker";
import { checkFile, downloadMedia, downloadUrl, toJpeg, uploadToR2, type FileData } from "@/lib/media";
import type { PostFormat } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

interface Body {
  boardId: string;
  cardId: string;
  format: PostFormat;
  accountIds: string[];
  mode: "agendar" | "agora";
}

export async function POST(req: Request) {
  try {
    const b = (await req.json()) as Body;
    const post = (await listPosts(b.boardId)).find((p) => p.id === b.cardId);
    if (!post) return NextResponse.json({ error: "Card não encontrado no Trello" }, { status: 404 });
    if (post.status === "producao") return NextResponse.json({ error: "Este card ainda está com a etiqueta de produção" }, { status: 400 });
    if (b.mode === "agendar" && !post.scheduledAt) return NextResponse.json({ error: "O título do card não tem data/hora no padrão DD.MM- Dia HHH" }, { status: 400 });
    if (b.mode === "agendar" && Date.parse(post.scheduledAt!) < Date.now() - 60_000)
      return NextResponse.json({ error: "O horário deste post já passou. Use \"Postar agora\" ou corrija o título no Trello." }, { status: 400 });
    if (!post.media.length) return NextResponse.json({ error: "O card não tem mídia" }, { status: 400 });
    if (!b.accountIds?.length) return NextResponse.json({ error: "Marque pelo menos uma rede" }, { status: 400 });

    // 1) Baixa as mídias (Trello / Drive) e converte imagens para JPEG
    const video = post.media.find((m) => m.kind === "video");
    const items = video ? [video] : b.format === "carrossel" ? post.media : [post.media[0]];
    const files: { f: FileData; kind: "image" | "video" }[] = [];
    for (const item of items) {
      let f = await downloadMedia(item);
      if (item.kind === "image") f = await toJpeg(f);
      const problem = checkFile(f, item.kind);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      files.push({ f, kind: item.kind });
    }
    let cover: FileData | null = null;
    if (video && post.coverUrl && b.format === "reels") cover = await toJpeg(await downloadUrl(post.coverUrl, "capa"));

    // 2) Envia para o armazenamento (R2) por links temporários
    const all = [...files.map((x) => x.f), ...(cover ? [cover] : [])];
    const slots = await worker<{ key: string; uploadUrl: string }[]>("/uploads", { method: "POST", body: { files: all.map((f) => ({ name: f.name })) } });
    await Promise.all(all.map((f, i) => uploadToR2(slots[i].uploadUrl, f)));

    // 3) Registra no despertador
    const created = await worker<{ id: string }>("/posts", {
      method: "POST",
      body: {
        boardId: b.boardId,
        trelloCardId: post.id,
        title: post.rawTitle,
        scheduledAt: b.mode === "agora" ? new Date().toISOString() : post.scheduledAt,
        format: b.format,
        caption: post.caption,
        media: files.map((x, i) => ({ key: slots[i].key, kind: x.kind })),
        coverKey: cover ? slots[files.length].key : undefined,
        accountIds: b.accountIds,
      },
    });
    return NextResponse.json({ ok: true, id: created.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
