import { describe, expect, it } from "vitest";
import {
  accionesDisponibles,
  citarParaAstraura,
  colorResaltadoSiguiente,
  debeElegirPersonalidad,
  opcionesLectura,
  viasCompartir,
  consultaDeBusqueda,
  posicionarMenu,
  rutaInvestigar,
  tituloBiblioteca,
  type ContextoAcciones,
} from "../acciones-seleccion";

const base: ContextoAcciones = {
  texto: "Un párrafo de lectura",
  editable: false,
  puedeCompartir: true,
  puedeLeer: true,
};
const ids = (c: ContextoAcciones) => accionesDisponibles(c).map((a) => a.id);

describe("accionesDisponibles", () => {
  it("texto de lectura: copiar, guardar, compartir, conversar, investigar, resaltar, leer y seleccionar todo; sin cortar ni pegar", () => {
    expect(ids(base)).toEqual([
      "copiar",
      "biblioteca",
      "compartir",
      "conversar",
      "investigar",
      "resaltar",
      "leer",
      "seleccionar-todo",
    ]);
  });

  it("campo editable con texto: suma cortar y pegar", () => {
    const v = ids({ ...base, editable: true });
    expect(v).toContain("cortar");
    expect(v).toContain("pegar");
    expect(v.indexOf("copiar")).toBeLessThan(v.indexOf("cortar"));
  });

  it("campo de solo lectura no corta ni pega", () => {
    const v = ids({ ...base, editable: true, soloLectura: true });
    expect(v).not.toContain("cortar");
    expect(v).not.toContain("pegar");
  });

  it("sin navigator.share Compartir sigue saliendo: abre la hoja propia", () => {
    expect(ids({ ...base, puedeCompartir: false })).toContain("compartir");
  });

  it("Pegar sale en un campo editable sin texto seleccionado", () => {
    expect(ids({ ...base, texto: "", editable: true })).toContain("pegar");
  });

  it("sin motor de voz no sale Leer en voz alta", () => {
    expect(ids({ ...base, puedeLeer: false })).not.toContain("leer");
  });

  it("sin texto solo queda Pegar (si es editable) y Seleccionar todo", () => {
    expect(ids({ ...base, texto: "   ", editable: true })).toEqual(["pegar", "seleccionar-todo"]);
    expect(ids({ ...base, texto: "" })).toEqual(["seleccionar-todo"]);
  });

  it("un campo de contraseña no ofrece nada", () => {
    expect(ids({ ...base, editable: true, esClave: true })).toEqual([]);
  });

  it("resaltar sale con texto en campo no editable y no es clave", () => {
    expect(ids(base)).toContain("resaltar");
  });

  it("resaltar NO sale en campo editable", () => {
    expect(ids({ ...base, editable: true })).not.toContain("resaltar");
  });

  it("resaltar NO sale sin texto seleccionado", () => {
    expect(ids({ ...base, texto: "" })).not.toContain("resaltar");
    expect(ids({ ...base, texto: "   " })).not.toContain("resaltar");
  });

  it("resaltar NO sale en campo de contraseña", () => {
    expect(ids({ ...base, editable: true, esClave: true })).not.toContain("resaltar");
  });

  it("resaltar queda antes de leer en el orden", () => {
    const v = ids(base);
    expect(v.indexOf("resaltar")).toBeLessThan(v.indexOf("leer"));
  });

  it("cada acción trae etiqueta en español y grupo", () => {
    for (const a of accionesDisponibles({ ...base, editable: true })) {
      expect(a.etiqueta.length).toBeGreaterThan(3);
      expect(["principal", "mas"]).toContain(a.grupo);
    }
  });
});

describe("textos derivados", () => {
  it("tituloBiblioteca junta espacios y acota con puntos suspensivos", () => {
    expect(tituloBiblioteca("  hola \n  mundo ")).toBe("hola mundo");
    const largo = tituloBiblioteca("palabra ".repeat(40));
    expect(largo.length).toBeLessThanOrEqual(80);
    expect(largo.endsWith("…")).toBe(true);
  });

  it("citarParaAstraura cita cada línea y deja una línea libre al final", () => {
    expect(citarParaAstraura("uno\ndos")).toBe("> uno\n> dos\n\n");
  });

  it("rutaInvestigar codifica la consulta y consultaDeBusqueda la recupera", () => {
    const ruta = rutaInvestigar("¿qué es   la malla? & más");
    expect(ruta.startsWith("/navegador?q=")).toBe(true);
    expect(consultaDeBusqueda(ruta.slice(ruta.indexOf("?")))).toBe("¿qué es la malla? & más");
    expect(consultaDeBusqueda("")).toBe("");
  });
});

describe("posicionarMenu", () => {
  const vista = { ancho: 360, alto: 640 };
  const tam = { ancho: 300, alto: 48 };

  it("va encima de la selección si cabe", () => {
    const p = posicionarMenu({ top: 200, bottom: 220, left: 100, right: 200 }, tam, vista);
    expect(p.abajo).toBe(false);
    expect(p.top + tam.alto).toBeLessThanOrEqual(200);
  });

  it("va debajo si arriba no hay sitio, y no se sale por los lados", () => {
    const p = posicionarMenu({ top: 10, bottom: 30, left: 0, right: 20 }, tam, vista);
    expect(p.abajo).toBe(true);
    expect(p.top).toBeGreaterThanOrEqual(30);
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left + tam.ancho).toBeLessThanOrEqual(vista.ancho - 8);
  });

  it("en táctil prefiere debajo para no tapar la barra nativa", () => {
    const p = posicionarMenu({ top: 300, bottom: 320, left: 100, right: 200 }, tam, vista, true);
    expect(p.abajo).toBe(true);
  });
});

describe("colorResaltadoSiguiente", () => {
  it("devuelve el primer color no usado", () => {
    expect(colorResaltadoSiguiente(["amarillo"])).toBe("verde");
    expect(colorResaltadoSiguiente(["amarillo", "verde"])).toBe("azul");
    expect(colorResaltadoSiguiente(["amarillo", "verde", "azul"])).toBe("rosa");
  });

  it("si están todos usados vuelve a amarillo", () => {
    expect(colorResaltadoSiguiente(["amarillo", "verde", "azul", "rosa"])).toBe("amarillo");
  });

  it("con array vacío devuelve amarillo", () => {
    expect(colorResaltadoSiguiente([])).toBe("amarillo");
  });
});

describe("viasCompartir", () => {
  it("sin navigator.share ofrece solo las vías propias, sin botones vacíos", () => {
    const v = viasCompartir({ texto: "hola", puedeCompartir: false }).map((x) => x.id);
    expect(v).toEqual(["copiar", "mensajes", "publicacion", "biblioteca"]);
  });

  it("con navigator.share suma la del sistema primero", () => {
    expect(viasCompartir({ texto: "hola", puedeCompartir: true })[0].id).toBe("sistema");
  });

  it("sin texto no hay vías", () => {
    expect(viasCompartir({ texto: "  ", puedeCompartir: true })).toEqual([]);
  });
});

describe("opcionesLectura", () => {
  const ps = [
    { id: "a", nombre: "Aurora" },
    { id: "b", nombre: "Brisa" },
    { id: "a", nombre: "Aurora bis" },
    { id: "c", nombre: "  " },
  ];

  it("pone la activa primero y quita repetidos y vacíos", () => {
    expect(opcionesLectura(ps, "b").map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("deja elegir solo si hay más de una", () => {
    expect(debeElegirPersonalidad(opcionesLectura(ps))).toBe(true);
    expect(debeElegirPersonalidad(opcionesLectura([ps[0]]))).toBe(false);
  });
});
