// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { DE_SIEMPRE, leerDetalleEstilo, seleccionCon } from "../aplicar";
import { adoptarEstilo, borrarEstiloPropio, empaquetarEstilosPropios, guardarEstiloPropio, instalarEstilos, leerEstilosPropios } from "../almacen";
import { CATALOGO_ESTILOS, CLAVE_COMPOSICION, COMPOSICIONES, conCabeceraPrestada, disenoInterior, DISENOS_POR_TIPO, disenosDe } from "../catalogo";
import { horaEnPalabras } from "../hora-palabras";
import { leerRespuestaEstilos, variarEstilo } from "../ia";
import { CONTRASTE_MINIMO, contraste, normalizarEstilo, TINTA, type EstiloWidget } from "../modelo";
import { empaquetarEstilo, leerPaqueteEstilo } from "../paquete";
import { acentoGirado, pintarEstilo } from "../pintar";

const base = CATALOGO_ESTILOS[0];
const legible = (e: EstiloWidget) => e.opacidad < 0.5 || e.fondo.every((c) => contraste(c, TINTA[e.tono]) >= CONTRASTE_MINIMO);

describe("catálogo de estilos", () => {
  it("trae variedad: todas las familias, los dos tonos e ids únicos", () => {
    expect(CATALOGO_ESTILOS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(CATALOGO_ESTILOS.map((e) => e.id)).size).toBe(CATALOGO_ESTILOS.length);
    expect(new Set(CATALOGO_ESTILOS.map((e) => e.nombre)).size).toBe(CATALOGO_ESTILOS.length);
    expect(new Set(CATALOGO_ESTILOS.map((e) => e.familia)).size).toBe(5);
    expect(new Set(CATALOGO_ESTILOS.map((e) => e.tono)).size).toBe(2);
  });

  it.each(CATALOGO_ESTILOS.map((e) => [e.id, e] as const))("%s se lee, se normaliza igual y propone diseños que existen", (id, e) => {
    expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(e.caracter.length).toBeGreaterThan(5);
    expect(legible(e)).toBe(true);
    expect(normalizarEstilo(e)).toEqual(e);
    for (const [tipo, diseno] of Object.entries(e.disenos)) expect((tipo === CLAVE_COMPOSICION ? COMPOSICIONES : DISENOS_POR_TIPO[tipo])?.map((d) => d.id)).toContain(diseno);
    expect(e.disenos[CLAVE_COMPOSICION]).toBeTruthy();
    expect(() => pintarEstilo(e, { acento: "#22d3ee", acento2: "#a78bfa", vivo: true })).not.toThrow();
  });
});

describe("composiciones para todos los widgets", () => {
  const con = (disenos: EstiloWidget["disenos"]): EstiloWidget => ({ ...base, disenos });

  it("los 28 estilos usan las ocho y ninguna se queda sin estrenar", () => {
    expect(new Set(CATALOGO_ESTILOS.map((e) => e.disenos[CLAVE_COMPOSICION])).size).toBe(COMPOSICIONES.length);
  });

  it("manda lo elegido en el widget, luego lo propio del tipo y al final la composición general", () => {
    const e = con({ RECENT_ACTIVITY: "cronica", TODOS: "lomo" });
    expect(disenoInterior("RECENT_ACTIVITY", { disenoInterior: "banda" }, e)).toBe("banda");
    expect(disenoInterior("RECENT_ACTIVITY", null, e)).toBe("cronica");
    expect(disenoInterior("MESSAGES", null, e)).toBe("lomo");
    expect(disenoInterior("MESSAGES", { disenoInterior: "siempre" }, e)).toBeNull();
    expect(disenoInterior("MESSAGES", null, null)).toBeNull();
  });

  it("no ofrece una cabecera donde no la hay, ni la impone en la calculadora", () => {
    expect(disenosDe("CLOCK_DATE").some((d) => COMPOSICIONES.includes(d))).toBe(false);
    expect(disenoInterior("CLOCK_DATE", null, con({ TODOS: "lomo" }))).toBeNull();
    expect(conCabeceraPrestada("CALCULATOR")).toBe(true);
    expect(disenoInterior("CALCULATOR", null, con({ TODOS: "lomo" }))).toBeNull();
    expect(disenoInterior("CALCULATOR", { disenoInterior: "lomo" }, null)).toBe("lomo");
  });
});

describe("entrada de fuera", () => {
  it("no deja pasar código, direcciones ni valores fuera de rango", () => {
    const e = normalizarEstilo({
      ...base, id: "x", nombre: "<img src=x onerror=alert(1)>", fondo: ["url(https://malo.example/x)", "#102030", "expression(1)"],
      opacidad: 99, desenfoque: -5, grosor: 1000, borde: "inventado", textura: "javascript:1", acento: "red;}body{display:none", disenos: { CLOCK_DATE: "../../x" },
    });
    const texto = JSON.stringify(e);
    expect(texto).not.toMatch(/url\(|expression|javascript|display:none|\.\.\//);
    expect(e!.opacidad).toBeLessThanOrEqual(1);
    expect(e!.desenfoque).toBeGreaterThanOrEqual(0);
    expect(e!.grosor).toBeLessThanOrEqual(4);
  });

  it("corrige un fondo ilegible en vez de dejar letras que no se leen", () => {
    const e = normalizarEstilo({ ...base, id: "x", nombre: "Claro sobre claro", tono: "oscuro", opacidad: 1, fondo: ["#ffffff"] })!;
    expect(contraste(e.fondo[0], TINTA.oscuro)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
  });

  it("el archivo va y vuelve igual, y uno ajeno se rechaza con motivo", () => {
    const l = leerPaqueteEstilo(empaquetarEstilo(base));
    expect(l.ok && { ...l.estilo, id: base.id, familia: base.familia }).toEqual(base);
    for (const malo of ["", "{", "[]", "{\"formato\":\"otra-cosa\"}", null, 7]) {
      const r = leerPaqueteEstilo(malo);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo.length).toBeGreaterThan(5);
    }
  });

  it("de la respuesta de la IA solo salen estilos válidos", () => {
    const uno = { nombre: "Bruma", caracter: "Sereno", tono: "oscuro", fondo: ["#101828"], opacidad: 0.8 };
    const r = leerRespuestaEstilos(`Claro, aquí van:\n\`\`\`json\n${JSON.stringify({ estilos: [uno, 3, { nombre: "" }, { ...uno, nombre: "Niebla" }] })}\n\`\`\``, 3);
    expect(r.map((e) => e.nombre)).toEqual(expect.arrayContaining(["Bruma", "Niebla"]));
    expect(leerRespuestaEstilos("No puedo ayudarte")).toEqual([]);
  });

  it("variar sin IA da tres estilos distintos y legibles", () => {
    const v = variarEstilo(base, 1);
    expect(v).toHaveLength(3);
    expect(v.every(legible)).toBe(true);
    expect(new Set(v.map((e) => JSON.stringify({ ...e, id: "", nombre: "" }))).size).toBe(3);
  });
});

describe("dónde se aplica", () => {
  it("a todos: borra lo elegido por tipo; a un tipo: respeta el resto", () => {
    const s = { widgets: { porDefecto: "a", porTipo: { CLOCK_DATE: "b" } } };
    expect(seleccionCon(s, "todos", "", "c")).toEqual({ porDefecto: "c" });
    expect(seleccionCon(s, "todos", "", null)).toEqual({});
    expect(seleccionCon(s, "tipo", "MY_EVENTS", "c")).toEqual({ porDefecto: "a", porTipo: { CLOCK_DATE: "b", MY_EVENTS: "c" } });
  });

  it("quitar el de un tipo con un estilo general puesto lo deja en el de siempre", () => {
    expect(seleccionCon({ widgets: { porDefecto: "a" } }, "tipo", "CLOCK_DATE", null)).toEqual({ porDefecto: "a", porTipo: { CLOCK_DATE: DE_SIEMPRE } });
    expect(seleccionCon({ widgets: { porTipo: { CLOCK_DATE: "b" } } }, "tipo", "CLOCK_DATE", null)).toEqual({});
  });

  it("el diseño interior: el del widget manda, «siempre» lo apaga y uno que no existe no rompe", () => {
    const e = { ...base, disenos: { CLOCK_DATE: "palabras" } };
    expect(disenoInterior("CLOCK_DATE", {}, e)).toBe("palabras");
    expect(disenoInterior("CLOCK_DATE", { disenoInterior: "agujas" }, e)).toBe("agujas");
    expect(disenoInterior("CLOCK_DATE", { disenoInterior: "siempre" }, e)).toBeNull();
    expect(disenoInterior("CLOCK_DATE", {}, null)).toBeNull();
  });

  it("un aviso mal formado no se atiende", () => {
    expect(leerDetalleEstilo({ alcance: "tipo", tipo: "CLOCK_DATE", id: "papel" })).toEqual({ alcance: "tipo", tipo: "CLOCK_DATE", id: "papel" });
    for (const m of [null, {}, { alcance: "este", id: "x" }, { alcance: "tipo", tipo: "", id: "x" }, { alcance: "todos", id: 4 }]) expect(leerDetalleEstilo(m)).toBeNull();
  });
});

describe("estilos propios", () => {
  beforeEach(() => { for (const e of [...leerEstilosPropios()]) borrarEstiloPropio(e.id); });

  it("adoptar no duplica lo que ya tienes y da id propio a lo nuevo", () => {
    expect(adoptarEstilo(base)).toEqual({ ok: true, estilo: base });
    const nuevo = { ...base, id: "mio:ia-0", nombre: "Mío", familia: "propios" as const, luz: 0.11 };
    const a = adoptarEstilo(nuevo);
    const b = adoptarEstilo(nuevo);
    expect(a.ok && b.ok && a.estilo.id === b.estilo.id && a.estilo.id !== "mio:ia-0").toBe(true);
    expect(leerEstilosPropios()).toHaveLength(1);
  });

  it("viajan dentro de un tema completo y conservan su id", () => {
    const g = guardarEstiloPropio({ ...base, id: "nuevo", nombre: "Viajero", familia: "propios" });
    if (!g.ok) throw new Error(g.motivo);
    const piezas = JSON.parse(JSON.stringify(empaquetarEstilosPropios([g.estilo.id, "papel"])));
    borrarEstiloPropio(g.estilo.id);
    expect(instalarEstilos([...piezas, { id: "mio:roto" }, "basura"])).toBe(1);
    expect(leerEstilosPropios()[0]).toEqual(g.estilo);
  });
});

describe("la hora en palabras", () => {
  it.each([
    [13, 0, "Es la una en punto del mediodía"], [15, 15, "Son las tres y cuarto de la tarde"], [12, 45, "Es la una menos cuarto del mediodía"],
    [11, 58, "Son las doce en punto del mediodía"], [23, 35, "Son las doce menos veinticinco de la madrugada"], [20, 30, "Son las ocho y media de la noche"], [9, 2, "Son las nueve en punto de la mañana"],
  ])("%i:%i", (h, m, frase) => {
    const p = horaEnPalabras(h, m);
    expect(`${p.inicio} ${p.hora} ${p.tramo} ${p.momento}`).toBe(frase);
  });
});

describe("acento dentro de un estilo claro", () => {
  // Lo que hace el navegador con `invert(1) hue-rotate(180deg)`.
  const filtrar = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => 1 - parseInt(hex.slice(i, i + 2), 16) / 255);
    return [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b];
  };
  it("tras el filtro se ve el color elegido", () => {
    for (const hex of ["#8a6a4a", "#5566aa", "#3f8f6a"]) {
      filtrar(acentoGirado(hex)).forEach((v, i) => expect(v).toBeCloseTo(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255, 1));
    }
  });
});
