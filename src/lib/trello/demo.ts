import type { Client, Post } from "../types";
import { cardToPost, type TrelloCard } from "./parse";

/** Dados de exemplo usados enquanto a chave do Trello não está configurada. */
const c = (id: string, name: string, extra: Partial<Client> = {}): Client => ({
  id, name, starred: false, backgroundColor: "#0c3a7d", backgroundGradient: null, backgroundImage: null,
  trelloUrl: "https://trello.com", ...extra,
});

export const demoClients: Client[] = [
  c("toco", "Toco Consorcios", { starred: true, backgroundColor: "#b04632" }),
  c("gringo", "Gringo", { starred: true, backgroundColor: "#519839" }),
  c("ecocitrus", "ECOCITRUS", { starred: true, backgroundGradient: ["#e74c3c", "#f39c12"] }),
  c("ecocitrus-usina", "Ecocitrus Usina", { starred: true, backgroundColor: "#5d7a3a" }),
  c("bergstell", "BERGSTELL", { starred: true, backgroundColor: "#0c3a7d" }),
  c("milonga", "Azeite Milonga", { backgroundColor: "#4a5a1f" }),
  c("brazah", "Brazah", { backgroundColor: "#1d1d1d" }),
  c("celebrasa", "CELEBRASA"),
  c("janaina", "Dra. Janaína Marca", { backgroundGradient: ["#0b2a5b", "#1f6fb2"] }),
  c("leticia", "Dra. Leticia", { backgroundGradient: ["#7b5bd6", "#e07ac3"] }),
  c("eduarda", "Dra.Eduarda Vogel", { backgroundGradient: ["#7b5bd6", "#e07ac3"] }),
  c("fernanda", "Dra.Fernanda", { backgroundColor: "#838c91" }),
  c("fdg", "FDG", { backgroundGradient: ["#0b2a5b", "#1f6fb2"] }),
  c("fuel", "FUEL"),
  c("griebeler", "GRIEBELER", { backgroundGradient: ["#8a4b12", "#d99a3b"] }),
];

const img = (id: string, name: string) => ({ id, name, url: "", mimeType: "image/png", isUpload: true });
const pages = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => img(`${prefix}-${i + 1}`, `PAG 0${i + 1}.png`));

const legenda =
  "Antes da extração, existe uma preparação da matéria-prima. A lavagem faz parte desse trabalho e atua na limpeza da superfície dos citros.\n\n" +
  "Neste carrossel, mostramos essa etapa e a movimentação dos frutos pelas esteiras da agroindústria Ecocitrus.\n\n" +
  "Fale com o comercial da Ecocitrus para conversar sobre produtos e possibilidades de processamento.";

const cards: [string, Omit<TrelloCard, "idList" | "idBoard" | "url" | "labels" | "dueComplete"> & Partial<TrelloCard>][] = [
  ["DEZEMBRO | SEMANA 1", { id: "e1", name: "30.11- Seg 16H | Fotos PGS", desc: "Prêmio Gaúcho de Sustentabilidade 🏆", dueComplete: true, attachments: pages("e1", 3), cover: { idAttachment: "e1-1" } }],
  ["DEZEMBRO | SEMANA 1", { id: "e2", name: "03.12- Qui 18H", desc: legenda, dueComplete: true, attachments: pages("e2", 5), cover: { idAttachment: "e2-1" } }],
  ["DEZEMBRO | SEMANA 1", { id: "e3", name: "05.12- Sáb 10H | O sabor começa na colheita", desc: "O sabor começa na colheita! 🍊\n\nhttps://drive.google.com/file/d/demo-colheita/view", attachments: [img("e3-c", "capa.png")], cover: { idAttachment: "e3-c" } }],
  ["DEZEMBRO | SEMANA 2", { id: "e4", name: "08.12- Ter 16H", desc: "Antes de conhecer a fábrica, conheça a origem. A Ecocitrus é uma cooperativa de produtores.", attachments: [img("e4-1", "PAG 01.png")], cover: { idAttachment: "e4-1" } }],
  ["DEZEMBRO | SEMANA 2", { id: "e5", name: "10.12- Qui 10H", desc: "Suco orgânico x suco convencional: qual a diferença?\n\nVídeo: https://drive.google.com/file/d/demo-organico/view?usp=sharing", attachments: [img("e5-c", "capa.png")], cover: { idAttachment: "e5-c" } }],
  ["DEZEMBRO | SEMANA 3", { id: "e6", name: "15.12- Ter 10H | Carrossel 3", desc: "Vai cotar sucos, óleos essenciais ou polpa? Estas informações ajudam a agilizar o fornecimento.", attachments: pages("e6", 6), cover: { idAttachment: "e6-1" } }],
  ["DEZEMBRO | SEMANA 3", { id: "e7", name: "17.12- Qua 16H", desc: "O que acontece entre o fruto e o ingrediente que sua empresa compra?", attachments: pages("e7", 5), cover: { idAttachment: "e7-1" } }],
  ["DEZEMBRO | SEMANA 4", { id: "e8", name: "21.12- Seg 10H | O caminho da fruta até o suco", desc: "Do pomar à indústria 🍊\n\nhttps://drive.google.com/file/d/demo-caminho/view", attachments: [img("e8-c", "capa.png")] }],
  ["DEZEMBRO | SEMANA 4", { id: "e9", name: "24.12- Qui 17H | Estático", desc: "", labels: [{ name: "", color: "yellow" }] }],
  ["DEZEMBRO | SEMANA 4", { id: "e10", name: "25.12- Sex 08H | Post de Natal", desc: "", labels: [{ name: "", color: "yellow" }] }],
  ["DEZEMBRO | SEMANA 5", { id: "e11", name: "28.12- Seg 16H | O balanço da Safra que passou", desc: "Um ano de muito trabalho no campo.\n\nhttps://drive.google.com/file/d/demo-balanco/view", attachments: [img("e11-c", "capa.png")] }],
  ["DEZEMBRO | SEMANA 5", { id: "e12", name: "30.12- Qua 10H | O que esperar da Próxima safra?", desc: "O que vem por aí em 2027?", attachments: [img("e12-1", "PAG 01.png")] }],
];

export const demoPosts: Post[] = cards.map(([list, card]) =>
  cardToPost(
    { idList: list, idBoard: "ecocitrus", url: "https://trello.com", labels: [], dueComplete: false, ...card } as TrelloCard,
    list,
    new Date("2026-12-03T12:00:00Z"),
  ),
);
