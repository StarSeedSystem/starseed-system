// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { ORILLAS_MENU } from "../../seleccion";
import { ESTILOS_MENU, estiloMenuDeSerie } from "../catalogo";
import { contraste, normalizarEstiloMenu } from "../modelo";
import { CSS_MENUS, variablesMenu } from "../pintar";
import { borrarMenuPropio, empaquetar, guardarMenuPropio, instalar, leerMenusPropios, resolverEstiloMenu } from "../propios";

const IDS = ["bruma", "papel", "bosque", "terracota", "neon", "obsidiana", "grafito", "cosmos", "aurora", "oceano", "templo", "terminal"].map((x) => `menu-${x}`);

describe("catálogo de estilos de menú", () => {
  it("conserva los ids que usan los temas de bienvenida", () => {
    expect(ESTILOS_MENU.map((e) => e.id).sort()).toEqual([...IDS].sort());
  });

  it.each(ESTILOS_MENU.map((e) => [e.id, e] as const))("%s se lee en los cuatro menús", (_id, e) => {
    for (const fondo of [e.fondo.desde, e.fondo.hasta]) expect(contraste(e.tinta, fondo)).toBeGreaterThanOrEqual(7);
    for (const o of ORILLAS_MENU) {
      const v = variablesMenu(e, o);
      expect(contraste(v["--menu-acento-texto"], v["--menu-solido"])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(v["--menu-sobre-acento"], v["--menu-acento"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("pasar por el saneado no cambia ningún estilo de serie", () => {
    for (const e of ESTILOS_MENU) expect(normalizarEstiloMenu(e)).toEqual(e);
  });
});

describe("normalizarEstiloMenu", () => {
  const base = ESTILOS_MENU[0];
  it("rechaza lo que no es un estilo", () => {
    for (const v of [null, 3, "x", [], {}]) expect(normalizarEstiloMenu(v)).toBeNull();
  });
  it("no deja pasar CSS por los colores ni valores fuera de rango", () => {
    const e = normalizarEstiloMenu({ ...base, id: "mio-x", opacidad: 9, desenfoque: -4, borde: "url(x)", acentos: { ...base.acentos, zenith: "red;}body{display:none" } });
    expect(JSON.stringify(e)).not.toContain("display:none");
    expect(e?.opacidad).toBeLessThanOrEqual(1);
    expect(e?.desenfoque).toBeGreaterThanOrEqual(0);
    expect(e?.borde).not.toBe("url(x)");
  });
  it("si la tinta no contrasta con el fondo, la cambia por una que se lee", () => {
    const e = normalizarEstiloMenu({ ...base, id: "mio-y", fondo: { desde: "#101010", hasta: "#181818", angulo: 90 }, tinta: "#222222" });
    expect(contraste(e!.tinta, "#181818")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("hoja de los menús", () => {
  it("solo toca menús con estilo o muestras de la galería", () => {
    const sin = CSS_MENUS.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectores = [...sin.matchAll(/(?:^|[}\n])\s*([^@{}\n][^{}]*)\{/g)].map((m) => m[1].trim()).filter((s) => !/^(from|to|\d+%)/.test(s));
    expect(selectores.length).toBeGreaterThan(50);
    expect(selectores.filter((s) => !s.includes("data-menu-"))).toEqual([]);
  });
});

describe("estilos propios", () => {
  beforeEach(() => window.localStorage.clear());
  it("guarda, actualiza y borra; un estilo de serie se guarda como copia", () => {
    const copia = guardarMenuPropio({ ...ESTILOS_MENU[0], nombre: "El mío" })!;
    expect(copia.id).not.toBe(ESTILOS_MENU[0].id);
    guardarMenuPropio({ ...copia, nombre: "Otro" });
    expect(leerMenusPropios().map((e) => e.nombre)).toEqual(["Otro"]);
    expect(resolverEstiloMenu(copia.id, leerMenusPropios())?.nombre).toBe("Otro");
    borrarMenuPropio(copia.id);
    expect(leerMenusPropios()).toEqual([]);
    expect(resolverEstiloMenu(copia.id, [])).toBeNull();
  });
  it("un tema se lleva los propios y otra cuenta los instala con su id", () => {
    const mio = guardarMenuPropio({ ...ESTILOS_MENU[2], id: "mio-abc" })!;
    const piezas = empaquetar([mio.id, "menu-papel"]);
    expect(piezas).toHaveLength(1);
    window.localStorage.clear();
    expect(instalar([...piezas, { basura: true }, estiloMenuDeSerie("menu-papel")])).toBe(1);
    expect(leerMenusPropios()[0]).toEqual(mio);
  });
});
