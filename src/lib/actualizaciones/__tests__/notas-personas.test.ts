import { describe, expect, it } from "vitest";
import { bloqueParaManifiesto, detallesTecnicos, esRastroInterno, NOTA_GENERICA, notasParaPersonas } from "../notas-personas";

/** Las notas REALES que se vieron en la ventana (ACT1129). */
const CRUDO_REAL = [
  "Canal de pruebas · 0.5.1-prueba.72",
  "",
  "Commit 2fccfb2 · main · ejecución 72.",
  "",
  "Últimos cambios:",
  "- nombre-maggasukha-1125 · NOM1125D-d6: Maggasukha en vez de «Alex» en los textos de la dirección (3/6) (parte 6 de 6)",
].join("\n");

describe("notasParaPersonas", () => {
  it("el caso real (solo rastro de compilación) NO se muestra: sale la nota genérica", () => {
    const r = notasParaPersonas(CRUDO_REAL);
    expect(r).toEqual({ lineas: [NOTA_GENERICA], origen: "generica" });
    const todo = r.lineas.join(" ");
    expect(todo).not.toMatch(/NOM1125D|parte 6 de 6|Commit|2fccfb2|nombre-maggasukha/);
  });

  it("sin notas, vacías o no-texto: genérica", () => {
    for (const x of [null, undefined, "", "   \n ", 42 as unknown as string]) expect(notasParaPersonas(x).origen).toBe("generica");
  });

  it("usa el bloque «Para personas:» y lo separa del rastro", () => {
    const crudo = `Canal de pruebas · 0.5.1-prueba.73\n\nPara personas:\n- Las llamadas conectan más rápido.\n- Se arregla el cierre de sesión al recargar.\n\nCommit abc1234 · main · ejecución 73.\n\nÚltimos cambios:\n- ola 4 · ACT1129A: algo`;
    const r = notasParaPersonas(crudo);
    expect(r.origen).toBe("humana");
    expect(r.lineas).toEqual(["Las llamadas conectan más rápido.", "Se arregla el cierre de sesión al recargar."]);
  });

  it("acepta la nota en la misma línea de la cabecera y «Notas para personas:»", () => {
    expect(notasParaPersonas("Notas para personas: La bienvenida ya no se tapa.").lineas).toEqual(["La bienvenida ya no se tapa."]);
  });

  it("filtra líneas con identificadores internos aunque estén dentro del bloque", () => {
    const r = notasParaPersonas("Para personas:\n- NOM1125D-d6: Maggasukha en vez de «Alex» (parte 6 de 6)\n- salvavidas · reinicio\n- Mejor lectura de los avisos.");
    expect(r.lineas).toEqual(["Mejor lectura de los avisos."]);
  });

  it("si todo el bloque es rastro, vuelve a la genérica", () => {
    expect(notasParaPersonas("Para personas:\n- fix(ui): arregla (3/6)\n- ola 12").origen).toBe("generica");
  });

  it("máximo 3 líneas y recorta las largas", () => {
    const r = notasParaPersonas(`Para personas:\n- Uno aquí.\n- Dos aquí.\n- Tres aquí.\n- Cuatro aquí.`);
    expect(r.lineas).toHaveLength(3);
    const larga = notasParaPersonas(`Para personas:\n- ${"palabra ".repeat(60)}`);
    expect(larga.lineas[0].length).toBeLessThanOrEqual(160);
  });

  it("no toma como nota un texto suelto sin marca (los títulos de commit nunca llegan)", () => {
    expect(notasParaPersonas("Arregla el brillo del dock y mejora los avisos").origen).toBe("generica");
  });
});

describe("esRastroInterno", () => {
  it.each([
    "NOM1125D-d6: algo",
    "ACT1129",
    "(3/6)",
    "parte 6 de 6",
    "salvavidas · algo",
    "nombre-maggasukha-1125",
    "Commit 2fccfb2",
    "ejecución 72",
    "fix(ui): botón",
  ])("%s es rastro", (l) => expect(esRastroInterno(l)).toBe(true));
  it.each(["Las llamadas conectan más rápido.", "Nota: mejor lectura de avisos", "Compatible con Android 14 y iOS 17", "Se arregla el brillo"])("%s no lo es", (l) =>
    expect(esRastroInterno(l)).toBe(false),
  );
});

describe("detallesTecnicos", () => {
  it("deja canal y commit; no la lista de cambios ni el bloque para personas", () => {
    expect(detallesTecnicos(CRUDO_REAL)).toEqual(["Canal de pruebas · 0.5.1-prueba.72", "Commit 2fccfb2 · main · ejecución 72."]);
    expect(detallesTecnicos("Canal de pruebas · 0.5.1-prueba.73\n\nPara personas:\n- hola\n\nCommit abc1234")).toEqual(["Canal de pruebas · 0.5.1-prueba.73", "Commit abc1234"]);
    expect(detallesTecnicos(null)).toEqual([]);
  });
});

describe("bloqueParaManifiesto", () => {
  it("genera el bloque que lee notasParaPersonas (ida y vuelta)", () => {
    const b = bloqueParaManifiesto("Las llamadas conectan más rápido.\nSe arregla el cierre de sesión.");
    expect(b).toBe("Para personas:\n- Las llamadas conectan más rápido.\n- Se arregla el cierre de sesión.");
    expect(notasParaPersonas(`Canal de pruebas · 1\n\n${b}\n\nCommit abc1234`).lineas).toHaveLength(2);
  });
  it("sin nota o con solo rastro: vacío (el flujo no escribe bloque)", () => {
    expect(bloqueParaManifiesto("")).toBe("");
    expect(bloqueParaManifiesto(null)).toBe("");
    expect(bloqueParaManifiesto("NOM1125D-d6: algo (parte 6 de 6)")).toBe("");
  });
});
