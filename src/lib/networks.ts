import type { Network, Post, PostFormat } from "./types";

export const NETWORKS: { id: Network; label: string; color: string }[] = [
  { id: "instagram", label: "Instagram", color: "#E1306C" },
  { id: "facebook", label: "Facebook", color: "#1877F2" },
  { id: "tiktok", label: "TikTok", color: "#25F4EE" },
  { id: "linkedin", label: "LinkedIn", color: "#0A66C2" },
  { id: "youtube", label: "YouTube", color: "#FF0000" },
];

export const FORMATS: { id: PostFormat; label: string }[] = [
  { id: "reels", label: "Reels / Vídeo" },
  { id: "post", label: "Post" },
  { id: "carrossel", label: "Carrossel" },
  { id: "story", label: "Story" },
];

/** Formatos que cada rede aceita via API. */
const SUPPORT: Record<Network, PostFormat[]> = {
  instagram: ["reels", "post", "carrossel", "story"],
  facebook: ["reels", "post", "carrossel", "story"],
  tiktok: ["reels", "post", "carrossel"], // fotos viram "modo foto"; não há Story via API
  linkedin: ["reels", "post", "carrossel"], // não há Story
  youtube: ["reels"], // Shorts / vídeo
};

/** Retorna o motivo de a combinação não funcionar, ou null se estiver ok. */
export function incompatibility(network: Network, format: PostFormat, post: Post): string | null {
  if (!SUPPORT[network].includes(format)) {
    if (format === "story") return "Esta rede não permite Story pela API";
    return "Esta rede só aceita vídeo";
  }
  const hasVideo = post.media.some((m) => m.kind === "video");
  const images = post.media.filter((m) => m.kind === "image").length;
  if (post.media.length === 0) return "Post sem mídia";
  if (format === "reels" && !hasVideo) return "Reels precisa de vídeo";
  if (format === "carrossel" && images < 2) return "Carrossel precisa de 2+ imagens";
  if (format === "carrossel" && images > (network === "tiktok" ? 35 : network === "linkedin" ? 20 : 10))
    return "Imagens demais para esta rede";
  if (format === "post" && hasVideo && network !== "facebook" && network !== "linkedin") return "Use Reels para vídeo";
  return null;
}

export function captionLimit(network: Network): number {
  return { instagram: 2200, facebook: 63206, tiktok: 2200, linkedin: 3000, youtube: 5000 }[network];
}
