import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import {
    FORMATOS_POR_ETAPA,
    HERRAMIENTAS_OS,
    acotarVariaciones,
    etapaDe,
    formatoDe,
    herramientasPara,
    textoVariaciones,
} from "../generacion-canal";

function paginaExiste(enlace: string): boolean {
    const ruta = enlace.split("?")[0];
    const raiz = path.join(process.cwd(), "src", "app");
    return [path.join(raiz, "(app)", ruta, "page.tsx"), path.join(raiz, ruta, "page.tsx")].some((p) => existsSync(p));
}

describe("etapaDe / formatoDe", () => {
    it("reconoce la carpeta NN-etapa en la ruta", () => {
        expect(etapaDe("produccion-starseed/caso-1/04-bocetos-3d/escena.svg")).toBe("04-bocetos-3d");
        expect(etapaDe("07-higgsfield/x.mp4")).toBe("07-higgsfield");
        expect(etapaDe("produccion-starseed/09 Difusión/a.md")).toBe("09-publicacion");
        expect(etapaDe("memory/diseno/reglas.md")).toBeNull();
        expect(etapaDe("")).toBeNull();
        expect(etapaDe(null)).toBeNull();
    });
    it("cada etapa canónica se reconoce a sí misma", () => {
        for (const e of ETAPAS_PRODUCCION) expect(etapaDe(`caso/${e}/x`)).toBe(e);
    });
    it("formato por extensión", () => {
        expect(formatoDe("a/b.SVG")).toBe("vector");
        expect(formatoDe("a/b.blend")).toBe("3d");
        expect(formatoDe("a/b.mp4")).toBe("video");
        expect(formatoDe("a/b.md")).toBeNull();
        expect(formatoDe("a/.png")).toBeNull();
        expect(formatoDe(undefined)).toBeNull();
    });
});

describe("herramientasPara", () => {
    const ids = (l: { id: string }[]) => l.map((h) => h.id);

    it("por etapa: bocetos trae Inkscape y herramientas del OS; montaje trae Kdenlive", () => {
        const bocetos = ids(herramientasPara("audiovisual", null, "04-bocetos-3d"));
        expect(bocetos).toContain("inkscape");
        expect(bocetos).toContain("estudio");
        expect(bocetos).not.toContain("voces");
        const montaje = ids(herramientasPara("audiovisual", null, "08-montaje"));
        expect(montaje).toEqual(expect.arrayContaining(["kdenlive", "hyperframes", "voces"]));
    });

    it("por formato del archivo: un .svg ofrece Inkscape, un .wav ofrece Audacity", () => {
        expect(ids(herramientasPara("audiovisual", "caso/04-bocetos-3d/a.svg", null))).toContain("inkscape");
        const wav = ids(herramientasPara("audiovisual", "caso/08-montaje/a.wav", null));
        expect(wav).toContain("audacity");
        expect(wav).not.toContain("inkscape");
    });

    it("sin archivo ni etapa: solo las generales del OS (y la propuesta de Higgsfield en audiovisual)", () => {
        const todo = herramientasPara("audiovisual", null, null);
        expect(ids(todo)).toEqual([...HERRAMIENTAS_OS.map((h) => h.id), "higgsfield"]);
        expect(ids(herramientasPara("contactos", null, null))).not.toContain("higgsfield");
    });

    it("Higgsfield: con aprobación, sin generar, solo en las etapas de preparación", () => {
        const h = herramientasPara("audiovisual", null, "07-higgsfield").find((x) => x.id === "higgsfield")!;
        expect(h.requiereAprobacion).toBe(true);
        expect(h.medio).toBe("con aprobación");
        expect(h.llevaElArchivo).toBe(false);
        expect(ids(herramientasPara("audiovisual", null, "04-bocetos-3d"))).not.toContain("higgsfield");
        const otras = herramientasPara("audiovisual", null, null).filter((x) => x.id !== "higgsfield");
        expect(otras.every((x) => !x.requiereAprobacion)).toBe(true);
    });

    it("ninguna herramienta promete llevar el archivo (ninguna página lo lee hoy)", () => {
        for (const e of [null, ...ETAPAS_PRODUCCION]) {
            for (const h of herramientasPara("audiovisual", null, e)) expect(h.llevaElArchivo).toBe(false);
        }
    });

    it("toda ruta interna que se lista existe en el árbol de la aplicación", () => {
        const enlaces = new Set<string>();
        for (const e of [null, ...ETAPAS_PRODUCCION]) {
            for (const h of herramientasPara("audiovisual", null, e)) enlaces.add(h.enlace);
        }
        for (const f of ["a.svg", "a.png", "a.blend", "a.mp4", "a.otio", "a.wav", "a.cube", "a.excalidraw"]) {
            for (const h of herramientasPara("audiovisual", f, null)) enlaces.add(h.enlace);
        }
        expect(enlaces.size).toBeGreaterThan(8);
        for (const enlace of enlaces) {
            expect(enlace.startsWith("/"), enlace).toBe(true);
            expect(paginaExiste(enlace), enlace).toBe(true);
        }
    });

    it("no hay rutas de producción inexistentes ni parámetros inventados", () => {
        for (const h of HERRAMIENTAS_OS) {
            expect(h.enlace).not.toMatch(/\/produccion\//);
            expect(h.enlace).not.toMatch(/[?&](capa|ruta)=/);
        }
        expect(Object.keys(FORMATOS_POR_ETAPA).length).toBe(6);
    });
});

describe("textoVariaciones", () => {
    it("lleva N, ruta, etapa, herramienta y objetivo, con las palabras que el director reconoce", () => {
        const t = textoVariaciones({ n: 4, ruta: "caso/04-bocetos-3d/a.svg", etapa: "04-bocetos-3d", objetivo: "más sobrias", herramienta: "Inkscape" });
        expect(t).toBe("Haz 4 variaciones de `caso/04-bocetos-3d/a.svg` (etapa 04-bocetos-3d) con Inkscape: más sobrias");
        expect(t).toMatch(/\b4\s+variaciones\b/);
    });
    it("acota N a 1–6 y usa singular con 1", () => {
        expect(textoVariaciones({ n: 99 })).toMatch(/^Haz 6 variaciones/);
        expect(textoVariaciones({ n: 0 })).toMatch(/^Haz 1 variación /);
        expect(textoVariaciones({ n: -3 })).toMatch(/^Haz 1 variación /);
        expect(acotarVariaciones("x")).toBe(3);
        expect(acotarVariaciones(2.6)).toBe(3);
    });
    it("para canales que no son audiovisual se dirige a su director", () => {
        expect(textoVariaciones({ n: 2, ruta: "a.md", canal: "contactos", objetivo: "más cercano" })).toBe("Propón 2 variaciones de `a.md`: más cercano");
    });
    it("sin ruta ni objetivo sigue siendo un mensaje válido", () => {
        expect(textoVariaciones({ n: 3 })).toBe("Haz 3 variaciones de lo que produce este canal.");
    });
    it("recorta textos largos", () => {
        const t = textoVariaciones({ n: 3, ruta: "a".repeat(900), objetivo: "b".repeat(2000) });
        expect(t.length).toBeLessThan(1100);
    });
});
