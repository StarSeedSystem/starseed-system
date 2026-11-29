import { describe, it, expect } from "vitest";
import { podarGrafo, type Observador } from "../alcance";
import { CLAVES_PRIVADAS_PROHIBIDAS, validarNodo, type Grafo4D, type Nodo } from "../modelo";
import { construirEntidades, crearFuenteEntidades, type EntidadEntrada } from "../fuentes/entidades";
import { construirSocial, mapearPublicacionANodo, type PublicacionEntrada } from "../fuentes/social";
import { construirGobierno, type DatosGobierno } from "../fuentes/gobierno";
import { construirEventos, crearFuenteEventos, type EventoEntrada } from "../fuentes/eventos";

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const yo: Observador = { id: "yo", grupos: ["g1"], comunidades: ["c1"] };

function grafoDe(...partes: { nodos: Map<string, Nodo>; aristas: Grafo4D["aristas"] }[]): Grafo4D {
  const grafo: Grafo4D = { nodos: new Map(), aristas: [], ramas: new Map() };
  for (const p of partes) {
    for (const [id, n] of p.nodos) grafo.nodos.set(id, n);
    grafo.aristas.push(...p.aristas);
  }
  return grafo;
}

const entidades: EntidadEntrada[] = [
  { id: "g1", tipo: "grupo", nombre: "Círculo de Paz", href: "/grupo/circulo", miembros: 40 },
  { id: "c1", tipo: "comunidad", nombre: "Oikos Norte", href: "/pagina/oikos", miembros: 900 },
  { id: "g2", tipo: "grupo", nombre: "Colectivo ajeno", href: "/grupo/ajeno", alcance: "grupo" },
];

describe("fuente de entidades", () => {
  it("crea un nodo por entidad con referencia y no contenido", () => {
    const { nodos } = construirEntidades(entidades, yo, AHORA);
    const n = nodos.get("ent:g1");
    expect(n?.tipo).toBe("entidad");
    expect(n?.ref).toBe("/grupo/circulo");
    for (const nodo of nodos.values()) expect(validarNodo(nodo).valido).toBe(true);
  });

  it("une al observador solo con las entidades de las que es miembro", () => {
    const { aristas, nodos } = construirEntidades(entidades, yo, AHORA);
    expect(aristas.map((a) => a.a).sort()).toEqual(["ent:c1", "ent:g1"]);
    expect(nodos.get("usuario:yo")?.alcance).toBe("privado");
  });

  it("oculta una entidad de grupo ajeno al podar", () => {
    const podado = podarGrafo(grafoDe(construirEntidades(entidades, yo, AHORA)), yo);
    expect(podado.nodos.has("ent:g1")).toBe(true);
    expect(podado.nodos.has("ent:g2")).toBe(false);
  });

  it("la fuente lee con un cargador simulado", async () => {
    const fuente = crearFuenteEntidades(async () => entidades);
    const { nodos } = await fuente.leer(yo);
    expect(fuente.id).toBe("entidades");
    expect(nodos.size).toBe(4);
  });
});

const posts: PublicacionEntrada[] = [
  { id: "p1", authorName: "Ana", authorHandle: "@ana", title: "Hola red", kind: "post", createdAt: "2026-11-27T10:00:00Z", likes: 9, commentsCount: 2, media: { kind: "image" }, tags: ["paz"] },
  { id: "p2", authorName: "Beto", kind: "post", createdAt: "2026-11-27T11:00:00Z", likes: 0, commentsCount: 0, media: null, entidad: { tipo: "grupo", id: "g2" } },
  { id: "p3", authorName: "Cleo", kind: "post", createdAt: "2026-11-27T12:00:00Z", likes: 1, commentsCount: 0, media: null, entidad: { tipo: "grupo", id: "g1" } },
];

describe("fuente de publicaciones", () => {
  it("usa el título o el autor, nunca el cuerpo, y mapea el formato", () => {
    const n = mapearPublicacionANodo(posts[0]);
    expect(n.titulo).toBe("Hola red");
    expect(n.formato).toBe("imagen");
    expect(n.etiquetas).toContain("paz");
    expect(mapearPublicacionANodo(posts[1]).titulo).toBe("Publicación de Beto");
    for (const clave of CLAVES_PRIVADAS_PROHIBIDAS) expect(Object.keys(n)).not.toContain(clave);
  });

  it("lo de un grupo ajeno no aparece, lo del grupo propio sí", () => {
    const entidadesGrafo = construirEntidades(entidades, yo, AHORA);
    const podado = podarGrafo(grafoDe(entidadesGrafo, construirSocial(posts)), yo);
    expect([...podado.nodos.keys()].filter((k) => k.startsWith("post:")).sort()).toEqual(["post:p1", "post:p3"]);
    expect(podado.aristas.some((a) => a.a === "post:p2")).toBe(false);
    expect(podado.aristas.some((a) => a.de === "ent:g1" && a.a === "post:p3")).toBe(true);
  });
});

const gobierno: DatosGobierno = {
  propuestas: [
    { id: "a", scope: "global", scope_ref: null, author: "otro", title: "Presupuesto común", status: "open", created_at: "2026-11-20T00:00:00Z" },
    { id: "b", scope: "group", scope_ref: "g2", author: "otro", title: "Interna del colectivo", status: "open", created_at: "2026-11-21T00:00:00Z" },
    { id: "c", scope: "group", scope_ref: "g1", author: "otro", title: "Reglas del círculo", status: "passed", created_at: "2026-11-22T00:00:00Z" },
    { id: "d", scope: "account", scope_ref: null, author: "otro", title: "Privada ajena", status: "open", created_at: "2026-11-23T00:00:00Z" },
  ],
  votos: [
    { proposal_id: "a", voter: "yo", weight: 2 },
    { proposal_id: "a", voter: "otro", weight: 1 },
    { proposal_id: "c", voter: "otro", weight: 1 },
  ],
  delegaciones: [
    { delegator_user: "yo", delegate_user: "sabia", topic: "group:g1", expires_at: "2027-01-01T00:00:00Z" },
    { delegator_user: "yo", delegate_user: "vieja", topic: "global", expires_at: "2026-01-01T00:00:00Z" },
    { delegator_user: "yo", delegate_user: "rota", topic: "page:c1", expires_at: "2027-01-01T00:00:00Z", revoked_at: "2026-11-01T00:00:00Z" },
    { delegator_user: "otro", delegate_user: "x", topic: "global", expires_at: "2027-01-01T00:00:00Z" },
  ],
};

describe("fuente de gobierno (PoliGenesis)", () => {
  const podado = () =>
    podarGrafo(grafoDe(construirEntidades(entidades, yo, AHORA), construirGobierno(gobierno, yo, AHORA)), yo);

  it("respeta el ámbito de cada propuesta", () => {
    const ids = [...podado().nodos.keys()].filter((k) => k.startsWith("prop:")).sort();
    expect(ids).toEqual(["prop:a", "prop:c"]);
  });

  it("dibuja solo el voto propio y cuenta los votos sin identificar votantes", () => {
    const g = podado();
    const votos = g.aristas.filter((a) => a.tipo === "vota");
    expect(votos).toHaveLength(1);
    expect(votos[0].de).toBe("usuario:yo");
    expect(g.nodos.get("prop:a")?.etiquetas).toContain("votos:2");
  });

  it("solo incluye delegaciones propias vigentes y las deja privadas", () => {
    const g = podado();
    const delegados = [...g.nodos.values()].filter((n) => n.tipo === "delegado");
    expect(delegados).toHaveLength(1);
    expect(delegados[0].alcance).toBe("privado");
    expect(delegados[0].titulo).not.toContain("sabia");
    const visto = podarGrafo(grafoDe(construirGobierno(gobierno, yo, AHORA)), { id: "tercero" });
    expect([...visto.nodos.values()].some((n) => n.tipo === "delegado")).toBe(false);
  });
});

const eventos: EventoEntrada[] = [
  { id: "e1", title: "Asamblea abierta", date: "2026-12-01", time: "18:00", layer: "politico", visibility: "publico", entidadId: "g1" },
  { id: "e2", title: "Mi cita", date: "2026-12-02", visibility: "privado" },
];

describe("fuente de eventos", () => {
  it("separa lo público de lo propio", () => {
    const { nodos } = construirEventos(eventos, yo);
    expect(nodos.get("evento:e1")?.alcance).toBe("publico");
    expect(nodos.get("evento:e2")?.alcance).toBe("privado");
    expect(nodos.get("evento:e2")?.dueno).toBe("yo");
  });

  it("lo privado propio no se ve desde otro observador", () => {
    const g = podarGrafo(grafoDe(construirEventos(eventos, yo)), { id: "otro" });
    expect([...g.nodos.keys()]).toEqual(["evento:e1"]);
  });

  it("enlaza el evento con su entidad y la fuente lee con datos simulados", async () => {
    const { aristas } = construirEventos(eventos, yo);
    expect(aristas).toEqual([expect.objectContaining({ de: "ent:g1", a: "evento:e1", tipo: "contiene" })]);
    const fuente = crearFuenteEventos(async () => eventos);
    const leido = await fuente.leer(yo);
    expect(leido.nodos.size).toBe(2);
  });
});
