import "server-only";
import type { Client, Post } from "../types";
import { cardToPost, type TrelloCard } from "./parse";
import { demoClients, demoPosts } from "./demo";

const API = "https://api.trello.com/1";

export function trelloConfigured(): boolean {
  return Boolean(process.env.TRELLO_KEY && process.env.TRELLO_TOKEN);
}

export function trelloAuthHeader(): string {
  return `OAuth oauth_consumer_key="${process.env.TRELLO_KEY}", oauth_token="${process.env.TRELLO_TOKEN}"`;
}

async function trello<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: trelloAuthHeader(), Accept: "application/json" },
    next: { revalidate: 60 },
  });
  if (!res.ok) throw new Error(`Trello ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

interface TrelloBoard {
  id: string;
  name: string;
  url: string;
  starred: boolean;
  prefs: {
    backgroundColor: string | null;
    backgroundTopColor: string | null;
    backgroundBottomColor: string | null;
    backgroundImage: string | null;
    backgroundImageScaled: { width: number; height: number; url: string }[] | null;
  };
}

function boardToClient(b: TrelloBoard): Client {
  const scaled = b.prefs.backgroundImageScaled;
  const thumb = scaled?.find((s) => s.width >= 400) ?? scaled?.at(-1);
  const top = b.prefs.backgroundTopColor;
  const bottom = b.prefs.backgroundBottomColor;
  return {
    id: b.id,
    name: b.name,
    starred: b.starred,
    backgroundColor: b.prefs.backgroundColor,
    backgroundGradient: top && bottom && top !== bottom ? [top, bottom] : null,
    backgroundImage: thumb?.url ?? b.prefs.backgroundImage,
    trelloUrl: b.url,
  };
}

export async function listClients(): Promise<Client[]> {
  if (!trelloConfigured()) return demoClients;
  const boards = await trello<TrelloBoard[]>("/members/me/boards", {
    filter: "open",
    fields: "name,url,starred,prefs",
  });
  return boards.map(boardToClient).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function getClient(boardId: string): Promise<Client | null> {
  if (!trelloConfigured()) return demoClients.find((c) => c.id === boardId) ?? null;
  try {
    return boardToClient(await trello<TrelloBoard>(`/boards/${boardId}`, { fields: "name,url,starred,prefs" }));
  } catch {
    return null;
  }
}

export async function listPosts(boardId: string): Promise<Post[]> {
  if (!trelloConfigured()) return demoPosts.filter((p) => p.boardId === boardId);
  const [lists, cards] = await Promise.all([
    trello<{ id: string; name: string }[]>(`/boards/${boardId}/lists`, { filter: "open", fields: "name" }),
    trello<TrelloCard[]>(`/boards/${boardId}/cards`, {
      filter: "open",
      fields: "name,desc,idList,idBoard,dueComplete,url,labels,cover",
      attachments: "true",
      attachment_fields: "name,url,mimeType,isUpload",
    }),
  ]);
  const listNames = new Map(lists.map((l) => [l.id, l.name]));
  return cards
    .filter((c) => listNames.has(c.idList))
    .map((c) => cardToPost(c, listNames.get(c.idList)!))
    .sort((a, b) => (a.scheduledAt ?? "9").localeCompare(b.scheduledAt ?? "9"));
}

/** Baixa um anexo do Trello (exige autenticação) para exibir ou enviar às redes. */
export async function fetchAttachment(cardId: string, attachmentId: string, fileName: string): Promise<Response> {
  const url = `${API}/cards/${cardId}/attachments/${attachmentId}/download/${encodeURIComponent(fileName)}`;
  return fetch(url, { headers: { Authorization: trelloAuthHeader() } });
}
