import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { enlaceCanal, enlaceCommit, haceTexto, leerLista, parsearRegistro, reunirCapas } from "../versiones-capas";
import { reunirVersionesCapas } from "../versiones-capas-servidor";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);

const fila = (o: Record<string, unknown>) => JSON.stringify({ t: "2026-12-12T10:00:00Z", capa: "servicios", medio: "los servicios", sha: SHA_A, desde_sha: SHA_B, n_commits: 3, resumen: "tres cambios", cambios: ["uno", "dos"], estado: "aplicada", canal: "general", tareas: ["T1"], quien: "director", ...o });

describe("parsearRegistro", () => {
    it("lee filas buenas, salta las corruptas y las de capa desconocida", () => {
        const f = parsearRegistro([fila({}), "{no es json", "", fila({ capa: "otra" }), fila({ capa: "interfaz", canal: "rarisimo" })]);
        expect(f).toHaveLength(2);
        expect(f[0]).toMatchObject({ capa: "servicios", sha: SHA_A, nCommits: 3, cambios: ["uno", "dos"], origen: "registro" });
        expect(f[0].enlaceCommit).toBe(`https://github.com/StarSeedSystem/starseed-system/commit/${SHA_A}`);
        expect(f[0].enlaceCanal).toBe("/genesis?pestana=director&canal=general");
        expect(f[1].canal).toBe("general");
    });
    it("un sha raro no inventa enlace y los cambios se acotan a 12", () => {
        const f = parsearRegistro([fila({ sha: "zzz", cambios: Array.from({ length: 30 }, (_, i) => `c${i}`) })]);
        expect(f[0].sha).toBeNull();
        expect(f[0].enlaceCommit).toBeNull();
        expect(f[0].cambios).toHaveLength(12);
    });
});

describe("reunirCapas", () => {
    it("ordena por gravedad, la fila más nueva primero y 20 como mucho por capa", () => {
        const muchas = Array.from({ length: 25 }, (_, i) => fila({ t: `2026-12-${String(1 + i).padStart(2, "0")}T00:00:00Z`, sha: i.toString(16).padStart(40, "0") }));
        const r = reunirCapas({ registro: parsearRegistro([...muchas, fila({ capa: "nativa", estado: "en-lista" })]) });
        expect(r.capas.map((c) => c.capa)).toEqual(["nativa", "interfaz", "sw", "modelos", "servicios", "datos"]);
        const serv = r.capas.find((c) => c.capa === "servicios")!;
        expect(serv.filas).toHaveLength(20);
        expect(serv.ultima?.t).toBe("2026-12-25T00:00:00Z");
        expect(r.capas.find((c) => c.capa === "datos")!.ultima).toBeNull();
        expect(r.capas[0].reinstalar).toBe(true);
        expect(r.capas[1].reinstalar).toBe(false);
    });

    it("el historial web aporta filas de interfaz solo si el registro no tiene ese commit", () => {
        const web = {
            fase: "publicado",
            sha: SHA_C,
            actualizado: "2026-12-12 09:30:00",
            historial: [
                { sha: SHA_A, resultado: "publicado", dia: "2026-12-11", commits: [1, 2] },
                { sha: SHA_B, resultado: "bloqueado", motivo: "falló el tipado", dia: "2026-12-11" },
                { sha: SHA_C, resultado: "publicado", dia: "2026-12-12", commits: 4 },
            ],
        };
        const registro = parsearRegistro([fila({ capa: "interfaz", sha: SHA_A })]);
        const r = reunirCapas({ registro, web });
        const interfaz = r.capas.find((c) => c.capa === "interfaz")!;
        expect(interfaz.filas.map((f) => f.sha).sort()).toEqual([SHA_A, SHA_B, SHA_C].sort());
        const b = interfaz.filas.find((f) => f.sha === SHA_B)!;
        expect(b).toMatchObject({ estado: "fallida", resumen: "falló el tipado", origen: "web", t: "2026-12-11" });
        expect(interfaz.filas.find((f) => f.sha === SHA_C)).toMatchObject({ nCommits: 4, estado: "aplicada" });
        expect(interfaz.filas.filter((f) => f.sha === SHA_A)).toHaveLength(1);
    });

    it("sin registro ni estado todo queda vacío, sin números inventados", () => {
        const r = reunirCapas({ registro: [], web: null, pantalla: null, lista: undefined });
        expect(r.capas.every((c) => c.ultima === null && c.filas.length === 0)).toBe(true);
        expect(r.pantalla).toBeNull();
        expect(r.lista.estado).toBe("sin-grupo");
    });

    it("la pantalla local sale de reconstruccion.json (t en segundos)", () => {
        const r = reunirCapas({ registro: [], pantalla: { build_servido: "BUILD1", estado: "al-dia", t: 1_765_000_000 } });
        expect(r.pantalla).toMatchObject({ build: "BUILD1", estado: "al-dia" });
        expect(r.pantalla?.t).toBe(new Date(1_765_000_000_000).toISOString());
    });
});

describe("leerLista", () => {
    it("lee un grupo que espera aprobación", () => {
        const l = leerLista({ id: "g1", estado: "esperando-aprobacion", n_peticiones: 3, cambios: ["a", "b"], commit: SHA_A, abierto_en: "2026-12-12T08:00:00Z", preguntado_en: null, importante: true, hoy: { lanzadas: 1, tope: 2 } });
        expect(l).toMatchObject({ id: "g1", estado: "esperando-aprobacion", nPeticiones: 3, importante: true, hoy: { lanzadas: 1, tope: 2 } });
        expect(l.enlaceCommit).toContain(SHA_A);
    });
    it("falta, estado raro o basura: sin-grupo", () => {
        expect(leerLista(undefined).estado).toBe("sin-grupo");
        expect(leerLista({ id: "x", estado: "loquesea" }).estado).toBe("sin-grupo");
        expect(leerLista("hola").estado).toBe("sin-grupo");
    });
    it("de una lista toma el grupo que espera", () => {
        expect(leerLista([{ id: "a", estado: "aprobada" }, { id: "b", estado: "esperando-aprobacion" }]).id).toBe("b");
    });
});

describe("utilidades", () => {
    it("enlaces y tiempos", () => {
        expect(enlaceCanal("audiovisual")).toBe("/genesis?pestana=director&canal=audiovisual");
        expect(enlaceCanal("<x>")).toBe("/genesis?pestana=director&canal=general");
        expect(enlaceCommit("xx")).toBeNull();
        const ahora = Date.parse("2026-12-12T12:00:00Z");
        expect(haceTexto("2026-12-12T11:55:00Z", ahora)).toBe("hace 5 min");
        expect(haceTexto("2026-12-12T09:00:00Z", ahora)).toBe("hace 3 h");
        expect(haceTexto("2026-12-10T12:00:00Z", ahora)).toBe("hace 2 d");
        expect(haceTexto(null, ahora)).toBe("sin dato");
        expect(haceTexto("basura", ahora)).toBe("sin dato");
        expect(haceTexto("2026-12-11", ahora)).toMatch(/^el 11/);
    });
});

describe("reunirVersionesCapas (servidor, con carpetas temporales)", () => {
    const tmp: string[] = [];
    afterEach(() => {
        for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
    });
    const preparar = () => {
        const base = mkdtempSync(path.join(os.tmpdir(), "vcapas-"));
        tmp.push(base);
        const raiz = path.join(base, "repo");
        const produccion = path.join(base, "prod");
        mkdirSync(path.join(raiz, "starseed_memory_root", "mando"), { recursive: true });
        mkdirSync(produccion, { recursive: true });
        return { raiz, produccion, mando: path.join(raiz, "starseed_memory_root", "mando") };
    };

    it("sin ningún archivo: lista vacía y nada que falle", async () => {
        const { raiz, produccion } = preparar();
        const r = await reunirVersionesCapas({ raiz, produccion });
        expect(r.capas).toHaveLength(6);
        expect(r.capas.every((c) => c.filas.length === 0)).toBe(true);
        expect(r.lista.estado).toBe("sin-grupo");
    });

    it("junta registro (con una línea corrupta), web, pantalla y lista del director", async () => {
        const { raiz, produccion, mando } = preparar();
        writeFileSync(path.join(mando, "versiones-capas.jsonl"), [fila({}), "{roto", fila({ capa: "nativa", estado: "en-lista", canal: "contactos" })].join("\n") + "\n");
        writeFileSync(path.join(produccion, "autopublicar-estado.json"), JSON.stringify({ historial: [{ sha: SHA_C, resultado: "publicado", dia: "2026-12-12" }] }));
        writeFileSync(path.join(mando, "reconstruccion.json"), JSON.stringify({ build_servido: "B9", estado: "al-dia", t: 1_765_000_000 }));
        writeFileSync(path.join(produccion, "pruebas-director-estado.json"), JSON.stringify({ lista_compilaciones: { id: "g7", estado: "esperando-aprobacion", n_peticiones: 2, cambios: ["x"], commit: SHA_A, hoy: { lanzadas: 0, tope: 2 } } }));
        const r = await reunirVersionesCapas({ raiz, produccion });
        expect(r.capas.find((c) => c.capa === "servicios")!.filas).toHaveLength(1);
        expect(r.capas.find((c) => c.capa === "nativa")!.ultima?.enlaceCanal).toBe("/genesis?pestana=director&canal=contactos");
        expect(r.capas.find((c) => c.capa === "interfaz")!.ultima?.sha).toBe(SHA_C);
        expect(r.pantalla?.build).toBe("B9");
        expect(r.lista).toMatchObject({ id: "g7", estado: "esperando-aprobacion", nPeticiones: 2 });
        expect(JSON.stringify(r)).not.toContain(raiz);
    });

    it("de un registro enorme solo lee la cola", async () => {
        const { raiz, produccion, mando } = preparar();
        const relleno = fila({ resumen: "x".repeat(200) }) + "\n";
        writeFileSync(path.join(mando, "versiones-capas.jsonl"), relleno.repeat(5000) + fila({ capa: "datos", sha: SHA_B }) + "\n");
        const r = await reunirVersionesCapas({ raiz, produccion });
        expect(r.capas.find((c) => c.capa === "datos")!.ultima?.sha).toBe(SHA_B);
        expect(r.capas.find((c) => c.capa === "servicios")!.filas.length).toBe(20);
    });
});
