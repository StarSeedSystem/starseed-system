import { describe, expect, it } from "vitest";

import { resumenSeguimiento, rutasAlcance } from "@/lib/alcance/seguimiento-servidor";

type FakeFS = {
  readdir: (ruta: string) => Promise<string[]>;
  readFile: (ruta: string, encoding: "utf-8") => Promise<string>;
};

function crearDeps(ficheros: Record<string, string>): FakeFS {
  return {
    readdir: async (ruta: string) => {
      const prefix = ruta.replace(/\/+$/, "") + "/";
      return Object.keys(ficheros)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length));
    },
    readFile: async (ruta: string, _encoding: "utf-8") => {
      const contenido = ficheros[ruta];
      if (!contenido) throw new Error("ENOENT");
      return contenido;
    },
  };
}

function objetivosDir(casa: string): string {
  return rutasAlcance({ casa }).objetivos;
}

describe("resumenSeguimiento", () => {
  it("devuelve ceros con carpeta ausente", async () => {
    const deps = crearDeps({});
    const resumen = await resumenSeguimiento(deps, { casa: "/tmp/ausente" });
    expect(resumen).toEqual({ total: 0, por_estado: {} });
  });

  it("cuenta por estado ignorando ilegibles", async () => {
    const base = objetivosDir("/tmp/alcance");
    const ficheros: Record<string, string> = {
      [base + "/v1.json"]: JSON.stringify({ id: "v1", estado: "descubierto" }),
      [base + "/v2.json"]: JSON.stringify({ id: "v2", estado: "descubierto" }),
      [base + "/v3.json"]: JSON.stringify({ id: "v3", estado: "colabora" }),
      [base + "/v4.json"]: "no-es-json",
      [base + "/v5.json"]: JSON.stringify({ id: "v5" }), // sin estado
    };
    const deps = crearDeps(ficheros);
    const resumen = await resumenSeguimiento(deps, { casa: "/tmp/alcance" });
    expect(resumen.total).toBe(5);
    expect(resumen.por_estado.descubierto).toBe(2);
    expect(resumen.por_estado.colabora).toBe(1);
    expect(resumen.por_estado.ilegible).toBe(2); // v4 (json inválido) + v5 (sin estado)
  });

  it("usa estados válidos conocidos y cuenta 'en-conversacion' como etapa principal", async () => {
    const base = objetivosDir("/tmp/alcance");
    const ficheros: Record<string, string> = {
      [base + "/a.json"]: JSON.stringify({ id: "a", estado: "investigado" }),
      [base + "/b.json"]: JSON.stringify({ id: "b", estado: "en-conversacion" }),
      [base + "/c.json"]: JSON.stringify({ id: "c", estado: "en-pausa" }),
    };
    const deps = crearDeps(ficheros);
    const resumen = await resumenSeguimiento(deps, { casa: "/tmp/alcance" });
    expect(resumen.total).toBe(3);
    expect(resumen.por_estado.investigado).toBe(1);
    expect(resumen.por_estado["en-conversacion"]).toBe(1);
    expect(resumen.por_estado["en-pausa"]).toBe(1);
  });
});
