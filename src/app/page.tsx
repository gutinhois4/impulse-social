import { ClientTile } from "@/components/ClientTile";
import { listClients, trelloConfigured } from "@/lib/trello/client";

export const dynamic = "force-dynamic";

export default async function Home() {
  const clients = await listClients();
  const starred = clients.filter((c) => c.starred);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 space-y-10">
      {!trelloConfigured() && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Modo demonstração: os dados abaixo são de exemplo. Configure <code>TRELLO_KEY</code> e <code>TRELLO_TOKEN</code> para ler seus quadros.
        </div>
      )}

      {starred.length > 0 && (
        <section>
          <h2 className="font-semibold text-[#dee4ea] mb-3">☆ Clientes favoritos</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {starred.map((c) => <ClientTile key={c.id} client={c} />)}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-xs font-bold uppercase tracking-wide text-[#9fadbc] mb-3">Todos os clientes</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {clients.map((c) => <ClientTile key={c.id} client={c} />)}
        </div>
      </section>
    </main>
  );
}
