import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    empaquetarHerramientaCreacion,
    crearEnlaceDirecto,
    resolverHerramientaCompartida,
    type HerramientaCreacionInput,
} from "../compartir";

describe("compartir.ts - empaquetar y compartir herramientas de creación", () => {
    const base: HerramientaCreacionInput = {
        id: "test-1", nombre: "Test", descripcion: "Desc", icono: "Wrench",
        area: "lienzo", version: "1.0.0", autor: "Test", visibilidad: "publica",
        ruta: "/crear?area=lienzo", configuracion: { x: 1 },
    };

    it("empaquetarHerramientaCreacion crea LibraryPackage kind 'tool'", () => {
        const p = empaquetarHerramientaCreacion(base);
        expect(p.kind).toBe("tool");
        expect(p.id).toBe("test-1");
        expect(p.name).toBe("Test");
        expect(p.payload).toEqual({ area: "lienzo", ruta: "/crear?area=lienzo", configuracion: { x: 1 }, visibilidad: "publica" });
    });

    it("empaquetarHerramientaCreacion usa defaults", () => {
        const p = empaquetarHerramientaCreacion({ id: "m", nombre: "M", descripcion: "D", icono: "T", area: "editor", version: "0.1", autor: "A" });
        expect(p.kind).toBe("tool");
        expect(p.tags).toContain("herramienta-creacion");
        expect(p.payload.visibilidad).toBe("privada");
        expect(p.payload.ruta).toBe("/crear?area=editor");
    });

    it("crearEnlaceDirecto genera URL /crear/h/[id]", () => {
        expect(crearEnlaceDirecto("abc")).toBe("/crear/h/abc");
        expect(crearEnlaceDirecto("a b@c")).toBe("/crear/h/a%20b%40c");
    });
});

describe("resolverHerramientaCompartida - busca y valida acceso", () => {
    const mkPkg = (id: string, vis: "publica" | "privada" | "malla", kind = "tool") => ({
        id, kind: kind as "tool" | "app", name: "N", description: "D", icon: "W",
        tags: ["herramienta-creacion", "lienzo"], version: "1.0.0", author: "A",
        sourceRepoId: "starseed-mine", free: true,
        payload: { area: "lienzo", ruta: "/crear?area=lienzo", configuracion: {}, visibilidad: vis },
    });

    const publico = mkPkg("pub", "publica");
    const privado = mkPkg("priv", "privada");
    const malla = mkPkg("mall", "malla");
    const noTool = mkPkg("app", "publica", "app");

    beforeEach(() => vi.resetModules());

    const mockFind = async (pkg: typeof publico | undefined) => {
        const mod = await import("@/lib/library/packages");
        vi.spyOn(mod, "findPackage").mockReturnValue(pkg);
        return mod;
    };

    it("pública → acceso concedido", async () => {
        const mod = await mockFind(publico);
        const r = await resolverHerramientaCompartida("pub");
        expect(r.encontrada).toBe(true);
        expect(r.acceso).toBe("concedido");
        expect(r.paquete).toBe(publico);
    });

    it("privada sin instalar → denegado", async () => {
        const mod = await mockFind(privado);
        vi.spyOn(mod, "isInstalled").mockReturnValue(false);
        const r = await resolverHerramientaCompartida("priv");
        expect(r.encontrada).toBe(true);
        expect(r.acceso).toBe("denegado");
        expect(r.mensaje).toBe("Esta herramienta es privada.");
    });

    it("privada instalada → concedido", async () => {
        const mod = await mockFind(privado);
        vi.spyOn(mod, "isInstalled").mockReturnValue(true);
        const r = await resolverHerramientaCompartida("priv");
        expect(r.acceso).toBe("concedido");
        expect(r.paquete).toBe(privado);
    });

    it("malla → concedido", async () => {
        const mod = await mockFind(malla);
        const r = await resolverHerramientaCompartida("mall");
        expect(r.acceso).toBe("concedido");
    });

    it("no existe → no encontrada", async () => {
        const mod = await mockFind(undefined);
        const r = await resolverHerramientaCompartida("nope");
        expect(r.encontrada).toBe(false);
        expect(r.acceso).toBe("denegado");
        expect(r.mensaje).toBe("Esta herramienta no existe o no está disponible.");
    });

    it("kind no tool → no encontrada", async () => {
        const mod = await mockFind(noTool);
        const r = await resolverHerramientaCompartida("app");
        expect(r.encontrada).toBe(false);
        expect(r.mensaje).toBe("Esta herramienta no existe o no está disponible.");
    });
});
