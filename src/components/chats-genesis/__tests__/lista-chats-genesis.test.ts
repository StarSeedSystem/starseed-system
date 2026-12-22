import { describe, expect, it } from "vitest";
import { entradasDeLista, type AccesoMeta, type EntidadLista, type VinculoChat } from "../lista-chats-genesis";

const ENTIDADES: EntidadLista[] = [
    { id: "g1", nombre: "Grupo Test", tipo: "grupo", rango: 2 },
    { id: "p1", nombre: "Página Test", tipo: "pagina", rango: 3 },
];

const VINCULOS: VinculoChat[] = [
    {
        id: "v1",
        titulo: "Chat Genesis",
        fuente: { tipo: "astraura", convId: "c1" },
        nivel: "genesis",
        entidad: "g1",
        en: ["genesis", "chats"],
    },
    {
        id: "v2",
        titulo: "Chat PoliGenesis",
        fuente: { tipo: "astraura", convId: "c2" },
        nivel: "poligenesis",
        entidad: "p1",
        en: ["poligenesis", "chats"],
    },
    {
        id: "v3",
        titulo: "Chat MetaGenesis",
        fuente: { tipo: "astraura", convId: "c3" },
        nivel: "metagenesis",
        en: ["metagenesis", "chats"],
    },
];

describe("entradasDeLista · MetaGenesis console entry", () => {
    it("shows MetaGenesis console entry for members", () => {
        const acceso: AccesoMeta = { miembro: true, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const metaConsole = entradas.find((e) => e.id === "metagenesis:consola");
        expect(metaConsole).toBeDefined();
        expect(metaConsole?.grupo).toBe("metagenesis");
        expect(metaConsole?.etiqueta).toContain("MetaGenesis");
        expect(metaConsole?.ayuda).toContain("consola");
        expect(metaConsole?.icono).toBeDefined();
        expect(metaConsole?.acento).toBeDefined();
    });

    it("shows MetaGenesis console entry for non-members", () => {
        const acceso: AccesoMeta = { miembro: false, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const metaConsole = entradas.find((e) => e.id === "metagenesis:consola");
        expect(metaConsole).toBeDefined();
        expect(metaConsole?.grupo).toBe("metagenesis");
        expect(metaConsole?.etiqueta).toContain("MetaGenesis");
        expect(metaConsole?.ayuda).toContain("desarrollador");
    });

    it("shows MetaGenesis console entry when access is null (unknown)", () => {
        const entradas = entradasDeLista(null, ENTIDADES, VINCULOS, null);

        const metaConsole = entradas.find((e) => e.id === "metagenesis:consola");
        expect(metaConsole).toBeDefined();
        expect(metaConsole?.grupo).toBe("metagenesis");
    });

    it("MetaGenesis console entry is always first in metagenesis group", () => {
        const acceso: AccesoMeta = { miembro: true, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const metaEntries = entradas.filter((e) => e.grupo === "metagenesis");
        expect(metaEntries[0]?.id).toBe("metagenesis:consola");
    });

    it("members still see Dirección and Puentes entries", () => {
        const acceso: AccesoMeta = { miembro: true, dueno: true };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const metaEntries = entradas.filter((e) => e.grupo === "metagenesis");
        const ids = metaEntries.map((e) => e.id);
        expect(ids).toContain("metagenesis:consola");
        expect(ids).toContain("direccion");
        expect(ids).toContain("puente:hermes-avisos");
        expect(ids).toContain("puente:peticiones");
        expect(ids).toContain("puente:avisos-directores");
    });

    it("non-members only see MetaGenesis console entry in metagenesis group", () => {
        const acceso: AccesoMeta = { miembro: false, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const metaEntries = entradas.filter((e) => e.grupo === "metagenesis");
        expect(metaEntries).toHaveLength(1);
        expect(metaEntries[0]?.id).toBe("metagenesis:consola");
    });
});

describe("entradasDeLista · existing groups unchanged", () => {
    it("genesis group has Agente de Mi Genesis and vinculados", () => {
        const acceso: AccesoMeta = { miembro: true, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const genEntries = entradas.filter((e) => e.grupo === "genesis");
        expect(genEntries.length).toBeGreaterThanOrEqual(2);
        expect(genEntries[0]?.id).toBe("genesis:agente");
    });

    it("poligenesis group has entities with rango >= 2", () => {
        const acceso: AccesoMeta = { miembro: true, dueno: false };
        const entradas = entradasDeLista(acceso, ENTIDADES, VINCULOS, null);

        const poliEntries = entradas.filter((e) => e.grupo === "poligenesis");
        expect(poliEntries.length).toBeGreaterThanOrEqual(2);
        expect(poliEntries.some((e) => e.id === "poli:g1")).toBe(true);
        expect(poliEntries.some((e) => e.id === "poli:p1")).toBe(true);
    });
});
