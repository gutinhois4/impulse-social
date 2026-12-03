/** Publicação no Instagram e no Facebook via Graph API oficial. */

export type Format = "reels" | "post" | "carrossel" | "story";

export interface MediaRef {
  kind: "image" | "video";
  url: string; // URL temporária (assinada) do R2
}

export interface PublishInput {
  format: Format;
  caption: string;
  media: MediaRef[];
  coverUrl?: string;
  externalId: string; // page id ou ig user id
  token: string;
  /** "instagram" = conta conectada pelo Login do Instagram (graph.instagram.com) */
  api?: "facebook" | "instagram";
}

/** Estado salvo entre execuções (containers do Instagram em processamento). */
export interface IgState {
  container?: string;
}

export class MetaError extends Error {
  constructor(message: string, public transient: boolean, public code?: number) {
    super(message);
  }
}

const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 368, 613, 9004, 2207001, 2207003, 2207020]);

export class Graph {
  constructor(private version: string, private fetcher: typeof fetch = fetch, private host = "graph.facebook.com") {}

  forHost(host: string): Graph {
    return new Graph(this.version, this.fetcher, host);
  }

  get apiHost() {
    return this.host;
  }

  async call<T = Record<string, unknown>>(method: "GET" | "POST", path: string, token: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(`https://${this.host}/${this.version}/${path.replace(/^\//, "")}`);
    let body: URLSearchParams | undefined;
    if (method === "GET") {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
      url.searchParams.set("access_token", token);
    } else {
      body = new URLSearchParams({ ...params, access_token: token });
    }
    let res: Response;
    try {
      res = await this.fetcher(url.toString(), { method, body });
    } catch (e) {
      throw new MetaError(`Falha de rede ao falar com a Meta: ${(e as Error).message}`, true);
    }
    return parseGraph<T>(res);
  }

  async rupload(uploadUrl: string, token: string, fileUrl: string): Promise<void> {
    let res: Response;
    try {
      res = await this.fetcher(uploadUrl, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: fileUrl } });
    } catch (e) {
      throw new MetaError(`Falha de rede no upload do vídeo: ${(e as Error).message}`, true);
    }
    await parseGraph(res);
  }
}

async function parseGraph<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    if (!res.ok) throw new MetaError(`Meta respondeu ${res.status}`, res.status >= 500);
  }
  const err = json.error as { message?: string; code?: number; error_subcode?: number; is_transient?: boolean; error_user_msg?: string } | undefined;
  if (!res.ok || err) {
    const code = err?.code;
    const transient = res.status >= 500 || err?.is_transient === true || (code !== undefined && TRANSIENT_CODES.has(code)) || (err?.error_subcode !== undefined && TRANSIENT_CODES.has(err.error_subcode));
    const msg = err?.error_user_msg || err?.message || `HTTP ${res.status}`;
    throw new MetaError(code === 190 ? `Login da conta expirou ou foi revogado: ${msg}` : msg, transient, code);
  }
  return json as T;
}

// ---------------------------------------------------------------- Instagram

/**
 * Cria o container no Instagram (com antecedência) e acompanha o processamento.
 * Retorna true quando está pronto para publicar.
 */
const igGraph = (g: Graph, input: PublishInput) => (input.api === "instagram" ? g.forHost("graph.instagram.com") : g);

export async function igPrepare(g0: Graph, input: PublishInput, state: IgState): Promise<boolean> {
  const g = igGraph(g0, input);
  const { externalId: ig, token, media, caption, format } = input;

  if (!state.container) {
    const video = media.find((m) => m.kind === "video");
    let params: Record<string, string>;
    if (format === "story") {
      const m = media[0];
      params = m.kind === "video" ? { media_type: "STORIES", video_url: m.url } : { media_type: "STORIES", image_url: m.url };
    } else if (format === "carrossel") {
      const children: string[] = [];
      for (const m of media.slice(0, 10)) {
        const p: Record<string, string> = m.kind === "video" ? { media_type: "VIDEO", video_url: m.url, is_carousel_item: "true" } : { image_url: m.url, is_carousel_item: "true" };
        children.push((await g.call<{ id: string }>("POST", `${ig}/media`, token, p)).id);
      }
      params = { media_type: "CAROUSEL", children: children.join(","), caption };
    } else if (video) {
      params = { media_type: "REELS", video_url: video.url, caption, share_to_feed: "true" };
      if (input.coverUrl) params.cover_url = input.coverUrl;
    } else {
      params = { image_url: media[0].url, caption };
    }
    state.container = (await g.call<{ id: string }>("POST", `${ig}/media`, token, params)).id;
  }

  const st = await g.call<{ status_code: string; status?: string }>("GET", state.container, token, { fields: "status_code,status" });
  if (st.status_code === "FINISHED" || st.status_code === "PUBLISHED") return true;
  if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
    const detail = st.status ?? st.status_code;
    state.container = undefined; // recria na próxima tentativa
    throw new MetaError(`Instagram recusou a mídia: ${detail}`, st.status_code === "EXPIRED");
  }
  return false; // IN_PROGRESS
}

export async function igPublish(g0: Graph, input: PublishInput, state: IgState): Promise<{ id: string; permalink?: string }> {
  const g = igGraph(g0, input);
  if (!state.container) throw new MetaError("Container não preparado", true);
  const { id } = await g.call<{ id: string }>("POST", `${input.externalId}/media_publish`, input.token, { creation_id: state.container });
  let permalink: string | undefined;
  try {
    permalink = (await g.call<{ permalink?: string }>("GET", id, input.token, { fields: "permalink" })).permalink;
  } catch {
    /* o post saiu; o link é só um extra */
  }
  return { id, permalink };
}

/** Depois de uma falha ambígua: o container já foi publicado? */
export async function igAlreadyPublished(g0: Graph, input: PublishInput, state: IgState): Promise<boolean> {
  const g = igGraph(g0, input);
  if (!state.container) return false;
  const st = await g.call<{ status_code: string }>("GET", state.container, input.token, { fields: "status_code" });
  return st.status_code === "PUBLISHED";
}

// ----------------------------------------------------------------- Facebook

async function fbVideoUpload(g: Graph, edge: "video_reels" | "video_stories", page: string, token: string, url: string, finish: Record<string, string>) {
  const start = await g.call<{ video_id: string; upload_url: string }>("POST", `${page}/${edge}`, token, { upload_phase: "start" });
  await g.rupload(start.upload_url, token, url);
  const done = await g.call<{ post_id?: string }>("POST", `${page}/${edge}`, token, { upload_phase: "finish", video_id: start.video_id, ...finish });
  return { videoId: start.video_id, postId: done.post_id };
}

export async function fbPublish(g: Graph, input: PublishInput): Promise<{ id: string; permalink?: string }> {
  const { externalId: page, token, media, caption, format } = input;
  const video = media.find((m) => m.kind === "video");

  if (format === "story") {
    const m = media[0];
    if (m.kind === "video") {
      const r = await fbVideoUpload(g, "video_stories", page, token, m.url, {});
      return { id: r.postId ?? r.videoId };
    }
    const photo = await g.call<{ id: string }>("POST", `${page}/photos`, token, { url: m.url, published: "false" });
    const r = await g.call<{ post_id: string }>("POST", `${page}/photo_stories`, token, { photo_id: photo.id });
    return { id: r.post_id };
  }

  if (video && format === "reels") {
    const r = await fbVideoUpload(g, "video_reels", page, token, video.url, { video_state: "PUBLISHED", description: caption });
    return { id: r.videoId, permalink: `https://www.facebook.com/reel/${r.videoId}` };
  }

  if (video) {
    const r = await g.call<{ id: string }>("POST", `${page}/videos`, token, { file_url: video.url, description: caption });
    return { id: r.id, permalink: `https://www.facebook.com/${r.id}` };
  }

  if (media.length === 1) {
    const r = await g.call<{ id: string; post_id?: string }>("POST", `${page}/photos`, token, { url: media[0].url, message: caption });
    return { id: r.post_id ?? r.id, permalink: `https://www.facebook.com/${r.post_id ?? r.id}` };
  }

  const ids: string[] = [];
  for (const m of media) ids.push((await g.call<{ id: string }>("POST", `${page}/photos`, token, { url: m.url, published: "false" })).id);
  const r = await g.call<{ id: string }>("POST", `${page}/feed`, token, {
    message: caption,
    attached_media: JSON.stringify(ids.map((id) => ({ media_fbid: id }))),
  });
  return { id: r.id, permalink: `https://www.facebook.com/${r.id}` };
}
