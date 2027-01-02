// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { deshacer, validarAccion, type AccionBot } from "../acciones";
import { anadirWidget, editarTablero, moverWidget, quitarWidget } from "../adaptadores/acciones-tablero";

const caja = (x: number, y: number, w = 4, h = 3) => ({ x, y, w, h });
const poner = () => {
  localStorage.setItem("starseed_dashboards", JSON.stringify([{ id: "t1", name: "Inicio", is_default: true }, { id: "t2", name: "Otro" }]));
  localStorage.setItem("starseed_widgets", JSON.stringify({ t1: [
    { id: "a", dashboard_id: "t1", widget_type: "WEATHER", layout: { i: "a", ...caja(0, 0) }, settings: { ciudad: "X" } },
    { id: "b", dashboard_id: "t1", widget_type: "WEATHER", layout: { i: "b", ...caja(0, 9) }, settings: {} },
  ] }));
};
const widgets = () => (JSON.parse(localStorage.getItem("starseed_widgets") ?? "{}").t1 ?? []) as { id: string; layout: Record<string, number> }[];
const accion = (tipo: string, args: object): AccionBot => {
  const v = validarAccion({ tipo, args });
  if (!v.accion) throw new Error(v.problemas.join(" "));
  return v.accion;
};
/** Aplica el deshacer de verdad: el que calcula el núcleo, pasado otra vez por el validador. */
const inversa = (a: AccionBot, previo: Parameters<typeof deshacer>[1]): AccionBot => {
  const d = deshacer(a, previo);
  if (!("accion" in d)) throw new Error(JSON.stringify(d));
  return accion(d.accion.tipo, d.accion.args);
};

describe("acciones de un bot sobre tableros", () => {
  beforeEach(poner);

  it("añade un widget por su nombre corriente, debajo de lo que hay, y deshacer lo quita", () => {
    const a = accion("widget.añadir", { tablero: "principal", tipo: "clima" });
    const r = anadirWidget(a.args);
    expect(r.ok, r.motivo).toBe(true);
    expect(widgets()).toHaveLength(3);
    expect(widgets()[2].layout.y).toBe(12);
    expect(quitarWidget(inversa(a, r.previo).args).ok).toBe(true);
    expect(widgets().map((w) => w.id)).toEqual(["a", "b"]);
  });

  it("mueve sin salirse de la rejilla y deshacer lo devuelve exacto", () => {
    const antes = widgets();
    const a = accion("widget.mover", { id: "a", x: 50, y: 2 });
    const r = moverWidget(a.args);
    expect(r.ok, r.motivo).toBe(true);
    expect(widgets()[0].layout).toMatchObject({ x: 8, y: 2 });
    moverWidget(inversa(a, r.previo).args);
    expect(widgets()).toEqual(antes);
  });

  it("quita un widget y deshacer repone el mismo, con sus ajustes", () => {
    const antes = widgets();
    const a = accion("widget.quitar", { id: "a" });
    const r = quitarWidget(a.args);
    expect(widgets().map((w) => w.id)).toEqual(["b"]);
    expect(anadirWidget(inversa(a, r.previo).args).ok).toBe(true);
    expect([...widgets()].sort((x, y) => x.id.localeCompare(y.id))).toEqual(antes);
  });

  it("ordena y renombra un tablero, y deshacer repone nombre y posiciones", () => {
    const antes = widgets();
    const a = accion("dashboard.editar", { tablero: "t1", cambios: { nombre: "Casa", ordenar: "filas" } });
    const r = editarTablero(a.args);
    expect(r.ok, r.motivo).toBe(true);
    expect(JSON.parse(localStorage.getItem("starseed_dashboards") ?? "[]")[0].name).toBe("Casa");
    expect(widgets()[1].layout).toMatchObject({ x: 4, y: 0 });
    editarTablero(inversa(a, r.previo).args);
    expect(JSON.parse(localStorage.getItem("starseed_dashboards") ?? "[]")[0].name).toBe("Inicio");
    expect(widgets()).toEqual(antes);
  });

  it("un id o un tipo inventado se dice y no cambia nada", () => {
    const antes = widgets();
    expect(moverWidget({ id: "zz", x: 1, y: 1 }).ok).toBe(false);
    expect(quitarWidget({ id: "zz" }).ok).toBe(false);
    expect(anadirWidget({ tablero: "principal", tipo: "no-existe-nada" }).ok).toBe(false);
    expect(editarTablero({ tablero: "t1", cambios: {} }).ok).toBe(false);
    expect(widgets()).toEqual(antes);
  });
});
