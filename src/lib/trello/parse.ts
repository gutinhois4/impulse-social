import type { MediaItem, Post, PostFormat, PostStatus } from "../types";

/** Fuso de São Paulo (sem horário de verão desde 2019). */
export const SP_OFFSET = "-03:00";

export interface ParsedTitle {
  day: number;
  month: number;
  hour: number | null;
  minute: number | null;
  name: string | null;
}

/**
 * Lê títulos no padrão da Impulse:
 *   "03.12- Qui 18H"
 *   "21.12- Seg 10H | O caminho da fruta até o suco"
 *   "30.11- Seg 16H | Fotos PGS"
 *   "08.12- Ter 16h30"  /  "08/12 - Ter 16:30"
 */
export function parseTitle(title: string): ParsedTitle | null {
  const [head, ...rest] = title.split("|");
  const name = rest.join("|").trim() || null;

  const m = head
    .trim()
    .match(/^(\d{1,2})\s*[./]\s*(\d{1,2})(?:[./]\d{2,4})?\s*[-–—]?\s*(?:[A-Za-zÀ-ÿ]{3,}\.?\s*)?(?:(\d{1,2})\s*(?:[hH:]\s*(\d{2})?|$))?/);
  if (!m) return null;

  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;

  const hour = m[3] !== undefined ? Number(m[3]) : null;
  const minute = hour !== null ? Number(m[4] ?? 0) : null;
  if (hour !== null && (hour > 23 || (minute ?? 0) > 59)) return null;

  return { day, month, hour, minute, name };
}

/**
 * O título não tem ano: escolhe o ano que deixa a data mais perto de hoje.
 * Ex.: em dezembro/2026, "05.01" vira janeiro/2027.
 */
export function inferYear(day: number, month: number, ref: Date): number {
  const refYear = ref.getUTCFullYear();
  let best = refYear;
  let bestDiff = Infinity;
  for (const y of [refYear - 1, refYear, refYear + 1]) {
    const diff = Math.abs(Date.UTC(y, month - 1, day) - ref.getTime());
    if (diff < bestDiff) {
      bestDiff = diff;
      best = y;
    }
  }
  return best;
}

export function toIsoSaoPaulo(t: ParsedTitle, year: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const hh = t.hour ?? 9;
  const mm = t.minute ?? 0;
  return `${year}-${p(t.month)}-${p(t.day)}T${p(hh)}:${p(mm)}:00${SP_OFFSET}`;
}

const DRIVE_URL = /https?:\/\/(?:drive|docs)\.google\.com\/[^\s)\]>"']+/g;

export function extractDriveFileId(url: string): string | null {
  const m =
    url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ??
    url.match(/[?&]id=([a-zA-Z0-9_-]+)/) ??
    url.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

export function isDriveFolder(url: string): boolean {
  return /\/folders\//.test(url);
}

/**
 * Separa a legenda dos links do Drive que ficam na descrição.
 * Remove o link (inclusive no formato de link do Trello [url](url "‌")) e
 * linhas que sobram só com rótulo, como "Vídeo:" ou "Link do vídeo:".
 */
export function splitDescription(desc: string): { caption: string; driveLinks: string[] } {
  const links = new Set<string>();
  let text = desc.replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g, (full, _label, url: string) => {
    if (/(?:drive|docs)\.google\.com/.test(url)) {
      links.add(url);
      return "";
    }
    return full;
  });
  text = text.replace(DRIVE_URL, (url) => {
    links.add(url.replace(/[.,;]+$/, ""));
    return "";
  });

  const lines = text.split("\n").filter((line) => {
    const t = line.trim();
    if (t === "") return true;
    return !/^(?:[-*•]\s*)?(?:link|v[ií]deo|drive|arquivo)s?(?:\s+(?:do|da|de)\s+\w+)?\s*[:\-–]?\s*$/i.test(t);
  });

  const caption = lines
    .join("\n")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, "$1") // escapes de markdown que o Trello adiciona
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { caption, driveLinks: [...links] };
}

export interface TrelloLabel {
  name: string;
  color: string | null;
}

export function isProductionLabel(l: TrelloLabel): boolean {
  return /produ/i.test(l.name) || (l.name.trim() === "" && l.color?.startsWith("yellow") === true);
}

export function suggestFormat(media: MediaItem[]): PostFormat {
  if (media.some((m) => m.kind === "video")) return "reels";
  const images = media.filter((m) => m.kind === "image").length;
  return images > 1 ? "carrossel" : "post";
}

/** Ordenação natural: "PAG 2" antes de "PAG 10". */
export const naturalCompare = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" }).compare;

export interface TrelloAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string | null;
  isUpload: boolean;
}

export interface TrelloCard {
  id: string;
  name: string;
  desc: string;
  idList: string;
  idBoard: string;
  dueComplete: boolean;
  url: string;
  labels: TrelloLabel[];
  cover?: { idAttachment: string | null } | null;
  attachments?: TrelloAttachment[];
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|heic)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm)$/i;

function mediaKind(a: TrelloAttachment): "image" | "video" | null {
  if (a.mimeType?.startsWith("image/") || IMAGE_EXT.test(a.name)) return "image";
  if (a.mimeType?.startsWith("video/") || VIDEO_EXT.test(a.name)) return "video";
  return null;
}

export function attachmentProxyUrl(cardId: string, attachmentId: string, name: string): string {
  return `/api/trello/attachment/${cardId}/${attachmentId}/${encodeURIComponent(name)}`;
}

export function cardToPost(card: TrelloCard, listName: string, ref: Date = new Date()): Post {
  const parsed = parseTitle(card.name);
  const { caption, driveLinks } = splitDescription(card.desc ?? "");

  const attachments = (card.attachments ?? [])
    .filter((a) => a.isUpload)
    .map((a) => ({ a, kind: mediaKind(a) }))
    .filter((x): x is { a: TrelloAttachment; kind: "image" | "video" } => x.kind !== null)
    .sort((x, y) => naturalCompare(x.a.name, y.a.name));

  const coverAtt = attachments.find((x) => x.a.id === card.cover?.idAttachment);
  const coverUrl = coverAtt ? attachmentProxyUrl(card.id, coverAtt.a.id, coverAtt.a.name) : null;

  const trelloVideos: MediaItem[] = attachments
    .filter((x) => x.kind === "video")
    .map((x) => ({ id: x.a.id, kind: "video", name: x.a.name, url: attachmentProxyUrl(card.id, x.a.id, x.a.name), source: "trello" }));

  const driveVideos: MediaItem[] = driveLinks.map((url, i) => ({
    id: `drive-${i}`,
    kind: "video",
    name: isDriveFolder(url) ? "Pasta do Drive" : "Vídeo do Drive",
    url,
    source: "drive",
    driveFileId: extractDriveFileId(url) ?? undefined,
  }));

  const images: MediaItem[] = attachments
    .filter((x) => x.kind === "image")
    .map((x) => ({ id: x.a.id, kind: "image", name: x.a.name, url: attachmentProxyUrl(card.id, x.a.id, x.a.name), source: "trello" }));

  // Post de vídeo: o vídeo é a mídia, as imagens são só capa. Senão, as imagens são o post.
  const isVideo = driveVideos.length > 0 || trelloVideos.length > 0;
  const media = isVideo ? [...trelloVideos, ...driveVideos] : images;

  let status: PostStatus = "pronto";
  if (card.dueComplete) status = "publicado";
  else if (card.labels.some(isProductionLabel)) status = "producao";
  else if (!parsed) status = "sem-data";

  return {
    id: card.id,
    boardId: card.idBoard,
    listName,
    rawTitle: card.name,
    name: parsed?.name ?? null,
    scheduledAt: parsed ? toIsoSaoPaulo(parsed, inferYear(parsed.day, parsed.month, ref)) : null,
    hasTime: parsed?.hour != null,
    caption,
    driveLinks,
    media,
    coverUrl: coverUrl ?? (isVideo ? images[0]?.url ?? null : media[0]?.url ?? null),
    status,
    labels: card.labels.map((l) => ({ name: l.name, color: l.color })),
    suggestedFormat: suggestFormat(media),
    trelloUrl: card.url,
  };
}
