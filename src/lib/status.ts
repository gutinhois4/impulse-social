import type { PostStatus } from "./types";

export const STATUS: Record<PostStatus, { label: string; className: string }> = {
  pronto: { label: "Pronto p/ programar", className: "bg-sky-500/20 text-sky-300" },
  producao: { label: "Em produção", className: "bg-yellow-500/20 text-yellow-300" },
  publicado: { label: "Publicado", className: "bg-green-500/20 text-green-300" },
  "sem-data": { label: "Sem data no título", className: "bg-red-500/20 text-red-300" },
};
