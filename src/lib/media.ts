import "server-only";
import sharp from "sharp";
import type { MediaItem } from "./types";
import { fetchAttachment, trelloConfigured } from "./trello/client";
import { isDriveFolder } from "./trello/parse";

export interface FileData {
  name: string;
  contentType: string;
  data: Uint8Array;
}

/** O Instagram só aceita JPEG: converte PNG/WebP/HEIC sem perder qualidade visível. */
export async function toJpeg(file: FileData): Promise<FileData> {
  const data = await sharp(file.data).rotate().flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return { name: file.name.replace(/\.\w+$/, "") + ".jpg", contentType: "image/jpeg", data: new Uint8Array(data) };
}

async function downloadDrive(item: MediaItem): Promise<FileData> {
  if (isDriveFolder(item.url)) throw new Error("O link do Drive é de uma PASTA. Coloque no card o link do arquivo do vídeo.");
  if (!item.driveFileId) throw new Error(`Não reconheci o link do Drive: ${item.url}`);
  const res = await fetch(`https://drive.usercontent.google.com/download?id=${item.driveFileId}&export=download&confirm=t`);
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.includes("text/html")) {
    throw new Error('Não consegui baixar o vídeo do Drive. No Drive, deixe o arquivo como "Qualquer pessoa com o link pode ver".');
  }
  const disp = res.headers.get("content-disposition") ?? "";
  const name = decodeURIComponent(disp.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? disp.match(/filename="([^"]+)"/)?.[1] ?? "video.mp4");
  return { name, contentType: type || "video/mp4", data: new Uint8Array(await res.arrayBuffer()) };
}

async function downloadTrello(url: string, fallbackName: string): Promise<FileData> {
  // url = /api/trello/attachment/<card>/<att>/<name>
  const [, , , , cardId, attId, name] = url.split("/");
  if (!trelloConfigured()) throw new Error("Configure o Trello para baixar os anexos.");
  const res = await fetchAttachment(cardId, attId, decodeURIComponent(name));
  if (!res.ok) throw new Error(`Não consegui baixar o anexo "${fallbackName}" do Trello (${res.status}).`);
  return { name: fallbackName, contentType: res.headers.get("content-type") ?? "application/octet-stream", data: new Uint8Array(await res.arrayBuffer()) };
}

export async function downloadMedia(item: MediaItem): Promise<FileData> {
  return item.source === "drive" ? downloadDrive(item) : downloadTrello(item.url, item.name);
}

export async function downloadUrl(url: string, name: string): Promise<FileData> {
  return downloadTrello(url, name);
}

/** Limites mais comuns das redes, conferidos antes de agendar. */
export function checkFile(f: FileData, kind: "image" | "video"): string | null {
  const mb = f.data.byteLength / 1024 / 1024;
  if (kind === "video") {
    if (!/mp4|quicktime|mov/i.test(f.contentType) && !/\.(mp4|mov)$/i.test(f.name)) return `${f.name}: o vídeo precisa ser MP4 ou MOV`;
    if (mb > 300) return `${f.name}: vídeo com ${mb.toFixed(0)} MB (o Instagram aceita até 300 MB)`;
  } else if (mb > 8) {
    return `${f.name}: imagem com ${mb.toFixed(1)} MB (o Instagram aceita até 8 MB)`;
  }
  return null;
}

export async function uploadToR2(uploadUrl: string, f: FileData): Promise<void> {
  const res = await fetch(uploadUrl, { method: "PUT", body: Buffer.from(f.data), headers: { "Content-Type": f.contentType } });
  if (!res.ok) throw new Error(`Falha ao enviar ${f.name} para o armazenamento (${res.status})`);
}
