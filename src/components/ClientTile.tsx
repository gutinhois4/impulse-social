import Link from "next/link";
import type { Client } from "@/lib/types";

export function clientBackground(c: Client): React.CSSProperties {
  if (c.backgroundImage) return { backgroundImage: `url(${c.backgroundImage})`, backgroundSize: "cover", backgroundPosition: "center" };
  if (c.backgroundGradient) return { backgroundImage: `linear-gradient(135deg, ${c.backgroundGradient[0]}, ${c.backgroundGradient[1]})` };
  return { backgroundColor: c.backgroundColor ?? "#0c3a7d" };
}

export function ClientTile({ client }: { client: Client }) {
  return (
    <Link
      href={`/clientes/${client.id}`}
      className="group block rounded-lg overflow-hidden bg-[#22272b] shadow hover:ring-2 hover:ring-white/40 transition"
    >
      <div className="h-16 relative" style={clientBackground(client)}>
        {client.starred && <span className="absolute top-1.5 right-2 text-white drop-shadow">★</span>}
      </div>
      <div className="px-2.5 py-2 text-sm text-[#dee4ea] truncate">{client.name}</div>
    </Link>
  );
}
