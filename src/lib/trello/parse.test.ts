import { describe, expect, it } from "vitest";
import { cardToPost, inferYear, parseTitle, splitDescription, type TrelloCard } from "./parse";

describe("parseTitle", () => {
  it("lê data e hora simples", () => {
    expect(parseTitle("03.12- Qui 18H")).toEqual({ day: 3, month: 12, hour: 18, minute: 0, name: null });
  });
  it("lê nome depois do |", () => {
    expect(parseTitle("21.12- Seg 10H | O caminho da fruta até o suco")).toMatchObject({
      day: 21, month: 12, hour: 10, name: "O caminho da fruta até o suco",
    });
  });
  it("aceita minutos e outros separadores", () => {
    expect(parseTitle("08/12 - Ter 16h30")).toMatchObject({ day: 8, month: 12, hour: 16, minute: 30 });
    expect(parseTitle("08.12 Ter 16:45")).toMatchObject({ hour: 16, minute: 45 });
  });
  it("aceita título sem hora", () => {
    expect(parseTitle("15.12- Ter | Carrossel 3")).toMatchObject({ day: 15, hour: null, name: "Carrossel 3" });
  });
  it("rejeita títulos sem data", () => {
    expect(parseTitle("Post de Natal")).toBeNull();
    expect(parseTitle("45.13- Seg 10H")).toBeNull();
  });
});

describe("inferYear", () => {
  const dez2026 = new Date("2026-12-03T12:00:00Z");
  it("usa o ano atual para datas próximas", () => expect(inferYear(28, 12, dez2026)).toBe(2026));
  it("vira o ano para janeiro", () => expect(inferYear(5, 1, dez2026)).toBe(2027));
  it("mantém o ano para novembro passado", () => expect(inferYear(30, 11, dez2026)).toBe(2026));
});

describe("splitDescription", () => {
  it("separa link do Drive da legenda", () => {
    const r = splitDescription(
      "Antes da extração, existe uma preparação.\n\nFale com o comercial.\n\nVídeo: https://drive.google.com/file/d/ABC123_x/view?usp=sharing",
    );
    expect(r.caption).toBe("Antes da extração, existe uma preparação.\n\nFale com o comercial.");
    expect(r.driveLinks).toEqual(["https://drive.google.com/file/d/ABC123_x/view?usp=sharing"]);
  });
  it("entende o formato de link do Trello", () => {
    const url = "https://drive.google.com/file/d/XYZ/view";
    const r = splitDescription(`Legenda aqui #citros\n\n[${url}](${url} "‌")`);
    expect(r.caption).toBe("Legenda aqui #citros");
    expect(r.driveLinks).toEqual([url]);
  });
  it("remove escapes de markdown", () => {
    expect(splitDescription("Promoção 50% \\- confira\\!").caption).toBe("Promoção 50% - confira!");
  });
});

describe("cardToPost", () => {
  const base: TrelloCard = {
    id: "c1", name: "03.12- Qui 18H", desc: "Legenda", idList: "l1", idBoard: "b1",
    dueComplete: false, url: "https://trello.com/c/c1", labels: [], cover: null, attachments: [],
  };
  const img = (id: string, name: string) => ({ id, name, url: "", mimeType: "image/png", isUpload: true });
  const ref = new Date("2026-12-01T12:00:00Z");

  it("carrossel ordenado com capa", () => {
    const p = cardToPost(
      { ...base, cover: { idAttachment: "a1" }, attachments: [img("a5", "PAG 05.png"), img("a1", "PAG 01.png"), img("a10", "PAG 10.png")] },
      "DEZEMBRO | SEMANA 1", ref,
    );
    expect(p.media.map((m) => m.name)).toEqual(["PAG 01.png", "PAG 05.png", "PAG 10.png"]);
    expect(p.suggestedFormat).toBe("carrossel");
    expect(p.scheduledAt).toBe("2026-12-03T18:00:00-03:00");
    expect(p.status).toBe("pronto");
  });

  it("vídeo do Drive vira Reels e imagem vira capa", () => {
    const p = cardToPost(
      { ...base, desc: "Texto\nhttps://drive.google.com/file/d/VID1/view", attachments: [img("a1", "capa.png")] },
      "S2", ref,
    );
    expect(p.suggestedFormat).toBe("reels");
    expect(p.media).toHaveLength(1);
    expect(p.media[0]).toMatchObject({ kind: "video", source: "drive", driveFileId: "VID1" });
    expect(p.coverUrl).toContain("a1");
  });

  it("status: completo = publicado, etiqueta amarela = produção", () => {
    expect(cardToPost({ ...base, dueComplete: true }, "S", ref).status).toBe("publicado");
    expect(cardToPost({ ...base, labels: [{ name: "", color: "yellow" }] }, "S", ref).status).toBe("producao");
    expect(cardToPost({ ...base, name: "Post de Natal" }, "S", ref).status).toBe("sem-data");
  });
});
