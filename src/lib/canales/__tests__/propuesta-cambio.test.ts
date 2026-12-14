import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contarCambios, diffLineas, diffUnificado, herramientasParaArchivo, sha256Texto, textoParaElCanal } from "@/lib/canales/propuesta-cambio";
import { raicesDe } from "@/lib/canales/espacio-canal";

describe("sha256Texto", () => {
    it("coincide con node:crypto, también con tildes y textos largos", () => {
        for (const t of ["", "abc", "línea ñ 🌌\r\nfin", "x".repeat(1000), "y".repeat(55), "z".repeat(56), "w".repeat(64)]) {
            expect(sha256Texto(t)).toBe(createHash("sha256").update(t, "utf8").digest("hex"));
        }
    });
});

describe("diffLineas", () => {
    it("sin cambios", () => {
        const d = diffLineas("a\nb\n", "a\nb\n");
        expect(d.every((l) => l.tipo === "igual")).toBe(true);
        expect(contarCambios(d).total).toBe(0);
        expect(diffUnificado("x.md", "a\nb\n", "a\nb\n")).toBe("");
    });
    it("añadir, quitar y cambiar", () => {
        expect(contarCambios(diffLineas("a\nb", "a\nb\nc"))).toEqual({ anadidas: 1, quitadas: 0, total: 1 });
        expect(contarCambios(diffLineas("a\nb\nc", "a\nc"))).toEqual({ anadidas: 0, quitadas: 1, total: 1 });
        const c = diffLineas("a\nb\nc", "a\nB\nc");
        expect(c.filter((l) => l.tipo !== "igual").map((l) => `${l.tipo}:${l.texto}`)).toEqual(["quita:b", "anade:B"]);
    });
    it("un cambio de finales de línea se ve como cambio", () => {
        expect(contarCambios(diffLineas("a\nb", "a\r\nb")).total).toBe(2);
    });
    it("diff unificado con cabecera, tramo y contexto", () => {
        const antes = ["1", "2", "3", "4", "5", "6", "7", "8"].join("\n");
        const despues = ["1", "2", "3", "4", "cinco", "6", "7", "8"].join("\n");
        const u = diffUnificado("memory/x.md", antes, despues);
        expect(u.startsWith("--- a/memory/x.md\n+++ b/memory/x.md\n@@ -2,7 +2,7 @@\n")).toBe(true);
        expect(u).toContain("-5\n+cinco\n");
    });
    it("un medio enorme no bloquea: se da entero como cambiado", () => {
        const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join("\n");
        const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join("\n");
        expect(contarCambios(diffLineas(a, b)).total).toBe(6000);
    });
});

describe("textoParaElCanal y herramientas", () => {
    it("redacta el mensaje del canal", () => {
        expect(textoParaElCanal("PR-20261212000000-abc123", "memory/x.md", "  corrige  el título ", 2)).toBe(
            "Aplica la propuesta `PR-20261212000000-abc123` a `memory/x.md`: corrige el título. (2 líneas cambiadas; el diff está en mando/canales/propuestas/PR-20261212000000-abc123.json)",
        );
    });
    it("Abrir con…: Biblioteca solo en la capa; las demás dicen que no cargan el archivo", () => {
        const capa = raicesDe("audiovisual").find((r) => r.fuente === "capa")!;
        const repo = raicesDe("principal")[0];
        const enCapa = herramientasParaArchivo(capa, "produccion-starseed/03/a.png", "imagen");
        expect(enCapa[0].href).toBe("/library?area=biblioteca&capa=produccion-starseed&ruta=03");
        expect(enCapa.some((h) => h.id === "design-canvas" && /hay que cargar el archivo allí/.test(h.texto))).toBe(true);
        const enRepo = herramientasParaArchivo(repo, "memory/state.md", "texto");
        expect(enRepo.some((h) => h.id === "biblioteca")).toBe(false);
        expect(enRepo.find((h) => h.id === "protomolecula")!.href).toBe("/protomolecula");
        expect(enRepo.every((h) => !h.href.includes("ruta="))).toBe(true);
    });
    it("Abrir con… con canal: los enlaces llevan el archivo y la nota dice la verdad", () => {
        const capa = raicesDe("audiovisual").find((r) => r.fuente === "capa")!;
        const lista = herramientasParaArchivo(capa, "produccion-starseed/03/a b.png", "imagen", "audiovisual");
        const ruta = encodeURIComponent("produccion-starseed/03/a b.png");
        expect(lista.find((h) => h.id === "protomolecula")!.href).toBe(`/protomolecula?canal=audiovisual&ruta=${ruta}`);
        expect(lista.find((h) => h.id === "design-canvas")!.href).toBe(`/design-canvas?canal=audiovisual&ruta=${ruta}`);
        expect(lista.find((h) => h.id === "pizarras")!.href).toBe(`/pizarras?canal=audiovisual&ruta=${ruta}`);
        expect(lista.find((h) => h.id === "habilidades")!.href).toBe(`/habilidades?tipo=imagen&canal=audiovisual&ruta=${ruta}`);
        expect(lista.find((h) => h.id === "protomolecula")!.nota).toMatch(/hay que copiarlo a la molécula/);
        expect(lista.every((h) => !/hay que cargar el archivo allí/.test(h.texto))).toBe(true);
    });
});
