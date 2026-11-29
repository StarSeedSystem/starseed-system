import { describe, it, expect } from "vitest";
import { agruparPorAmbito, filtrarAmbitos, sinAcentos, type NodoFuente } from "@/lib/cerebros/ambitos-neuronas";
import type { Neuron } from "@/lib/neurons/neurons";

const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };
const neurona = (id: string, name: string, online: boolean, aparatos: Record<string, unknown> = {}): Neuron => ({
  id, name, kind: "laptop", capabilities: { platform: "macOS", aparatos } as never, permissions: PERMISOS, online,
});
const AP = (ts = 1000) => ({ ts, so: "macOS", equipo: "Mac" });
const NEURONAS = [neurona("n1", "Cámara de Maggasukha", true, { "sync-aaaa-0001": AP(), "sync-bbbb-0002": AP() }), neurona("n2", "Servidor", false)];
const NODOS: NodoFuente[] = [
  { id: "b1", name: "Mi cuenta", scope: "account", owner: "yo", servers: [{}, {}] },
  { id: "b2", name: "Perfil artista", scope: "profile", owner: "yo", servers: [] },
  { id: "b3", name: "Grupo de huerto", scope: "group", owner: "yo", servers: [{}] },
  { id: "b4", name: "Comunidad Éter", scope: "community", owner: "otro", servers: null },
  { id: "b5", name: "Cerebro privado ajeno", scope: "account", owner: "otro" },
];

describe("agruparPorAmbito (CER1128C)", () => {
  it("reparte neuronas y nodos en las cuatro secciones", () => {
    const a = agruparPorAmbito(NEURONAS, NODOS, "yo");
    expect(a.mias.items.map((e) => e.id)).toEqual(["n1", "n2"]);
    expect(a.nodosPrivados.items.map((e) => e.id)).toEqual(["b1", "b2"]);
    expect(a.publicasAdministro.items.map((e) => e.id)).toEqual(["b3"]);
    expect(a.publicasParticipo.items.map((e) => e.id)).toEqual(["b4"]);
  });

  it("asigna los roles: dueño, administro y participo", () => {
    const a = agruparPorAmbito(NEURONAS, NODOS, "yo");
    expect(a.mias.items[0].rol).toBe("dueño");
    expect(a.nodosPrivados.items[0].rol).toBe("dueño");
    expect(a.publicasAdministro.items[0].rol).toBe("administro");
    expect(a.publicasParticipo.items[0].rol).toBe("participo");
  });

  it("cuenta aparatos reales y la presencia solo existe en las neuronas", () => {
    const a = agruparPorAmbito(NEURONAS, NODOS, "yo");
    expect(a.mias.items[0]).toMatchObject({ tipo: "neurona", enLinea: true, aparatos: 2 });
    expect(a.mias.items[1]).toMatchObject({ enLinea: false, aparatos: 0 });
    expect(a.nodosPrivados.items[0]).toMatchObject({ tipo: "nodo", enLinea: null, aparatos: 2 });
    expect(a.publicasParticipo.items[0].aparatos).toBe(0);
  });

  it("un cerebro privado de otra cuenta no se cuela en ninguna sección", () => {
    const a = agruparPorAmbito([], NODOS, "yo");
    const todos = [...a.nodosPrivados.items, ...a.publicasAdministro.items, ...a.publicasParticipo.items].map((e) => e.id);
    expect(todos).not.toContain("b5");
  });

  it("sin fuente de nodos: secciones vacías con motivo y sin inventar nada", () => {
    const a = agruparPorAmbito(NEURONAS, null, null);
    for (const k of ["nodosPrivados", "publicasAdministro", "publicasParticipo"] as const) {
      expect(a[k].items).toEqual([]);
      expect(a[k].motivo).toBe("sin fuente todavía");
    }
    expect(a.mias.motivo).toBeUndefined();
    expect(a.mias.items).toHaveLength(2);
  });

  it("con fuente pero sin nada: vacío SIN motivo (no hay nada, no falta la fuente)", () => {
    const a = agruparPorAmbito([], [], "yo");
    expect(a.nodosPrivados).toEqual({ items: [] });
  });

  it("sin sesión (yo = null) lo público ajeno cuenta como «participo»", () => {
    const a = agruparPorAmbito([], [{ id: "x", name: "Página", scope: "page", owner: "alguien" }], null);
    expect(a.publicasParticipo.items[0].rol).toBe("participo");
  });

  it("la búsqueda ignora acentos y mayúsculas y filtra las cuatro secciones", () => {
    expect(sinAcentos("  Cámara ÉTER ")).toBe("camara eter");
    const a = filtrarAmbitos(agruparPorAmbito(NEURONAS, NODOS, "yo"), "camara");
    expect(a.mias.items.map((e) => e.id)).toEqual(["n1"]);
    expect(a.nodosPrivados.items).toEqual([]);
    const b = filtrarAmbitos(agruparPorAmbito(NEURONAS, NODOS, "yo"), "eter");
    expect(b.publicasParticipo.items.map((e) => e.id)).toEqual(["b4"]);
    const c = filtrarAmbitos(agruparPorAmbito(NEURONAS, NODOS, "yo"), "administro");
    expect(c.publicasAdministro.items).toHaveLength(1);
  });

  it("búsqueda vacía devuelve todo tal cual", () => {
    const a = agruparPorAmbito(NEURONAS, NODOS, "yo");
    expect(filtrarAmbitos(a, "  ")).toBe(a);
  });
});
