import { AwsClient } from "aws4fetch";
import { Graph } from "./meta";
import { daily, tick, type Deps } from "./engine";

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  GRAPH_VERSION: string;
  R2_BUCKET: string;
  ADMIN_SECRET: string;
  META_APP_ID: string;
  META_CONFIG_ID?: string;
  META_APP_SECRET: string;
  INSTAGRAM_APP_ID?: string;
  INSTAGRAM_APP_SECRET?: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  TRELLO_KEY?: string;
  TRELLO_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

const FORMATS = ["reels", "post", "carrossel", "story"];
const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
].join(",");

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

function html(body: string, status = 200) {
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;background:#1d2125;color:#dee4ea;padding:2rem;max-width:40rem;margin:auto">${body}</body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function presigner(env: Env) {
  const aws = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
  return async (key: string, method: "GET" | "PUT", expires = 86400) => {
    const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`);
    url.searchParams.set("X-Amz-Expires", String(expires));
    const signed = await aws.sign(new Request(url, { method }), { aws: { signQuery: true } });
    return signed.url;
  };
}

function deps(env: Env): Deps {
  const sign = presigner(env);
  return {
    db: env.DB,
    graph: new Graph(env.GRAPH_VERSION),
    signUrl: (key) => sign(key, "GET"),
    notify: (text) => notify(env, text),
    async trelloComplete(cardId, comment) {
      if (!env.TRELLO_KEY || !env.TRELLO_TOKEN) return;
      const auth = `key=${env.TRELLO_KEY}&token=${env.TRELLO_TOKEN}`;
      const r1 = await fetch(`https://api.trello.com/1/cards/${cardId}?dueComplete=true&${auth}`, { method: "PUT" });
      if (!r1.ok) throw new Error(`Trello ${r1.status}`);
      await fetch(`https://api.trello.com/1/cards/${cardId}/actions/comments?${auth}&text=${encodeURIComponent(comment)}`, { method: "POST" });
    },
    async refreshInstagram(token) {
      const r: { access_token?: string; expires_in?: number; error?: { message: string } } = await (
        await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`)
      ).json();
      if (!r.access_token) throw new Error(r.error?.message ?? "Falha ao renovar a permissão do Instagram");
      return { token: r.access_token, expiresIn: r.expires_in ?? 5184000 };
    },
    async deleteMedia(keys) {
      if (keys.length) await env.MEDIA.delete(keys);
    },
  };
}

async function notify(env: Env, text: string) {
  console.log("[alerta]", text);
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    console.error("Falha ao enviar alerta no Telegram", e);
  }
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ------------------------------------------------------------------- OAuth Meta

async function validStartLink(env: Env, url: URL) {
  const [lts, lsig] = (url.searchParams.get("t") ?? "").split(".");
  return Boolean(lts && lsig && safeEqual(lsig, await hmac(env.ADMIN_SECRET, `start:${lts}`)) && Date.now() - Number(lts) <= 10 * 60 * 1000);
}

async function newState(env: Env) {
  const ts = String(Date.now());
  return `${ts}.${await hmac(env.ADMIN_SECRET, ts)}`;
}

async function validState(env: Env, url: URL) {
  const [ts, sig] = (url.searchParams.get("state") ?? "").split(".");
  return Boolean(ts && sig && safeEqual(sig, await hmac(env.ADMIN_SECRET, ts)) && Date.now() - Number(ts) <= 15 * 60 * 1000);
}

// ------------------------------------------------- Login do Instagram (sem Página do Facebook)

const IG_SCOPES = "instagram_business_basic,instagram_business_content_publish";

async function instagramStart(env: Env, url: URL) {
  if (!env.INSTAGRAM_APP_ID || !env.INSTAGRAM_APP_SECRET)
    return html("<h2>Login do Instagram ainda não configurado</h2><p>Cadastre INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET no despertador.</p>", 500);
  if (!(await validStartLink(env, url))) return html("<h2>Link inválido ou expirado. Clique em conectar de novo na plataforma.</h2>", 403);
  const auth = new URL("https://www.instagram.com/oauth/authorize");
  auth.searchParams.set("client_id", env.INSTAGRAM_APP_ID);
  auth.searchParams.set("redirect_uri", `${url.origin}/oauth/instagram/callback`);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", IG_SCOPES);
  auth.searchParams.set("state", await newState(env));
  auth.searchParams.set("force_reauth", "true"); // sempre pede login: dá para conectar um cliente depois do outro
  return Response.redirect(auth.toString(), 302);
}

async function instagramCallback(env: Env, url: URL) {
  if (!(await validState(env, url))) return html("<h2>Link expirado. Volte à plataforma e clique em conectar de novo.</h2>", 400);
  const code = url.searchParams.get("code");
  if (!code) return html(`<h2>Conexão cancelada</h2><p>${esc(url.searchParams.get("error_description") ?? "")}</p>`, 400);

  const form = new URLSearchParams({
    client_id: env.INSTAGRAM_APP_ID!,
    client_secret: env.INSTAGRAM_APP_SECRET!,
    grant_type: "authorization_code",
    redirect_uri: `${url.origin}/oauth/instagram/callback`,
    code: code.replace(/#_$/, ""),
  });
  type ShortRes = { access_token?: string; data?: { access_token: string }[]; error_message?: string; error?: { message: string } };
  const shortRes: ShortRes = await (await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form })).json();
  const short = shortRes.access_token ?? shortRes.data?.[0]?.access_token;
  if (!short) return html(`<h2>Erro ao conectar</h2><p>${esc(shortRes.error_message ?? shortRes.error?.message ?? "")}</p>`, 400);

  const long: { access_token?: string; expires_in?: number } = await (
    await fetch(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env.INSTAGRAM_APP_SECRET!, access_token: short })}`)
  ).json();
  const token = long.access_token ?? short;
  const expiresAt = Date.now() + (long.expires_in ?? 3600) * 1000;

  const me: { user_id?: string; id?: string; username?: string; name?: string; profile_picture_url?: string; account_type?: string; error?: { message: string } } = await (
    await fetch(`https://graph.instagram.com/${env.GRAPH_VERSION}/me?${new URLSearchParams({ fields: "user_id,username,name,profile_picture_url,account_type", access_token: token })}`)
  ).json();
  const igId = me.user_id ?? me.id;
  if (!igId) return html(`<h2>Erro ao ler a conta</h2><p>${esc(me.error?.message ?? "")}</p>`, 400);

  await env.DB.prepare(
    `INSERT INTO accounts (id, network, external_id, name, username, picture, access_token, api, token_expires_at, status, last_error, updated_at)
     VALUES (?1, 'instagram', ?2, ?3, ?4, ?5, ?6, 'instagram', ?7, 'ok', NULL, ?8)
     ON CONFLICT(id) DO UPDATE SET external_id = excluded.external_id, name = excluded.name, username = excluded.username,
       picture = excluded.picture, access_token = excluded.access_token, api = 'instagram', token_expires_at = excluded.token_expires_at,
       status = 'ok', last_error = NULL, updated_at = excluded.updated_at`,
  ).bind(`instagram:${igId}`, igId, me.name || me.username || igId, me.username ?? null, me.profile_picture_url ?? null, token, expiresAt, Date.now()).run();

  return html(`<h2>✅ Instagram @${esc(me.username ?? igId)} conectado</h2>
<p>Agora volte à plataforma, clique em <b>Gerenciar</b> no cliente certo e marque esta conta.</p>
<p>Para conectar o próximo cliente, clique de novo em <b>Conectar Instagram</b> na plataforma: o Instagram vai pedir o login da outra conta.</p>`);
}

async function metaStart(env: Env, url: URL) {
  if (!env.META_APP_ID || !env.META_APP_SECRET)
    return html("<h2>App da Meta ainda não configurado</h2><p>Cadastre META_APP_ID e META_APP_SECRET no despertador (passo 5 do guia).</p>", 500);
  // Link de uso único gerado pela plataforma (válido por 10 minutos), para a senha nunca aparecer no navegador.
  const [lts, lsig] = (url.searchParams.get("t") ?? "").split(".");
  if (!lts || !lsig || !safeEqual(lsig, await hmac(env.ADMIN_SECRET, `start:${lts}`)) || Date.now() - Number(lts) > 10 * 60 * 1000)
    return html("<h2>Link inválido ou expirado. Clique em conectar de novo na plataforma.</h2>", 403);
  const ts = String(Date.now());
  const state = `${ts}.${await hmac(env.ADMIN_SECRET, ts)}`;
  const dialog = new URL(`https://www.facebook.com/${env.GRAPH_VERSION}/dialog/oauth`);
  dialog.searchParams.set("client_id", env.META_APP_ID);
  dialog.searchParams.set("redirect_uri", `${url.origin}/oauth/meta/callback`);
  dialog.searchParams.set("state", state);
  // Apps do tipo Empresa usam "Login do Facebook para Empresas", que pede um config_id no lugar das permissões.
  if (env.META_CONFIG_ID) dialog.searchParams.set("config_id", env.META_CONFIG_ID);
  else dialog.searchParams.set("scope", META_SCOPES);
  return Response.redirect(dialog.toString(), 302);
}

async function metaCallback(env: Env, url: URL) {
  const [ts, sig] = (url.searchParams.get("state") ?? "").split(".");
  if (!ts || !sig || !safeEqual(sig, await hmac(env.ADMIN_SECRET, ts)) || Date.now() - Number(ts) > 15 * 60 * 1000)
    return html("<h2>Link expirado. Volte à plataforma e clique em conectar de novo.</h2>", 400);
  const code = url.searchParams.get("code");
  if (!code) return html(`<h2>Conexão cancelada</h2><p>${esc(url.searchParams.get("error_description") ?? "")}</p>`, 400);

  const g = `https://graph.facebook.com/${env.GRAPH_VERSION}`;
  const base = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET };
  const short = await (await fetch(`${g}/oauth/access_token?${new URLSearchParams({ ...base, redirect_uri: `${url.origin}/oauth/meta/callback`, code })}`)).json<{ access_token?: string; error?: { message: string } }>();
  if (!short.access_token) return html(`<h2>Erro ao conectar</h2><p>${esc(short.error?.message ?? "")}</p>`, 400);
  const long = await (await fetch(`${g}/oauth/access_token?${new URLSearchParams({ ...base, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token })}`)).json<{ access_token?: string }>();
  const userToken = long.access_token ?? short.access_token;

  type Page = { id: string; name: string; access_token: string; picture?: { data?: { url?: string } }; instagram_business_account?: { id: string; username?: string; profile_picture_url?: string } };
  const pages: Page[] = [];
  let next: string | undefined = `${g}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}", limit: "100", access_token: userToken })}`;
  while (next) {
    const r: { data?: Page[]; paging?: { next?: string }; error?: { message: string } } = await (await fetch(next)).json();
    if (r.error) break; // tokens de sistema (login unificado) podem não listar páginas: seguimos pelo debug_token
    pages.push(...(r.data ?? []));
    next = r.paging?.next;
  }

  // Login unificado / Login do Facebook para Empresas: os ativos autorizados vêm nos "granular_scopes" do token.
  const extraIg: { id: string; username?: string; name?: string; profile_picture_url?: string }[] = [];
  try {
    const dbg: { data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } } = await (
      await fetch(`${g}/debug_token?${new URLSearchParams({ input_token: userToken, access_token: `${env.META_APP_ID}|${env.META_APP_SECRET}` })}`)
    ).json();
    const scopes = dbg.data?.granular_scopes ?? [];
    const known = new Set(pages.flatMap((p) => [p.id, p.instagram_business_account?.id].filter(Boolean) as string[]));
    const igIds = new Set(scopes.filter((x) => x.scope.startsWith("instagram_")).flatMap((x) => x.target_ids ?? []));
    const pageIds = new Set(scopes.filter((x) => x.scope.startsWith("pages_")).flatMap((x) => x.target_ids ?? []));
    for (const id of pageIds) {
      if (known.has(id)) continue;
      const pg: Page & { error?: unknown } = await (
        await fetch(`${g}/${id}?${new URLSearchParams({ fields: "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}", access_token: userToken })}`)
      ).json();
      if (pg.id && !pg.error) {
        pages.push({ ...pg, access_token: pg.access_token ?? userToken });
        known.add(pg.id);
        if (pg.instagram_business_account) known.add(pg.instagram_business_account.id);
      }
    }
    for (const id of igIds) {
      if (known.has(id)) continue;
      const ig: { id?: string; username?: string; name?: string; profile_picture_url?: string } = await (
        await fetch(`${g}/${id}?${new URLSearchParams({ fields: "id,username,name,profile_picture_url", access_token: userToken })}`)
      ).json();
      if (ig.id) extraIg.push({ ...ig, id: ig.id });
    }
  } catch {
    /* sem debug_token: ficamos só com as páginas */
  }

  const now = Date.now();
  const upsert = env.DB.prepare(
    `INSERT INTO accounts (id, network, external_id, name, username, picture, access_token, status, last_error, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'ok', NULL, ?8)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, username = excluded.username, picture = excluded.picture,
       access_token = excluded.access_token, api = 'facebook', token_expires_at = NULL, status = 'ok', last_error = NULL, updated_at = excluded.updated_at`,
  );
  const stmts: D1PreparedStatement[] = [];
  const lines: string[] = [];
  for (const p of pages) {
    stmts.push(upsert.bind(`facebook:${p.id}`, "facebook", p.id, p.name, null, p.picture?.data?.url ?? null, p.access_token, now));
    const ig = p.instagram_business_account;
    if (ig) stmts.push(upsert.bind(`instagram:${ig.id}`, "instagram", ig.id, p.name, ig.username ?? null, ig.profile_picture_url ?? null, p.access_token, now));
    lines.push(`<li>${esc(p.name)} — Facebook${ig ? ` + Instagram @${esc(ig.username ?? ig.id)}` : " (sem Instagram profissional ligado)"}</li>`);
  }
  for (const ig of extraIg) {
    stmts.push(upsert.bind(`instagram:${ig.id}`, "instagram", ig.id, ig.name || ig.username || ig.id, ig.username ?? null, ig.profile_picture_url ?? null, userToken, now));
    lines.push(`<li>Instagram @${esc(ig.username ?? ig.id)}</li>`);
  }
  if (stmts.length) await env.DB.batch(stmts);
  if (!lines.length)
    return html(`<h2>Nenhuma conta encontrada</h2><p>O login funcionou, mas nenhuma Página ou Instagram foi autorizado. Clique em conectar de novo e, na tela da Meta, marque as contas dos clientes.</p>`, 400);
  return html(`<h2>✅ ${lines.length} conta(s) conectada(s)</h2><ul>${lines.join("")}</ul><p>Pode fechar esta aba e voltar à plataforma.</p>`);
}

// ---------------------------------------------------------------------- API

interface NewPost {
  boardId: string;
  trelloCardId?: string;
  title: string;
  scheduledAt: string;
  format: string;
  caption: string;
  media: { key: string; kind: "image" | "video" }[];
  coverKey?: string;
  accountIds: string[];
}

async function createPost(env: Env, body: NewPost) {
  if (!FORMATS.includes(body.format)) return json({ error: "Formato inválido" }, 400);
  if (!body.media?.length) return json({ error: "Post sem mídia" }, 400);
  if (!body.accountIds?.length) return json({ error: "Escolha pelo menos uma rede" }, 400);
  const when = Date.parse(body.scheduledAt);
  if (Number.isNaN(when)) return json({ error: "Data inválida" }, 400);

  for (const key of [...body.media.map((m) => m.key), ...(body.coverKey ? [body.coverKey] : [])]) {
    if (!(await env.MEDIA.head(key))) return json({ error: `Arquivo não encontrado no armazenamento: ${key}` }, 400);
  }

  const placeholders = body.accountIds.map((_, i) => `?${i + 1}`).join(",");
  const { results: accounts } = await env.DB.prepare(`SELECT id, network, name, status FROM accounts WHERE id IN (${placeholders})`).bind(...body.accountIds).all<{ id: string; network: string; name: string; status: string }>();
  if (accounts.length !== body.accountIds.length) return json({ error: "Alguma conta escolhida não está conectada" }, 400);
  const broken = accounts.find((a) => a.status !== "ok");
  if (broken) return json({ error: `A conexão de ${broken.name} (${broken.network}) caiu. Reconecte antes de agendar.` }, 400);

  // Se o card já tinha agendamento ativo, cancela o anterior (reagendar não duplica).
  if (body.trelloCardId) {
    await env.DB.prepare(
      `UPDATE targets SET status = 'cancelado', updated_at = ?1
        WHERE status IN ('agendado','preparando','pronto') AND post_id IN (SELECT id FROM posts WHERE trello_card_id = ?2)`,
    ).bind(Date.now(), body.trelloCardId).run();
  }

  const now = Date.now();
  const postId = crypto.randomUUID();
  const stmts = [
    env.DB.prepare(
      `INSERT INTO posts (id, board_id, trello_card_id, title, scheduled_at, format, caption, media, cover_key, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    ).bind(postId, body.boardId, body.trelloCardId ?? null, body.title, Math.max(when, now), body.format, body.caption ?? "", JSON.stringify(body.media), body.coverKey ?? null, now),
    ...accounts.map((a) =>
      env.DB.prepare(
        `INSERT INTO targets (id, post_id, account_id, network, status, next_attempt_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'agendado', 0, ?5)`,
      ).bind(crypto.randomUUID(), postId, a.id, a.network, now),
    ),
  ];
  await env.DB.batch(stmts);
  return json({ id: postId }, 201);
}

async function listPosts(env: Env, boardId: string | null) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.board_id, p.trello_card_id, p.title, p.scheduled_at, p.format,
            t.id AS target_id, t.status, t.network, t.permalink, t.last_error, t.attempts, a.name AS account_name, a.username
       FROM posts p JOIN targets t ON t.post_id = p.id JOIN accounts a ON a.id = t.account_id
      WHERE (?1 IS NULL OR p.board_id = ?1) AND p.scheduled_at > ?2
      ORDER BY p.scheduled_at`,
  ).bind(boardId, Date.now() - 45 * 24 * 60 * 60 * 1000).all();
  return json(results);
}

async function api(env: Env, req: Request, url: URL): Promise<Response> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${env.ADMIN_SECRET}`)) return json({ error: "Não autorizado" }, 401);
  const path = url.pathname.replace(/^\/api/, "");
  const m = (re: RegExp) => path.match(re);
  let r: RegExpMatchArray | null;

  if (req.method === "GET" && path === "/accounts") {
    const { results } = await env.DB.prepare("SELECT id, network, external_id, name, username, picture, status, last_error FROM accounts ORDER BY name").all();
    return json(results);
  }
  if ((r = m(/^\/clients\/([^/]+)\/accounts$/))) {
    const board = decodeURIComponent(r[1]);
    if (req.method === "GET") {
      const { results } = await env.DB.prepare("SELECT account_id FROM client_accounts WHERE board_id = ?1").bind(board).all<{ account_id: string }>();
      return json(results.map((x) => x.account_id));
    }
    if (req.method === "PUT") {
      const { accountIds } = await req.json<{ accountIds: string[] }>();
      await env.DB.batch([
        env.DB.prepare("DELETE FROM client_accounts WHERE board_id = ?1").bind(board),
        ...accountIds.map((id) => env.DB.prepare("INSERT INTO client_accounts (board_id, account_id) VALUES (?1, ?2)").bind(board, id)),
      ]);
      return json({ ok: true });
    }
  }
  if (req.method === "POST" && path === "/uploads") {
    const { files } = await req.json<{ files: { name: string }[] }>();
    const sign = presigner(env);
    const day = new Date().toISOString().slice(0, 10);
    const out = await Promise.all(
      files.map(async (f) => {
        const key = `${day}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]+/g, "_")}`;
        return { key, uploadUrl: await sign(key, "PUT", 3600) };
      }),
    );
    return json(out);
  }
  if (req.method === "POST" && path === "/posts") return createPost(env, await req.json<NewPost>());
  if (req.method === "GET" && path === "/posts") return listPosts(env, url.searchParams.get("boardId"));
  if (req.method === "POST" && (r = m(/^\/posts\/([^/]+)\/cancel$/))) {
    await env.DB.prepare("UPDATE targets SET status = 'cancelado', updated_at = ?1 WHERE post_id = ?2 AND status IN ('agendado','preparando','pronto','falhou','verificar')").bind(Date.now(), r[1]).run();
    return json({ ok: true });
  }
  if (req.method === "POST" && (r = m(/^\/targets\/([^/]+)\/retry$/))) {
    await env.DB.prepare(
      "UPDATE targets SET status = 'agendado', state = NULL, attempts = 0, next_attempt_at = 0, late_alerted = 0, updated_at = ?1 WHERE id = ?2 AND status IN ('falhou','verificar')",
    ).bind(Date.now(), r[1]).run();
    await env.DB.prepare("UPDATE posts SET scheduled_at = MAX(scheduled_at, ?1) WHERE id = (SELECT post_id FROM targets WHERE id = ?2)").bind(Date.now(), r[1]).run();
    return json({ ok: true });
  }
  if (req.method === "POST" && (r = m(/^\/targets\/([^/]+)\/mark-published$/))) {
    await env.DB.prepare("UPDATE targets SET status = 'publicado', updated_at = ?1 WHERE id = ?2 AND status IN ('falhou','verificar')").bind(Date.now(), r[1]).run();
    return json({ ok: true });
  }
  if (req.method === "POST" && path === "/oauth-link") {
    const ts = String(Date.now());
    const kind = url.searchParams.get("kind") === "instagram" ? "instagram" : "meta";
    return json({ url: `${url.origin}/oauth/${kind}/start?t=${ts}.${await hmac(env.ADMIN_SECRET, `start:${ts}`)}` });
  }
  if (req.method === "POST" && path === "/test-alert") {
    await notify(env, "🔔 Teste de alerta da Impulse Social: está funcionando!");
    return json({ ok: true });
  }
  return json({ error: "Rota não encontrada" }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/health") return json({ ok: true, time: new Date().toISOString() });
      if (url.pathname === "/oauth/meta/start") return metaStart(env, url);
      if (url.pathname === "/oauth/meta/callback") return metaCallback(env, url);
      if (url.pathname === "/oauth/instagram/start") return instagramStart(env, url);
      if (url.pathname === "/oauth/instagram/callback") return instagramCallback(env, url);
      if (url.pathname.startsWith("/api/")) return await api(env, req, url);
      return html("<h2>Impulse Social — despertador</h2><p>Funcionando.</p>");
    } catch (e) {
      console.error(e);
      return json({ error: (e as Error).message }, 500);
    }
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const d = deps(env);
    if (event.cron === "0 11 * * *") ctx.waitUntil(daily(d));
    else ctx.waitUntil(tick(d));
  },
};
