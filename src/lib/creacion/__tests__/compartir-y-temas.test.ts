import { describe, expect, it } from "vitest";
import { aclDeProyecto, urlVinculo, type Proyecto } from "../proyectos-puro";
import { COLORES_DISENO, hexAHsl, hslAHex, normalizarVars, temaDeDiseno, varsIniciales } from "../disenos-tema";
import { conEstado } from "@/components/creacion/pestana-proyectos";
import { destinoHerramienta } from "@/components/creacion/centro-creacion";

const base = { visibilidad: "privada", participantes: [], permisos: { lectura: [], escritura: [], admin: [] }, ownerRef: { kind: "user", id: "ana" } } as unknown as Proyecto;
const con = (x: Partial<Proyecto>) => ({ ...base, ...x }) as Proyecto;

describe("quién puede abrir un proyecto", () => {
  it("privado sin invitados: nadie más", () => expect(aclDeProyecto(base)).toEqual({ scope: "private", grants: [] }));
  it("público: lo lee cualquiera", () => expect(aclDeProyecto(con({ visibilidad: "publica" })).scope).toBe("public"));
  it("cada invitado recibe su nivel, el más alto si hay dos, y el dueño no se repite", () => {
    const acl = aclDeProyecto(con({
      visibilidad: "compartida",
      participantes: [{ userId: "beto", rol: "viewer", agregadoEn: "" }, { userId: "ana", rol: "owner", agregadoEn: "" }, { userId: "caro", rol: "editor", agregadoEn: "" }],
      permisos: { lectura: [], escritura: ["beto"], admin: [] },
    }));
    expect(acl.scope).toBe("custom");
    expect(acl.grants.map((g) => [g.granteeId, g.role])).toEqual([["beto", "edit"], ["caro", "edit"]]);
  });
  it("solo enlaza rutas del OS o webs https", () => {
    expect(urlVinculo("/documentos/1")).toBe("/documentos/1");
    expect(urlVinculo("https://ejemplo.org/a")).toBe("https://ejemplo.org/a");
    for (const mala of ["javascript:alert(1)", "//otro.org", "/\\otro.org", "http://ejemplo.org", "hola"]) expect(urlVinculo(mala)).toBeNull();
  });
  it("marca como compartido lo ajeno a lo que te invitaron, no lo propio ni lo público de otros", () => {
    const beto = [{ userId: "beto", rol: "editor" as const, agregadoEn: "" }];
    expect(conEstado([con({ participantes: beto })], "beto")[0].compartido).toBe(true);
    expect(conEstado([con({ participantes: beto })], "ana")[0].compartido).toBe(false);
    expect(conEstado([con({ visibilidad: "publica" })], "beto")[0].compartido).toBe(false);
  });
});

describe("diseños como tema", () => {
  it("los colores van y vuelven sin cambiar", () => {
    for (const hex of ["#ffffff", "#000000", "#39ff14", "#dc143c", "#007fff"]) expect(hslAHex(hexAHsl(hex)!)).toBe(hex);
    expect(hexAHsl("rojo")).toBeNull();
  });
  it("arregla los diseños antiguos («--background: hsl(…)»)", () => {
    expect(normalizarVars({ "--background": "hsl(0 0% 100%)", "--radius": "1rem" })).toEqual({ background: "0 0% 100%", radius: "1rem" });
  });
  it("el tema lleva todos los colores editables", () => {
    const t = temaDeDiseno({ id: "x", nombre: "Mío", descripcion: "", tokens: { vars: varsIniciales() } });
    expect(Object.keys(t.modes.auto!.vars)).toEqual(COLORES_DISENO.map((c) => c.variable));
    expect(t.preview?.colors).toHaveLength(5);
  });
});

describe("enlaces directos ?h=", () => {
  const pestanas = [
    { id: "proyectos", ruta: "/crear?area=proyectos", area: "proyectos" },
    { id: "documento", ruta: "/documentos", area: "escribir" },
  ] as never;
  it("lo que vive aquí abre su pestaña; lo demás, su página; lo desconocido, nada", () => {
    expect(destinoHerramienta("proyectos", pestanas)).toEqual({ area: "proyectos" });
    expect(destinoHerramienta("documento", pestanas)).toHaveProperty("ruta");
    expect(destinoHerramienta("no-existe", pestanas)).toBeNull();
    expect(destinoHerramienta(null, pestanas)).toBeNull();
  });
});
