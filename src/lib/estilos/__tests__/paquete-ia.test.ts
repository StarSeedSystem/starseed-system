import { describe, expect, it } from "vitest";
import { ESTILOS_MENU } from "../menus/catalogo";
import { encargoEstilo, leerPropuestas, MAX_PETICION } from "../ia-prompt";
import { archivoDePieza, firmarPieza, leerPieza, piezaATexto, type PiezaEstilo } from "../paquete";
import { cambioDeMenu, estiloDeMenu, ESTILO_DE_SIEMPRE } from "../seleccion";

const menu: PiezaEstilo = { area: "menus", estilo: ESTILOS_MENU[3] };

describe("compartir un estilo", () => {
  it("lo que se exporta se vuelve a abrir igual, con su firma", () => {
    const p = firmarPieza(menu, { nombre: "Barro <b>mío</b>", autor: "Ana", licencia: "CC BY 4.0" });
    const r = leerPieza(piezaATexto(p));
    expect("pieza" in r && r.pieza).toEqual(p);
    expect(JSON.stringify(p)).not.toContain("<");
    const m: PiezaEstilo = { area: "material", nombre: "Mar", material: "agua:tinta:cielo" };
    expect(leerPieza(piezaATexto(m))).toEqual({ pieza: m });
  });
  it("dice por qué no abre lo que no vale", () => {
    for (const x of ["{", "{}", JSON.stringify({ formato: "starseed.estilo", version: 2 }), JSON.stringify({ formato: "starseed.estilo", version: 1, area: "material", nombre: "x", material: "}:{" }), "x".repeat(30_000)]) {
      expect(leerPieza(x)).toHaveProperty("motivo");
    }
  });
  it("el archivo lleva un nombre limpio", () => {
    expect(archivoDePieza({ area: "material", nombre: "Niebla / Ñandú", material: "agua:serie:serie" })).toBe("starseed-material-niebla-nandu.json");
  });
});

describe("propuestas de Astraura", () => {
  let n = 0;
  const id = () => `mio-${n++}`;
  it("el encargo recorta la petición y pide solo JSON", () => {
    const [s, u] = encargoEstilo("menus", "a".repeat(2000));
    expect(s.content).toContain("SOLO con JSON");
    expect(u.content.length).toBeLessThan(MAX_PETICION + 120);
  });
  it("lee menús y materiales aunque vengan envueltos, y descarta lo inválido", () => {
    const e = ESTILOS_MENU[4];
    const r = leerPropuestas("menus", "Aquí tienes:\n```json\n" + JSON.stringify({ propuestas: [{ ...e, id: "menu-neon" }, { nombre: "mal" }] }) + "\n```", id);
    expect(r).toHaveLength(1);
    expect(r[0].area === "menus" && r[0].estilo).toMatchObject({ nombre: e.nombre, autor: "Astraura" });
    expect(r[0].area === "menus" && r[0].estilo.id.startsWith("mio-")).toBe(true);
    const m = leerPropuestas("material", JSON.stringify({ propuestas: [{ nombre: "Mar", opacidad: 0.6, desenfoque: 20, oscuro: { h: 210, s: 40, l: 9 }, claro: { h: 200, s: 30, l: 95 } }, { nombre: "Falta" }] }), id);
    expect(m).toEqual([{ area: "material", nombre: "Mar", material: "t60-20:h210-40-9:h200-30-95", autor: "Astraura" }]);
  });
  it("lee iconos y no revienta con una respuesta que no es JSON", () => {
    const d = { forma: "circulo", fondo: { tipo: "color", color: "#112233" }, colorGlifo: "#ffffff", escala: 0.6, brillo: 0, borde: { color: "#ffffff", ancho: 1 } };
    const r = leerPropuestas("iconos", JSON.stringify({ propuestas: [{ nombre: "Noche", descripcion: "x", porDefecto: d, familias: { sistema: d } }] }), id);
    expect(r[0]).toMatchObject({ area: "iconos", plantilla: { nombre: "Noche", autor: "Astraura" } });
    expect(leerPropuestas("iconos", "lo siento", id)).toEqual([]);
  });
});

describe("cambioDeMenu", () => {
  it("a los cuatro: quita lo propio de cada orilla de forma explícita", () => {
    const c = cambioDeMenu("todos", "menu-neon").estilos.menus!;
    expect(c.todos).toBe("menu-neon");
    expect("porOrilla" in c && c.porOrilla === undefined).toBe(true);
  });
  it("uno solo puede volver al de siempre aunque los demás lleven estilo", () => {
    const c = cambioDeMenu("anchor", null).estilos;
    expect(estiloDeMenu({ menus: { todos: "menu-neon", ...c.menus } }, "anchor")).toBe(ESTILO_DE_SIEMPRE);
  });
});
