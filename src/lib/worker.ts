import "server-only";

/** Cliente do "despertador" (Cloudflare Worker) que guarda e publica os posts. */

export function workerConfigured(): boolean {
  return Boolean(process.env.WORKER_URL && process.env.WORKER_SECRET);
}

export async function worker<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!workerConfigured()) throw new Error("Despertador não configurado (WORKER_URL / WORKER_SECRET no .env.local)");
  const res = await fetch(`${process.env.WORKER_URL!.replace(/\/$/, "")}/api${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${process.env.WORKER_SECRET}`, "Content-Type": "application/json" },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Despertador respondeu ${res.status}`);
  return data;
}

export interface Account {
  id: string;
  network: "instagram" | "facebook";
  external_id: string;
  name: string;
  username: string | null;
  picture: string | null;
  status: "ok" | "erro";
  last_error: string | null;
}

export interface ScheduledTarget {
  id: string;
  board_id: string;
  trello_card_id: string | null;
  title: string;
  scheduled_at: number;
  format: string;
  target_id: string;
  status: "agendado" | "preparando" | "pronto" | "publicando" | "publicado" | "falhou" | "verificar" | "cancelado";
  network: string;
  permalink: string | null;
  last_error: string | null;
  attempts: number;
  account_name: string;
  username: string | null;
}
