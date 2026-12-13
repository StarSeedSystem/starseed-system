import { describe, expect, it } from "vitest";
import { esClaseArchivo, etiquetasDeclaradas, habilidadesPorTipo, VOCABULARIO_CLASE } from "@/lib/canales/habilidades-por-tipo";
import { CANALES_ESPACIO } from "@/lib/canales/espacio-canal";

const h = (ref: string, meta?: Record<string, unknown>) => ({ kind: "skill", ref, name: ref, meta });
const catalogo = [
    h("gov", { category: "governance", tags: ["ontocracia", "constitucion"] }),
    h("dev", { category: "development", tags: ["desarrollo", "framework"] }),
    h("grafo", { category: "system", tags: ["grafo", "navegación", "3D", "visualizacion"] }),
    h("voz", { tags: ["Voz", "TTS"] }),
    h("sin-etiquetas"),
    h("api", { oss: true }),
];

describe("habilidadesPorTipo", () => {
    it("filtra por las categorías y etiquetas declaradas, sin mirar mayúsculas ni tildes", () => {
        expect(habilidadesPorTipo("codigo", catalogo).habilidades.map((x) => x.ref)).toEqual(["dev"]);
        expect(habilidadesPorTipo("3d", catalogo).habilidades.map((x) => x.ref)).toEqual(["grafo"]);
        expect(habilidadesPorTipo("audio", catalogo).habilidades.map((x) => x.ref)).toEqual(["voz"]);
    });
    it("avisa de las que no declaran etiquetas (no se incluyen, pero no se ocultan sin decirlo)", () => {
        const r = habilidadesPorTipo("codigo", catalogo);
        expect(r.filtrado).toBe(true);
        expect(r.sinClasificar).toBe(2);
        expect(r.motivo).toMatch(/2 habilidad/);
    });
    it("si ninguna declara servir a la clase, devuelve todas con motivo", () => {
        const r = habilidadesPorTipo("video", catalogo);
        expect(r.filtrado).toBe(false);
        expect(r.habilidades).toHaveLength(catalogo.length);
        expect(r.motivo).toMatch(/Ninguna habilidad/);
    });
    it("si el catálogo no trae etiquetas, devuelve todas y lo dice", () => {
        const r = habilidadesPorTipo("imagen", [h("a"), h("b", { oss: true })]);
        expect(r.filtrado).toBe(false);
        expect(r.habilidades).toHaveLength(2);
        expect(r.motivo).toMatch(/no declara categorías ni etiquetas/);
    });
    it("«otro» no inventa afinidades y un catálogo vacío no finge nada", () => {
        expect(habilidadesPorTipo("otro", catalogo)).toMatchObject({ filtrado: false, habilidades: catalogo });
        const v = habilidadesPorTipo("texto", []);
        expect(v.habilidades).toEqual([]);
        expect(v.filtrado).toBe(false);
        expect(v.motivo).toBeTruthy();
    });
    it("no muta el catálogo y etiquetasDeclaradas parte las palabras", () => {
        const copia = [...catalogo];
        habilidadesPorTipo("codigo", catalogo);
        expect(catalogo).toEqual(copia);
        expect(etiquetasDeclaradas(h("x", { tags: ["Edición-de-Vídeo"] }))).toContain("video");
    });
    it("esClaseArchivo y vocabulario sin tildes", () => {
        expect(esClaseArchivo("3d")).toBe(true);
        expect(esClaseArchivo("pdf")).toBe(false);
        expect(esClaseArchivo(null)).toBe(false);
        for (const v of Object.values(VOCABULARIO_CLASE).flat()) expect(v).toBe(v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
        expect(CANALES_ESPACIO.length).toBeGreaterThan(0);
    });
});
