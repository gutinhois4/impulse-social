import { beforeEach, describe, expect, it } from "vitest";
import { makeD1 } from "./d1";
import { Graph } from "../src/meta";
import { daily, tick, type Deps } from "../src/engine";

const MIN = 60_000;
const T = Date.parse("2026-12-05T13:00:00Z"); // sábado 10h em Brasília

type Handler = (method: string, url: URL, body: URLSearchParams) => unknown;

function setup(handler: Handler) {
  const db = makeD1();
  const calls: { method: string; path: string; host: string; body: URLSearchParams }[] = [];
  const alerts: string[] = [];
  const trello: string[] = [];
  const fetcher = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? "GET";
    const body = init?.body instanceof URLSearchParams ? init.body : new URLSearchParams();
    calls.push({ method, path: url.pathname.replace(/^\/v\d+\.\d+\//, ""), host: url.hostname, body });
    const out = handler(method, url, body);
    if (out instanceof Error) throw out;
    if (out && typeof out === "object" && "__status" in out) {
      const { __status, ...rest } = out as { __status: number };
      return new Response(JSON.stringify(rest), { status: __status });
    }
    return new Response(JSON.stringify(out ?? {}), { status: 200 });
  }) as typeof fetch;

  const deps: Deps = {
    db,
    graph: new Graph("v23.0", fetcher),
    signUrl: async (k) => `https://r2.example/${k}?sig=1`,
    notify: async (t) => { alerts.push(t); },
    trelloComplete: async (card) => { trello.push(card); },
    deleteMedia: async () => {},
  };
  return { db, deps, calls, alerts, trello };
}

async function seed(db: D1Database, network: "instagram" | "facebook", format = "reels", media = [{ key: "v.mp4", kind: "video" }]) {
  await db.prepare("INSERT INTO accounts (id, network, external_id, name, access_token, updated_at) VALUES (?1, ?2, ?3, 'Ecocitrus', 'tok', 0)").bind(`${network}:1`, network, network === "instagram" ? "IG1" : "PAGE1").run();
  await db.prepare("INSERT INTO posts (id, board_id, trello_card_id, title, scheduled_at, format, caption, media, cover_key, created_at) VALUES ('p1','b','card1','05.12 Sáb 10H',?1,?2,'Legenda',?3,'capa.jpg',0)").bind(T, format, JSON.stringify(media)).run();
  await db.prepare("INSERT INTO targets (id, post_id, account_id, network, status, next_attempt_at, updated_at) VALUES ('t1','p1',?1,?2,'agendado',0,0)").bind(`${network}:1`, network).run();
}

const target = (db: D1Database) => db.prepare("SELECT * FROM targets WHERE id='t1'").first<Record<string, unknown>>();

describe("Instagram", () => {
  let statusSeq: string[];
  beforeEach(() => { statusSeq = ["IN_PROGRESS", "FINISHED"]; });
  const ig: Handler = (method, url) => {
    if (method === "POST" && url.pathname.endsWith("/IG1/media")) return { id: "C1" };
    if (method === "GET" && url.pathname.endsWith("/C1")) return { status_code: statusSeq.shift() ?? "FINISHED" };
    if (method === "POST" && url.pathname.endsWith("/media_publish")) return { id: "M1" };
    if (method === "GET" && url.pathname.endsWith("/M1")) return { permalink: "https://instagram.com/p/x" };
  };

  it("prepara 1h antes e publica no horário exato, uma única vez", async () => {
    const { db, deps, calls, alerts, trello } = setup(ig);
    await seed(db, "instagram");

    await tick(deps, T - 2 * 60 * MIN);
    expect(calls).toHaveLength(0); // longe demais

    await tick(deps, T - 50 * MIN);
    expect((await target(db))!.status).toBe("preparando");
    const created = calls.find((c) => c.path.endsWith("IG1/media"))!;
    expect(created.body.get("media_type")).toBe("REELS");
    expect(created.body.get("cover_url")).toContain("capa.jpg");

    await tick(deps, T - 49 * MIN);
    expect((await target(db))!.status).toBe("pronto");

    await tick(deps, T - 10 * MIN);
    expect(calls.filter((c) => c.path.endsWith("media_publish"))).toHaveLength(0);

    await tick(deps, T + 5_000);
    const t = (await target(db))!;
    expect(t.status).toBe("publicado");
    expect(t.permalink).toBe("https://instagram.com/p/x");
    expect(trello).toEqual(["card1"]);
    expect(alerts[0]).toContain("✅");

    await tick(deps, T + 2 * MIN);
    expect(calls.filter((c) => c.path.endsWith("media_publish"))).toHaveLength(1);
  });

  it("queda de rede durante a publicação: confere antes e não posta duplicado", async () => {
    let publishCalls = 0;
    const { db, deps } = setup((m, u, b) => {
      if (m === "POST" && u.pathname.endsWith("/media_publish")) { publishCalls++; return new Error("socket hang up"); }
      if (m === "GET" && u.pathname.endsWith("/C1")) return { status_code: publishCalls ? "PUBLISHED" : "FINISHED" };
      return ig(m, u, b);
    });
    await seed(db, "instagram");
    await tick(deps, T - 30 * MIN);
    await tick(deps, T);
    expect((await target(db))!.status).toBe("publicando");
    await tick(deps, T + 2 * MIN);
    expect((await target(db))!.status).toBe("publicado");
    expect(publishCalls).toBe(1);
  });

  it("duas execuções simultâneas do cron não publicam duas vezes", async () => {
    const { db, deps, calls } = setup(ig);
    await seed(db, "instagram");
    await tick(deps, T - 30 * MIN);
    await tick(deps, T - 29 * MIN);
    await Promise.all([tick(deps, T), tick(deps, T)]);
    expect(calls.filter((c) => c.path.endsWith("media_publish"))).toHaveLength(1);
  });

  it("conta do Login do Instagram publica pelo graph.instagram.com", async () => {
    const { db, deps, calls } = setup(ig);
    await seed(db, "instagram");
    await db.prepare("UPDATE accounts SET api = 'instagram'").run();
    await tick(deps, T - 30 * MIN);
    await tick(deps, T - 29 * MIN);
    await tick(deps, T);
    expect((await target(db))!.status).toBe("publicado");
    expect(new Set(calls.map((c) => c.host))).toEqual(new Set(["graph.instagram.com"]));
  });

  it("carrossel cria os itens e o container pai", async () => {
    const { db, deps, calls } = setup(ig);
    await seed(db, "instagram", "carrossel", [{ key: "1.jpg", kind: "image" }, { key: "2.jpg", kind: "image" }]);
    await tick(deps, T - 30 * MIN);
    const media = calls.filter((c) => c.path.endsWith("IG1/media"));
    expect(media).toHaveLength(3);
    expect(media[0].body.get("is_carousel_item")).toBe("true");
    expect(media[2].body.get("media_type")).toBe("CAROUSEL");
    expect(media[2].body.get("caption")).toBe("Legenda");
  });
});

describe("Facebook", () => {
  it("erro temporário: tenta de novo e publica", async () => {
    let fail = 2;
    const { db, deps, alerts } = setup((m, u) => {
      if (u.pathname.endsWith("/PAGE1/photos")) return fail-- > 0 ? { __status: 400, error: { message: "Rate limit", code: 4 } } : { id: "PH", post_id: "PAGE1_99" };
    });
    await seed(db, "facebook", "post", [{ key: "1.jpg", kind: "image" }]);
    await tick(deps, T);
    expect((await target(db))!).toMatchObject({ status: "agendado", attempts: 1 });
    await tick(deps, T + 1 * MIN);
    expect((await target(db))!).toMatchObject({ status: "agendado", attempts: 2 });
    await tick(deps, T + 3 * MIN);
    expect((await target(db))!.status).toBe("publicado");
    expect(alerts.some((a) => a.includes("❌"))).toBe(false);
  });

  it("login expirado: falha na hora e avisa", async () => {
    const { db, deps, alerts } = setup(() => ({ __status: 400, error: { message: "Session expired", code: 190 } }));
    await seed(db, "facebook", "post", [{ key: "1.jpg", kind: "image" }]);
    await tick(deps, T);
    expect((await target(db))!.status).toBe("falhou");
    expect(alerts[0]).toContain("NÃO publicado");
    expect(alerts[0]).toContain("expirou");
  });

  it("falha ambígua: pede conferência em vez de repostar", async () => {
    let n = 0;
    const { db, deps, alerts } = setup((m, u) => {
      if (u.pathname.endsWith("/PAGE1/photos")) { n++; return new Error("timeout"); }
    });
    await seed(db, "facebook", "post", [{ key: "1.jpg", kind: "image" }]);
    await tick(deps, T);
    await tick(deps, T + 2 * MIN);
    expect((await target(db))!.status).toBe("verificar");
    expect(n).toBe(1);
    expect(alerts[0]).toContain("Confira");
  });

  it("Reels usa o upload em 3 etapas", async () => {
    const { db, deps, calls } = setup((m, u, b) => {
      if (u.pathname.endsWith("/video_reels") && b.get("upload_phase") === "start") return { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/v23.0/V1" };
      if (u.hostname === "rupload.facebook.com") return { success: true };
      if (u.pathname.endsWith("/video_reels")) return { success: true };
    });
    await seed(db, "facebook");
    await tick(deps, T);
    expect((await target(db))!).toMatchObject({ status: "publicado", permalink: "https://www.facebook.com/reel/V1" });
    expect(calls.map((c) => c.path)).toEqual(["PAGE1/video_reels", "/video-upload/v23.0/V1", "PAGE1/video_reels"]);
  });
});

describe("renovação", () => {
  it("renova a permissão do Login do Instagram perto de vencer", async () => {
    const { db, deps } = setup(() => ({ user_id: "IG1" }));
    await seed(db, "instagram");
    await db.prepare("UPDATE accounts SET api = 'instagram', token_expires_at = ?1").bind(T + 5 * 24 * 60 * MIN).run();
    deps.refreshInstagram = async () => ({ token: "novo", expiresIn: 5184000 });
    await daily(deps, T);
    const a = await db.prepare("SELECT access_token, status FROM accounts").first<{ access_token: string; status: string }>();
    expect(a).toEqual({ access_token: "novo", status: "ok" });
  });
});

describe("alertas", () => {
  it("avisa quando um post passa 10 min do horário", async () => {
    const { db, deps, alerts } = setup(() => ({ __status: 500, error: { message: "Erro interno", code: 2 } }));
    await seed(db, "facebook", "post", [{ key: "1.jpg", kind: "image" }]);
    for (const m of [0, 1, 3, 8, 11]) await tick(deps, T + m * MIN);
    expect(alerts.filter((a) => a.includes("atrasado"))).toHaveLength(1);
  });

  it("checagem diária detecta login caído", async () => {
    const { db, deps, alerts } = setup(() => ({ __status: 400, error: { message: "Token inválido", code: 190 } }));
    await seed(db, "instagram");
    await daily(deps, T);
    expect(alerts[0]).toContain("Reconecte");
  });
});
