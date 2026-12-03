"use client";

import { useState } from "react";
import type { Network, Post, PostFormat } from "@/lib/types";
import { FORMATS, NETWORKS, captionLimit, incompatibility } from "@/lib/networks";
import { formatLong } from "@/lib/dates";
import { STATUS } from "@/lib/status";

export function PostPanel({ post, onClose }: { post: Post; onClose: () => void }) {
  const [format, setFormat] = useState<PostFormat>(post.suggestedFormat);
  const [selected, setSelected] = useState<Set<Network>>(new Set());
  const [copied, setCopied] = useState(false);

  const toggle = (n: Network) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  const problems = [...selected].map((n) => [n, incompatibility(n, format, post)] as const).filter(([, p]) => p);
  const tooLong = [...selected].filter((n) => post.caption.length > captionLimit(n));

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
          <p className="text-sm whitespace-pre-wrap rounded bg-black/20 p-3">{post.caption || <em className="text-red-300">Sem legenda</em>}</p>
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
            {NETWORKS.map((n) => {
              const issue = incompatibility(n.id, format, post);
              return (
                <label key={n.id} className={`flex items-center gap-3 rounded px-3 py-2 bg-black/20 ${issue ? "opacity-50" : "cursor-pointer hover:bg-black/30"}`}>
                  <input type="checkbox" className="size-4 accent-orange-500" disabled={!!issue} checked={selected.has(n.id)} onChange={() => toggle(n.id)} />
                  <span className="size-2.5 rounded-full" style={{ background: n.color }} />
                  <span className="text-white text-sm">{n.label}</span>
                  {issue && <span className="ml-auto text-xs">{issue}</span>}
                </label>
              );
            })}
          </div>
          {(problems.length > 0 || tooLong.length > 0) && (
            <ul className="mt-2 text-xs text-red-300 list-disc pl-4">
              {problems.map(([n, p]) => <li key={n}>{n}: {p}</li>)}
              {tooLong.map((n) => <li key={n}>{n}: legenda passa do limite de {captionLimit(n)} caracteres</li>)}
            </ul>
          )}
        </section>

        <div className="flex gap-2 pt-2 border-t border-white/10">
          <button disabled className="flex-1 py-2 rounded bg-orange-500 text-white font-semibold disabled:opacity-40" title="Disponível na Fase 2">Agendar para {post.scheduledAt ? formatLong(post.scheduledAt).split(",").slice(1).join(",").trim() : "—"}</button>
          <button disabled className="py-2 px-4 rounded bg-white/10 text-white disabled:opacity-40" title="Disponível na Fase 2">Postar agora</button>
        </div>
        <p className="text-xs text-center">A publicação será ligada na Fase 2, depois de conectarmos as redes.</p>
      </aside>
    </div>
  );
}
