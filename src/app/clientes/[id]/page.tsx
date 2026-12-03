import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientCalendar } from "@/components/ClientCalendar";
import { clientBackground } from "@/components/ClientTile";
import { getClient, listPosts } from "@/lib/trello/client";
import { NETWORKS } from "@/lib/networks";

export const dynamic = "force-dynamic";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, posts] = await Promise.all([getClient(id), listPosts(id)]);
  if (!client) notFound();

  const ready = posts.filter((p) => p.status === "pronto").length;
  const production = posts.filter((p) => p.status === "producao").length;

  return (
    <main>
      <div className="h-28 relative" style={clientBackground(client)}>
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d2125] to-transparent" />
        <div className="relative mx-auto max-w-7xl px-4 h-full flex items-end pb-3 gap-4">
          <div>
            <Link href="/" className="text-sm text-white/80 hover:text-white">← Clientes</Link>
            <h1 className="text-2xl font-bold text-white">{client.name}</h1>
          </div>
          <div className="ml-auto text-sm text-white/90 flex gap-4">
            <span><b>{ready}</b> prontos p/ programar</span>
            <span><b>{production}</b> em produção</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 grid gap-6 lg:grid-cols-[1fr_260px]">
        <ClientCalendar posts={posts} />

        <aside className="space-y-3">
          <h2 className="font-semibold text-white">Redes do cliente</h2>
          {NETWORKS.map((n) => (
            <div key={n.id} className="flex items-center gap-2 rounded bg-[#22272b] px-3 py-2 text-sm">
              <span className="size-2.5 rounded-full" style={{ background: n.color }} />
              <span className="text-white">{n.label}</span>
              <span className="ml-auto text-xs">Não conectada</span>
            </div>
          ))}
          <p className="text-xs">A conexão das contas entra na Fase 2.</p>
        </aside>
      </div>
    </main>
  );
}
