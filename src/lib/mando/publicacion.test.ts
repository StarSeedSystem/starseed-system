import { describe, it, expect, afterEach } from "vitest";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
    contarAreas,
    olaDeAsunto,
    interpretarComprobaciones,
    avanzarComprobaciones,
    leerComprobacionesDe,
    bytesLeidosUltimaVez,
} from "@/lib/mando/publicacion";

/** Un evento JSONL con su tipo y su texto, como los escribe el orquestador. */
const evento = (tipo: string, texto: string): string => JSON.stringify({ tipo, texto });

describe("contarAreas", () => {
    it("agrupa las rutas por su primer segmento bajo src/", () => {
        const rutas = [
            "src/lib/mando/publicacion.ts",
            "src/lib/mando/tipos.ts",
            "src/components/mando/panel-publicacion.tsx",
            "src/app/api/mando/publicacion/route.ts",
            "supabase/migrations/0001.sql",
            "metagenesis.md",
        ];
        expect(contarAreas(rutas)).toEqual({
            lib: 2,
            components: 1,
            app: 1,
            "raíz": 2,
        });
    });

    it("ignora líneas vacías y devuelve objeto vacío sin rutas", () => {
        expect(contarAreas(["", "   ", "\n"])).toEqual({});
        expect(contarAreas([])).toEqual({});
    });
});

describe("olaDeAsunto", () => {
    it("extrae el número de ola de un asunto de tarea", () => {
        expect(olaDeAsunto("Ola 226 · X4F2: título del commit")).toBe("226");
    });

    it("reconoce «ola» en minúsculas y sin prefijo de sección", () => {
        expect(olaDeAsunto("ola 239 · publicar")).toBe("239");
    });

    it("devuelve undefined cuando no hay número de ola", () => {
        expect(olaDeAsunto("chore: limpieza general")).toBeUndefined();
    });
});

describe("interpretarComprobaciones", () => {
    it("marca tsc y vitest en ok tras el último evento verificado", () => {
        const lineas = [
            JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }),
            JSON.stringify({ tipo: "verificado", texto: "vitest 23/23 en verde" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: "ok", vitest: "ok" });
    });

    it("el último evento manda: una verificación fallida sobrescribe la anterior", () => {
        const lineas = [
            JSON.stringify({ tipo: "verificado", texto: "tsc ok" }),
            JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla con 1 error" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: "falla", vitest: null });
    });

    it("detecta vitest también por la clave tarea", () => {
        const lineas = [JSON.stringify({ tipo: "verificado", tarea: "tests" })];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: null, vitest: "ok" });
    });

    it("ignora líneas que no son verificaciones y líneas corruptas", () => {
        const lineas = [
            "esto no es json",
            JSON.stringify({ tipo: "commit", texto: "integró algo" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: null, vitest: null });
    });
});

describe("avanzarComprobaciones", () => {
    it("lee una línea partida entre dos trozos", () => {
        const linea = evento("verificacion_fallida", "tsc falla");
        const corte = 10;
        const primero = avanzarComprobaciones({ tsc: null, vitest: null, resto: "" }, linea.slice(0, corte));
        expect(primero.resto).toBe(linea.slice(0, corte));
        expect(primero.tsc).toBeNull();

        const segundo = avanzarComprobaciones(primero, linea.slice(corte) + "\n");
        expect(segundo).toEqual({ tsc: "falla", vitest: null, resto: "" });
    });

    it("el último evento manda", () => {
        const trozo =
            [
                evento("verificado", "tsc ok"),
                evento("verificacion_fallida", "tsc falla"),
                evento("verificado", "vitest ok"),
            ].join("\n") + "\n";
        expect(avanzarComprobaciones({ tsc: null, vitest: null, resto: "" }, trozo)).toEqual({
            tsc: "falla",
            vitest: "ok",
            resto: "",
        });
    });

    it("una línea rota sin «verifica» no cambia nada", () => {
        const estado = { tsc: "ok" as const, vitest: "falla" as const, resto: "" };
        expect(avanzarComprobaciones(estado, "corrupta{sin json\n")).toEqual(estado);
    });

    it("un trozo vacío deja el estado igual", () => {
        const estado = { tsc: "falla" as const, vitest: "ok" as const, resto: "a medias" };
        expect(avanzarComprobaciones(estado, "")).toEqual(estado);
    });

    it("no muta el estado recibido", () => {
        const estado = { tsc: null, vitest: null, resto: "" };
        avanzarComprobaciones(estado, evento("verificado", "tsc ok") + "\n");
        expect(estado).toEqual({ tsc: null, vitest: null, resto: "" });
    });
});

describe("leerComprobacionesDe", () => {
    let dir = "";

    afterEach(() => {
        if (dir) rmSync(dir, { recursive: true, force: true });
        dir = "";
    });

    it("devuelve «desconocido» si el archivo no existe", async () => {
        dir = mkdtempSync(join(tmpdir(), "sup0411jc-"));
        const resultado = await leerComprobacionesDe(join(dir, "no-existe.jsonl"));
        expect(resultado).toEqual({ tsc: "desconocido", vitest: "desconocido" });
        expect(bytesLeidosUltimaVez()).toBe(0);
    });

    it("la primera llamada recorre el archivo y la segunda solo lee lo añadido", async () => {
        dir = mkdtempSync(join(tmpdir(), "sup0411jc-"));
        const ruta = join(dir, "eventos.jsonl");
        const inicial = evento("verificado", "tsc en verde") + "\n";
        writeFileSync(ruta, inicial, "utf8");

        const primera = await leerComprobacionesDe(ruta);
        expect(primera).toEqual({ tsc: "ok", vitest: "desconocido" });
        expect(bytesLeidosUltimaVez()).toBe(Buffer.byteLength(inicial, "utf8"));

        const añadida = evento("verificacion_fallida", "tsc con 2 errores") + "\n";
        appendFileSync(ruta, añadida, "utf8");

        const segunda = await leerComprobacionesDe(ruta);
        expect(segunda).toEqual({ tsc: "falla", vitest: "desconocido" });
        expect(bytesLeidosUltimaVez()).toBe(Buffer.byteLength(añadida, "utf8"));
    });

    it("interpreta la última línea aunque no acabe en salto", async () => {
        dir = mkdtempSync(join(tmpdir(), "sup0411jc-"));
        const ruta = join(dir, "eventos.jsonl");
        writeFileSync(ruta, [evento("verificado", "tsc ok"), evento("verificado", "vitest ok")].join("\n"), "utf8");
        expect(await leerComprobacionesDe(ruta)).toEqual({ tsc: "ok", vitest: "ok" });
    });

    it("si el archivo se trunca, vuelve a empezar", async () => {
        dir = mkdtempSync(join(tmpdir(), "sup0411jc-"));
        const ruta = join(dir, "eventos.jsonl");
        writeFileSync(
            ruta,
            [evento("verificado", "tsc ok"), evento("verificacion_fallida", "vitest falla")].join("\n") + "\n",
            "utf8",
        );
        expect(await leerComprobacionesDe(ruta)).toEqual({ tsc: "ok", vitest: "falla" });

        writeFileSync(ruta, evento("verificado", "vitest ok") + "\n", "utf8");
        expect(await leerComprobacionesDe(ruta)).toEqual({ tsc: "desconocido", vitest: "ok" });
    });
});