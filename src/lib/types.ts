export type Network = "instagram" | "facebook" | "tiktok" | "linkedin" | "youtube";

export type PostFormat = "reels" | "post" | "carrossel" | "story";

/** producao = etiqueta amarela; pronto = pode programar; publicado = card marcado como completo */
export type PostStatus = "producao" | "pronto" | "publicado" | "sem-data";

export interface MediaItem {
  id: string;
  kind: "video" | "image";
  name: string;
  /** URL para exibir/baixar (anexos do Trello passam pelo nosso proxy) */
  url: string;
  source: "trello" | "drive";
  driveFileId?: string;
}

export interface Post {
  id: string;
  boardId: string;
  listName: string;
  rawTitle: string;
  /** Texto depois do "|" no título, ex.: "O caminho da fruta até o suco" */
  name: string | null;
  /** ISO 8601 com fuso de São Paulo, ou null se o título não tiver data válida */
  scheduledAt: string | null;
  hasTime: boolean;
  caption: string;
  driveLinks: string[];
  media: MediaItem[];
  coverUrl: string | null;
  status: PostStatus;
  labels: { name: string; color: string | null }[];
  suggestedFormat: PostFormat;
  trelloUrl: string;
}

export interface Client {
  id: string;
  name: string;
  starred: boolean;
  backgroundColor: string | null;
  backgroundGradient: [string, string] | null;
  backgroundImage: string | null;
  trelloUrl: string;
}
