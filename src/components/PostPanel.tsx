"use client";

import { useEffect, useState } from "react";
import type { Post, PostFormat } from "@/lib/types";
import type { Account, ScheduledTarget } from "@/lib/worker";
import { FORMATS, NETWORKS, captionLimit, incompatibility } from "@/lib/networks";
import { formatLong } from "@/lib/dates";
import { STATUS } from "@/lib/status";

export const TARGET_STATUS: Record<ScheduledTarget["status"], { label: string; className: string }> = {
  agendado: { label: "Agendado", className: "bg-violet-500/20 text-violet-300" },
  preparando: { label: "Preparando vídeo", className: "bg-violet-500/20 text-violet-300" },
  pronto: { label: "Pronto, aguardando horário", className: "bg-violet-500/20 text-violet-300" },
  publicando: { label: "Publicando…", className: "bg-sky-500/20 text-sky-300" },
  publicado: { label: "Publicado", className: "bg-green-500/20 text-green-300" },
  falhou: { label: "Falhou", className: "bg-red-500/20 text-red-300" },
  verificar: { label: "Conferir", className: "bg-orange-500/20 text-orange-300" },
  cancelado: { label: "Cancelado", className: "bg-white/10 text-white/50" },
};

const SOON = NETWORKS.filter((n) => n.id === "tiktok" || n.id === "linkedin" || n.id === "youtube");

interface Props {
  post: Post;
  accounts: Account[];
  schedules: ScheduledTarget[];
  workerReady: boolean;
  onClose(): void;
  onChanged(): void;
}

export function PostPanel({ post, accounts, schedules, workerReady, onClose, onChanged }: Props) {
  const [format, setFormat] = useState<PostFormat>(post.suggestedFormat);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Começa com todas as contas compatíveis marcadas
  useEffect(() => {
    setSelected(new Set(accounts.filter((a) => !incompatibility(a.network, format, post)).map((a) => a.id)));
  }, [accounts, format, post]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chosen = accounts.filter((a) => selected.has(a.id));
  const tooLong = chosen.filter((a) => post.caption.length > captionLimit(a.network));
  const active = schedules.filter((s) => s.status !== "cancelado");
  const pending = active.filter((s) => ["agendado", "preparando", "pronto"].includes(s.status));
  const blocked = post.status === "producao" || post.media.length === 0 || chosen.length === 0 || tooLong.length > 0 || !workerReady;

  async function call(url: string, body?: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `Erro ${res.status}`);
    return data;
  }

  async function schedule(mode: "agendar" | "agora") {
    if (mode === "agora" && !confirm(`Publicar AGORA em ${chosen.length} conta(s)?`)) return;
    setBusy(mode === "agora" ? "Enviando para publicar agora…" : "Baixando as mídias e agendando…");
    setMessage(null);
    try {
      await call("/api/schedule", { boardId: post.boardId, cardId: post.id, format, accountIds: [...selected], mode });
      setMessage({ ok: true, text: mode === "agora" ? "Enviado! Deve aparecer nas redes em até 2 minutos." : `Agendado para ${formatLong(post.scheduledAt!)}.` });
      onChanged();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function action(url: string, ok: string) {
    try {
      await call(url);
      setMessage({ ok: true, text: ok });
      onChanged();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <aside className="w-full max-w-xl h-full overflow-y-auto bg-[#22272b] p-5 space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <h2 className="text-xl font-semibold text-white">{post.name ?? post.rawTitle}</h2>
            <p className="text-sm first-letter:uppercase">{post.scheduledAt ? formatLong(post.scheduledAt) : "Sem data"}{post.scheduledAt && !post.hasTime && " (sem horário no título: 09:00)"}</p>
            <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded ${STATUS[post.status].className}`}>{STATUS[post.status].label}</span>
          </div>
          <a href={post.trelloUrl} target="_blank" rel="noreferrer" className="text-sm px-2 py-1 rounded bg-white/10 hover:bg-white/20">Abrir no Trello</a>
          <button onClick={onClose} className="px-2 py-1 rounded bg-white/10 hover:bg-white/20" aria-label="Fechar">✕</button>
        </div>

        {active.length > 0 && (
          <section className="rounded-lg border border-white/10 p-3 space-y-2">
            <h3 className="text-sm font-semibold text-white">Programação</h3>
            {active.map((s) => (
              <div key={s.target_id} className="text-sm">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: NETWORKS.find((n) => n.id === s.network)?.color }} />
                  <span className="text-white">{s.username ? `@${s.username}` : s.account_name}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${TARGET_STATUS[s.status].className}`}>{TARGET_STATUS[s.status].label}</span>
                  {s.permalink && <a href={s.permalink} target="_blank" rel="noreferrer" className="ml-auto text-xs underline">Ver post</a>}
                </div>
                {s.last_error && s.status !== "publicado" && <p className="text-xs text-red-300 mt-0.5 ml-4">{s.last_error}</p>}
                {(s.status === "falhou" || s.status === "verificar") && (
                  <div className="flex gap-2 ml-4 mt-1">
                    <button onClick={() => action(`/api/targets/${s.target_id}/retry`, "Vai tentar de novo em até 1 minuto.")} className="text-xs px-2 py-1 rounded bg-orange-500/80 text-white">Tentar de novo</button>
                    {s.status === "verificar" && (
                      <button onClick={() => action(`/api/targets/${s.target_id}/mark-published`, "Marcado como publicado.")} className="text-xs px-2 py-1 rounded bg-white/10">Já saiu, marcar como publicado</button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {pending.length > 0 && (
              <button onClick={() => confirm("Cancelar a programação deste post?") && action(`/api/posts/${pending[0].id}/cancel`, "Programação cancelada.")} className="text-xs underline">
                Cancelar programação
              </button>
            )}
          </section>
        )}

        <section>
          <h3 className="text-sm font-semibold text-white mb-2">Mídia</h3>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {post.coverUrl && post.media.some((m) => m.kind === "video") && (
              <figure className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={post.coverUrl} alt="Capa" className="h-40 rounded object-cover" />
                <figcaption className="text-xs mt-1">Capa</figcaption>
              </figure>
            )}
            {post.media.map((m) => (
              <figure key={m.id} className="shrink-0">
                {m.kind === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.url} alt={m.name} className="h-40 rounded object-cover" />
                ) : (
                  <a href={m.url} target="_blank" rel="noreferrer" className="h-40 w-28 rounded bg-black/40 flex flex-col items-center justify-center text-center text-xs p-2 hover:bg-black/60">
                    <span className="text-3xl">▶</span>{m.name}
                  </a>
                )}
                <figcaption className="text-xs mt-1 truncate w-28">{m.name}</figcaption>
              </figure>
            ))}
            {post.media.length === 0 && <p className="text-sm text-red-300">Nenhuma mídia: anexe as imagens ou coloque o link do Drive na descrição.</p>}
          </div>
        </section>

        <section>
          <div className="flex items-center mb-2">
            <h3 className="text-sm font-semibold text-white">Legenda <span className="font-normal text-xs">({post.caption.length} caracteres)</span></h3>
            <button
              onClick={() => { navigator.clipboard.writeText(post.caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="ml-auto text-xs px-2 py-1 rounded bg-white/10 hover:bg-white/20"
            >{copied ? "Copiado!" : "Copiar"}</button>
          </div>
          <p className="text-sm whitespace-pre-wrap rounded bg-black/20 p-3 max-h-48 overflow-y-auto">{post.caption || <em className="text-red-300">Sem legenda</em>}</p>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-white mb-2">Formato</h3>
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <button key={f.id} onClick={() => setFormat(f.id)} className={`px-3 py-1.5 rounded text-sm border ${format === f.id ? "border-orange-400 bg-orange-500/20 text-white" : "border-white/10 hover:bg-white/10"}`}>
                {f.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-white mb-2">Onde postar</h3>
          <div className="space-y-1.5">
            {accounts.length === 0 && (
              <p className="text-sm rounded bg-black/20 p-3">Nenhuma conta ligada a este cliente. Ligue as contas em <b>Redes do cliente</b>, ao lado do calendário.</p>
            )}
            {accounts.map((a) => {
              const net = NETWORKS.find((n) => n.id === a.network)!;
              const issue = a.status !== "ok" ? "Conexão caiu: reconecte" : incompatibility(a.network, format, post);
              return (
                <label key={a.id} className={`flex items-center gap-3 rounded px-3 py-2 bg-black/20 ${issue ? "opacity-50" : "cursor-pointer hover:bg-black/30"}`}>
                  <input type="checkbox" className="size-4 accent-orange-500" disabled={!!issue} checked={selected.has(a.id) && !issue} onChange={() => toggle(a.id)} />
                  <span className="size-2.5 rounded-full" style={{ background: net.color }} />
                  <span className="text-white text-sm">{net.label}</span>
                  <span className="text-xs">{a.username ? `@${a.username}` : a.name}</span>
                  {issue && <span className="ml-auto text-xs">{issue}</span>}
                </label>
              );
            })}
            {SOON.map((n) => (
              <div key={n.id} className="flex items-center gap-3 rounded px-3 py-2 bg-black/10 opacity-50">
                <input type="checkbox" disabled className="size-4" />
                <span className="size-2.5 rounded-full" style={{ background: n.color }} />
                <span className="text-white text-sm">{n.label}</span>
                <span className="ml-auto text-xs">Em breve (aguardando aprovação da rede)</span>
              </div>
            ))}
          </div>
          {tooLong.length > 0 && (
            <p className="mt-2 text-xs text-red-300">A legenda passa do limite de: {tooLong.map((a) => `${a.network} (${captionLimit(a.network)})`).join(", ")}</p>
          )}
        </section>

        {message && <p className={`text-sm rounded p-3 ${message.ok ? "bg-green-500/15 text-green-200" : "bg-red-500/15 text-red-200"}`}>{message.text}</p>}

        <div className="flex gap-2 pt-2 border-t border-white/10">
          <button disabled={blocked || !!busy || !post.scheduledAt} onClick={() => schedule("agendar")} className="flex-1 py-2 rounded bg-orange-500 hover:bg-orange-400 text-white font-semibold disabled:opacity-40">
            {busy ?? (pending.length ? "Reagendar" : "Agendar")}
          </button>
          <button disabled={blocked || !!busy} onClick={() => schedule("agora")} className="py-2 px-4 rounded bg-white/10 hover:bg-white/20 text-white disabled:opacity-40">Postar agora</button>
        </div>
        {!workerReady && <p className="text-xs text-center">Para publicar, configure o despertador (veja o guia de instalação).</p>}
        {post.status === "producao" && <p className="text-xs text-center text-yellow-300">Card em produção: tire a etiqueta amarela no Trello quando estiver pronto.</p>}
      </aside>
    </div>
  );
}
