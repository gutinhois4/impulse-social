import { Graph, MetaError, fbPublish, igAlreadyPublished, igPrepare, igPublish, type Format, type IgState, type MediaRef, type PublishInput } from "./meta";

export interface Deps {
  db: D1Database;
  graph: Graph;
  /** URL temporária (24h) para a rede baixar o arquivo do R2 */
  signUrl(key: string): Promise<string>;
  notify(text: string): Promise<void>;
  trelloComplete(cardId: string, comment: string): Promise<void>;
  deleteMedia(keys: string[]): Promise<void>;
  /** Renova a permissão de 60 dias das contas do Login do Instagram */
  refreshInstagram?(token: string): Promise<{ token: string; expiresIn: number }>;
}

/** Instagram começa a processar o vídeo 1h antes, para publicar no minuto certo. */
export const PREP_MS = 60 * 60 * 1000;
const LEASE_MS = 4 * 60 * 1000;
const BACKOFF_MS = [1, 2, 5, 10, 15].map((m) => m * 60 * 1000);
export const MAX_ATTEMPTS = BACKOFF_MS.length + 1;
const LATE_MS = 10 * 60 * 1000;

const NET_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook" };

interface Row {
  id: string;
  post_id: string;
  network: string;
  status: string;
  attempts: number;
  next_attempt_at: number;
  state: string | null;
  scheduled_at: number;
  format: Format;
  caption: string;
  media: string;
  cover_key: string | null;
  title: string;
  external_id: string;
  access_token: string;
  account_name: string;
  api: "facebook" | "instagram";
}

export async function tick(d: Deps, now = Date.now()): Promise<void> {
  const { results } = await d.db
    .prepare(
      `SELECT t.*, p.scheduled_at, p.format, p.caption, p.media, p.cover_key, p.title,
              a.external_id, a.access_token, a.name AS account_name, a.api
         FROM targets t JOIN posts p ON p.id = t.post_id JOIN accounts a ON a.id = t.account_id
        WHERE t.status IN ('agendado','preparando','pronto','publicando')
          AND t.next_attempt_at <= ?1 AND p.scheduled_at - ?2 <= ?1
        ORDER BY p.scheduled_at LIMIT 15`,
    )
    .bind(now, PREP_MS)
    .all<Row>();

  for (const row of results) {
    // "Lease": evita que duas execuções do cron mexam no mesmo destino ao mesmo tempo.
    const claim = await d.db
      .prepare("UPDATE targets SET next_attempt_at = ?1 WHERE id = ?2 AND next_attempt_at = ?3 AND status = ?4")
      .bind(now + LEASE_MS, row.id, row.next_attempt_at, row.status)
      .run();
    if (!claim.meta.changes) continue;
    try {
      await processTarget(d, row, now);
    } catch (e) {
      await handleError(d, row, e, now);
    }
  }

  await finishPosts(d);
  await watchdog(d, now);
}

async function save(d: Deps, id: string, fields: Record<string, string | number | null>, now: number) {
  const keys = Object.keys(fields);
  const sets = keys.map((k, i) => `${k} = ?${i + 1}`).join(", ");
  await d.db
    .prepare(`UPDATE targets SET ${sets}, updated_at = ?${keys.length + 1} WHERE id = ?${keys.length + 2}`)
    .bind(...keys.map((k) => fields[k]), now, id)
    .run();
}

async function buildInput(d: Deps, row: Row): Promise<PublishInput> {
  const refs = JSON.parse(row.media) as { key: string; kind: "image" | "video" }[];
  const media: MediaRef[] = await Promise.all(refs.map(async (m) => ({ kind: m.kind, url: await d.signUrl(m.key) })));
  return {
    format: row.format,
    caption: row.caption,
    media,
    coverUrl: row.cover_key ? await d.signUrl(row.cover_key) : undefined,
    externalId: row.external_id,
    token: row.access_token,
    api: row.api,
  };
}

async function processTarget(d: Deps, row: Row, now: number) {
  const input = await buildInput(d, row);
  const due = row.scheduled_at <= now;

  if (row.network === "instagram") {
    const state: IgState = row.state ? JSON.parse(row.state) : {};
    let status = row.status;

    if (status === "publicando") {
      // A última tentativa caiu no meio da publicação: confere antes de repetir.
      if (await igAlreadyPublished(d.graph, input, state)) {
        await save(d, row.id, { status: "publicado", last_error: null }, now);
        await d.notify(`✅ ${row.title} — publicado no Instagram (${row.account_name})`);
        return;
      }
      status = "pronto";
    }

    if (status === "agendado" || status === "preparando") {
      let ready: boolean;
      try {
        ready = await igPrepare(d.graph, input, state);
      } catch (e) {
        await save(d, row.id, { state: JSON.stringify(state) }, now);
        throw e;
      }
      status = ready ? "pronto" : "preparando";
      await save(d, row.id, { status, state: JSON.stringify(state), next_attempt_at: ready && !due ? row.scheduled_at : now + 60_000 }, now);
      if (!ready || !due) return;
    }

    if (status === "pronto") {
      if (!due) {
        await save(d, row.id, { next_attempt_at: row.scheduled_at }, now);
        return;
      }
      await save(d, row.id, { status: "publicando" }, now);
      const r = await igPublish(d.graph, input, state);
      await save(d, row.id, { status: "publicado", remote_id: r.id, permalink: r.permalink ?? null, last_error: null }, now);
      await d.notify(`✅ ${row.title} — publicado no Instagram (${row.account_name})${r.permalink ? `\n${r.permalink}` : ""}`);
    }
    return;
  }

  if (row.network === "facebook") {
    if (!due) {
      await save(d, row.id, { next_attempt_at: row.scheduled_at }, now);
      return;
    }
    if (row.status === "publicando") {
      // Não dá para saber se saiu: melhor pedir conferência do que postar duplicado.
      await save(d, row.id, { status: "verificar", last_error: "A publicação foi interrompida no meio. Confira na página se o post saiu." }, now);
      await d.notify(`⚠️ ${row.title} — Facebook (${row.account_name}): a publicação foi interrompida. Confira se o post saiu; se não saiu, use "Tentar de novo" na plataforma.`);
      return;
    }
    await save(d, row.id, { status: "publicando" }, now);
    const r = await fbPublish(d.graph, input);
    await save(d, row.id, { status: "publicado", remote_id: r.id, permalink: r.permalink ?? null, last_error: null }, now);
    await d.notify(`✅ ${row.title} — publicado no Facebook (${row.account_name})${r.permalink ? `\n${r.permalink}` : ""}`);
    return;
  }

  throw new MetaError(`Rede ainda não suportada: ${row.network}`, false);
}

async function handleError(d: Deps, row: Row, e: unknown, now: number) {
  const err = e instanceof MetaError ? e : new MetaError((e as Error)?.message ?? String(e), true);
  const current = await d.db.prepare("SELECT status, state FROM targets WHERE id = ?1").bind(row.id).first<{ status: string; state: string | null }>();
  const wasPublishing = current?.status === "publicando";
  // Sem resposta da rede (queda de conexão/5xx) durante a publicação = não sabemos se saiu.
  const ambiguous = wasPublishing && err.transient && err.code === undefined;

  const attempts = row.attempts + 1;
  const label = `${NET_LABEL[row.network] ?? row.network} (${row.account_name})`;

  if (ambiguous) {
    // Instagram: a próxima rodada confere o container antes de repetir. Facebook: vira "verificar".
    await save(d, row.id, { attempts, last_error: err.message, next_attempt_at: now + 60_000 }, now);
    return;
  }

  const back = row.network === "instagram" ? (current?.status === "preparando" || current?.status === "agendado" ? current.status : "pronto") : "agendado";
  if (err.transient && attempts < MAX_ATTEMPTS) {
    await save(d, row.id, { status: back, attempts, last_error: err.message, next_attempt_at: now + BACKOFF_MS[attempts - 1] }, now);
    return;
  }

  await save(d, row.id, { status: "falhou", attempts, last_error: err.message }, now);
  await d.notify(`❌ ${row.title} — NÃO publicado no ${label}.\nMotivo: ${err.message}\nAbra a plataforma para tentar de novo ou poste manualmente.`);
}

/** Quando todos os destinos de um post saíram, marca o card como completo no Trello. */
async function finishPosts(d: Deps) {
  const { results } = await d.db
    .prepare(
      `SELECT p.id, p.trello_card_id FROM posts p
        WHERE p.trello_done = 0 AND p.trello_card_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM targets t WHERE t.post_id = p.id AND t.status = 'publicado')
          AND NOT EXISTS (SELECT 1 FROM targets t WHERE t.post_id = p.id AND t.status NOT IN ('publicado','cancelado'))`,
    )
    .all<{ id: string; trello_card_id: string }>();

  for (const p of results) {
    const { results: ts } = await d.db
      .prepare("SELECT t.network, t.permalink, a.name FROM targets t JOIN accounts a ON a.id = t.account_id WHERE t.post_id = ?1 AND t.status = 'publicado'")
      .bind(p.id)
      .all<{ network: string; permalink: string | null; name: string }>();
    const lines = ts.map((t) => `- ${NET_LABEL[t.network] ?? t.network} (${t.name})${t.permalink ? `: ${t.permalink}` : ""}`);
    try {
      await d.trelloComplete(p.trello_card_id, `✅ Publicado pela Impulse Social\n${lines.join("\n")}`);
      await d.db.prepare("UPDATE posts SET trello_done = 1 WHERE id = ?1").bind(p.id).run();
    } catch {
      /* tenta de novo no próximo minuto */
    }
  }
}

/** Alerta se algo passou 10 minutos do horário sem sair. */
async function watchdog(d: Deps, now: number) {
  const { results } = await d.db
    .prepare(
      `SELECT t.id, t.network, t.status, t.last_error, p.title, a.name AS account_name
         FROM targets t JOIN posts p ON p.id = t.post_id JOIN accounts a ON a.id = t.account_id
        WHERE t.status IN ('agendado','preparando','pronto','publicando') AND t.late_alerted = 0 AND p.scheduled_at + ?1 < ?2`,
    )
    .bind(LATE_MS, now)
    .all<{ id: string; network: string; status: string; last_error: string | null; title: string; account_name: string }>();
  for (const t of results) {
    await d.db.prepare("UPDATE targets SET late_alerted = 1 WHERE id = ?1").bind(t.id).run();
    await d.notify(`⏰ ${t.title} — ${NET_LABEL[t.network] ?? t.network} (${t.account_name}) está atrasado (status: ${t.status}).${t.last_error ? `\nÚltimo erro: ${t.last_error}` : ""}\nO sistema continua tentando.`);
  }
}

/** Checagem diária: logins das contas e limpeza dos arquivos já publicados. */
export async function daily(d: Deps, now = Date.now()) {
  const { results: accounts } = await d.db
    .prepare("SELECT id, network, external_id, name, access_token, api, token_expires_at FROM accounts")
    .all<{ id: string; network: string; external_id: string; name: string; access_token: string; api: string; token_expires_at: number | null }>();
  for (const a of accounts) {
    try {
      if (a.api === "instagram") {
        // Login do Instagram: a permissão dura 60 dias e é renovada automaticamente.
        if (d.refreshInstagram && a.token_expires_at && a.token_expires_at - now < 20 * 24 * 60 * 60 * 1000) {
          const r = await d.refreshInstagram(a.access_token);
          await d.db.prepare("UPDATE accounts SET access_token = ?1, token_expires_at = ?2 WHERE id = ?3").bind(r.token, now + r.expiresIn * 1000, a.id).run();
          a.access_token = r.token;
        }
        await d.graph.forHost("graph.instagram.com").call("GET", "me", a.access_token, { fields: "user_id" });
      } else {
        await d.graph.call("GET", a.external_id, a.access_token, { fields: "id" });
      }
      await d.db.prepare("UPDATE accounts SET status = 'ok', last_error = NULL WHERE id = ?1").bind(a.id).run();
    } catch (e) {
      const err = e as MetaError;
      if (err.transient) continue;
      await d.db.prepare("UPDATE accounts SET status = 'erro', last_error = ?1 WHERE id = ?2").bind(err.message, a.id).run();
      await d.notify(`🔑 A conexão com ${NET_LABEL[a.network] ?? a.network} (${a.name}) caiu: ${err.message}\nReconecte na plataforma antes do próximo post.`);
    }
  }

  const { results: old } = await d.db
    .prepare(
      `SELECT p.id, p.media, p.cover_key FROM posts p
        WHERE p.media_deleted = 0 AND p.scheduled_at < ?1
          AND NOT EXISTS (SELECT 1 FROM targets t WHERE t.post_id = p.id AND t.status NOT IN ('publicado','cancelado'))`,
    )
    .bind(now - 3 * 24 * 60 * 60 * 1000)
    .all<{ id: string; media: string; cover_key: string | null }>();
  for (const p of old) {
    const keys = (JSON.parse(p.media) as { key: string }[]).map((m) => m.key);
    if (p.cover_key) keys.push(p.cover_key);
    await d.deleteMedia(keys);
    await d.db.prepare("UPDATE posts SET media_deleted = 1 WHERE id = ?1").bind(p.id).run();
  }
}
