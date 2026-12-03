"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Post } from "@/lib/types";
import type { Account, ScheduledTarget } from "@/lib/worker";
import { NETWORKS } from "@/lib/networks";
import { MONTHS, WEEKDAYS, dayKey, formatTime, monthGrid, todayKey } from "@/lib/dates";
import { PostPanel, TARGET_STATUS } from "./PostPanel";
import { STATUS } from "@/lib/status";



const FORMAT_LABEL = { reels: "Reels", post: "Post", carrossel: "Carrossel", story: "Story" } as const;

export function ClientCalendar({ posts, boardId }: { posts: Post[]; boardId: string }) {
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [linked, setLinked] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<ScheduledTarget[]>([]);
  const [workerReady, setWorkerReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [acc, link, sch] = await Promise.all([
      fetch("/api/accounts").then((r) => r.json()),
      fetch(`/api/clients/${boardId}/accounts`).then((r) => r.json()),
      fetch(`/api/scheduled?boardId=${boardId}`).then((r) => r.json()),
    ]);
    setWorkerReady(acc.configured);
    setAllAccounts(acc.accounts ?? []);
    if (acc.error) setNotice(`Não consegui falar com o despertador: ${acc.error}`);
    setLinked(Array.isArray(link) ? link : []);
    setSchedules(Array.isArray(sch) ? sch : []);
  }, [boardId]);

  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  const clientAccounts = allAccounts.filter((a) => linked.includes(a.id));
  const schedulesOf = (cardId: string) => schedules.filter((s) => s.trello_card_id === cardId && s.status !== "cancelado");
  const badge = (p: Post) => {
    const s = schedulesOf(p.id);
    if (s.length === 0) return STATUS[p.status];
    if (s.some((x) => x.status === "falhou" || x.status === "verificar")) return TARGET_STATUS.falhou;
    if (s.every((x) => x.status === "publicado")) return TARGET_STATUS.publicado;
    return TARGET_STATUS.agendado;
  };

  async function saveLinks(ids: string[]) {
    setLinked(ids);
    await fetch(`/api/clients/${boardId}/accounts`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountIds: ids }) });
  }

  const today = todayKey();
  const firstUpcoming = posts.find((p) => p.scheduledAt && dayKey(p.scheduledAt) >= today)?.scheduledAt;
  const start = dayKey(firstUpcoming ?? new Date().toISOString());
  const [ym, setYm] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) });
  const [view, setView] = useState<"mes" | "lista">("mes");
  const [selected, setSelected] = useState<Post | null>(null);

  const byDay = useMemo(() => {
    const map = new Map<string, Post[]>();
    for (const p of posts) {
      if (!p.scheduledAt) continue;
      const k = dayKey(p.scheduledAt);
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return map;
  }, [posts]);

  const undated = posts.filter((p) => !p.scheduledAt);
  const weeks = monthGrid(ym.y, ym.m);
  const shift = (d: number) => setYm(({ y, m }) => (m + d < 1 ? { y: y - 1, m: 12 } : m + d > 12 ? { y: y + 1, m: 1 } : { y, m: m + d }));
  const monthPosts = posts.filter((p) => p.scheduledAt && Number(dayKey(p.scheduledAt).slice(5, 7)) === ym.m && Number(dayKey(p.scheduledAt).slice(0, 4)) === ym.y);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
    <div>
      {notice && <p className="mb-3 text-sm rounded bg-red-500/15 text-red-200 p-2">{notice}</p>}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <button onClick={() => shift(-1)} className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20" aria-label="Mês anterior">‹</button>
        <h2 className="text-lg font-semibold text-white w-44 text-center">{MONTHS[ym.m - 1]} {ym.y}</h2>
        <button onClick={() => shift(1)} className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20" aria-label="Próximo mês">›</button>
        <div className="ml-auto flex rounded bg-white/10 p-0.5 text-sm">
          {(["mes", "lista"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1 rounded ${view === v ? "bg-white/20 text-white" : ""}`}>
              {v === "mes" ? "Mês" : "Lista"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        {Object.entries(STATUS).map(([k, s]) => <span key={k} className={`px-2 py-0.5 rounded ${s.className}`}>{s.label}</span>)}
      </div>

      {view === "mes" ? (
        <div className="rounded-lg overflow-hidden border border-white/10">
          <div className="grid grid-cols-7 bg-white/5 text-xs font-semibold text-[#9fadbc]">
            {WEEKDAYS.map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}
          </div>
          {weeks.map((week) => (
            <div key={week[0]} className="grid grid-cols-7 border-t border-white/10">
              {week.map((day) => {
                const inMonth = Number(day.slice(5, 7)) === ym.m;
                return (
                  <div key={day} className={`min-h-28 p-1 border-l border-white/5 first:border-l-0 ${inMonth ? "" : "opacity-40"} ${day === today ? "bg-orange-500/10" : ""}`}>
                    <div className={`text-xs mb-1 ${day === today ? "text-orange-300 font-bold" : "text-[#9fadbc]"}`}>{Number(day.slice(8))}</div>
                    <div className="space-y-1">
                      {(byDay.get(day) ?? []).map((p) => (
                        <button key={p.id} onClick={() => setSelected(p)} className="w-full text-left rounded bg-[#22272b] hover:bg-[#2c333a] overflow-hidden flex gap-1.5 items-stretch">
                          {p.coverUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.coverUrl} alt="" className="w-8 h-10 object-cover shrink-0" />
                          ) : <div className="w-8 h-10 bg-white/10 shrink-0" />}
                          <div className="py-0.5 pr-1 min-w-0">
                            <div className="text-[11px] text-white font-medium">{formatTime(p.scheduledAt!)} · {FORMAT_LABEL[p.suggestedFormat]}</div>
                            <div className={`text-[10px] px-1 rounded inline-block ${badge(p).className}`}>{badge(p).label}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {monthPosts.length === 0 && <p className="text-sm">Nenhum post neste mês.</p>}
          {monthPosts.map((p) => (
            <button key={p.id} onClick={() => setSelected(p)} className="w-full text-left rounded-lg bg-[#22272b] hover:bg-[#2c333a] flex gap-3 p-2">
              {p.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.coverUrl} alt="" className="w-14 h-[70px] object-cover rounded" />
              ) : <div className="w-14 h-[70px] bg-white/10 rounded" />}
              <div className="min-w-0 flex-1">
                <div className="text-white font-medium">{p.rawTitle}</div>
                <div className="text-xs text-[#9fadbc]">{p.listName} · {FORMAT_LABEL[p.suggestedFormat]} · {p.media.length} mídia(s)</div>
                <p className="text-sm line-clamp-2 mt-1">{p.caption || <em className="text-red-300">Sem legenda</em>}</p>
              </div>
              <span className={`self-start text-xs px-2 py-0.5 rounded ${badge(p).className}`}>{badge(p).label}</span>
            </button>
          ))}
        </div>
      )}

      {undated.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-red-300 mb-2">Cards sem data reconhecida no título ({undated.length})</h3>
          <div className="flex flex-wrap gap-2">
            {undated.map((p) => (
              <button key={p.id} onClick={() => setSelected(p)} className="text-sm rounded bg-red-500/10 px-2 py-1 hover:bg-red-500/20">{p.rawTitle}</button>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <PostPanel
          post={selected}
          accounts={clientAccounts}
          schedules={schedulesOf(selected.id)}
          workerReady={workerReady}
          onClose={() => setSelected(null)}
          onChanged={load}
        />
      )}
    </div>

    <aside className="space-y-3">
      <div className="flex items-center">
        <h2 className="font-semibold text-white">Redes do cliente</h2>
        {workerReady && <button onClick={() => setEditing((e) => !e)} className="ml-auto text-xs px-2 py-1 rounded bg-white/10 hover:bg-white/20">{editing ? "Pronto" : "Gerenciar"}</button>}
      </div>
      {!workerReady && <p className="text-xs rounded bg-amber-500/10 text-amber-200 p-2">Despertador ainda não configurado: siga o guia de instalação para conectar as redes.</p>}
      {(editing ? allAccounts : clientAccounts).map((a) => {
        const net = NETWORKS.find((n) => n.id === a.network)!;
        return (
          <label key={a.id} className="flex items-center gap-2 rounded bg-[#22272b] px-3 py-2 text-sm">
            {editing && <input type="checkbox" className="accent-orange-500" checked={linked.includes(a.id)} onChange={() => saveLinks(linked.includes(a.id) ? linked.filter((x) => x !== a.id) : [...linked, a.id])} />}
            <span className="size-2.5 rounded-full shrink-0" style={{ background: net.color }} />
            <span className="min-w-0">
              <span className="text-white block truncate">{a.username ? `@${a.username}` : a.name}</span>
              <span className="text-xs">{net.label}</span>
            </span>
            <span className={`ml-auto text-xs ${a.status === "ok" ? "text-green-300" : "text-red-300"}`}>{a.status === "ok" ? "Conectada" : "Reconectar"}</span>
          </label>
        );
      })}
      {workerReady && !editing && clientAccounts.length === 0 && <p className="text-xs">Nenhuma conta ligada. Clique em <b>Gerenciar</b> e marque as contas deste cliente.</p>}
      {workerReady && (
        <div className="space-y-2 pt-2">
          <a href="/api/connect/instagram" target="_blank" className="block text-center text-sm rounded bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] hover:brightness-110 text-white py-2">Conectar Instagram (login da conta)</a>
          <a href="/api/connect/meta" target="_blank" className="block text-center text-sm rounded bg-[#1877F2] hover:brightness-110 text-white py-2">Conectar Páginas do Facebook</a>
          <p className="text-xs">Depois de conectar, clique em <b>Gerenciar</b> e marque as contas deste cliente. Atualize a página se a conta nova não aparecer.</p>
          <button onClick={async () => { const r = await fetch("/api/test-alert", { method: "POST" }); setNotice(r.ok ? null : "Falha ao enviar alerta de teste"); }} className="w-full text-xs rounded bg-white/10 hover:bg-white/20 py-1.5">Enviar alerta de teste no Telegram</button>
        </div>
      )}
      <p className="text-xs">TikTok, LinkedIn e YouTube entram quando as aprovações das redes saírem.</p>
    </aside>
    </div>
  );
}
