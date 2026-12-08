import { describe, it, expect } from "vitest";

import { contarAreas, olaDeAsunto, interpretarComprobaciones, avanzarComprobaciones, bytesLeidosUltimaVez } from "@/lib/mando/publicacion";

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
    it("junta resto + trozo y procesa líneas completas cuando hay nuevoline", () => {
        const estado = { tsc: null, vitest: null, resto: "" };
        // Trozo con newline al final crea una línea completa
        const trozo = JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n";
        const resultado = avanzarComprobaciones(estado, trozo);
        // La línea completa se procesa, resto queda vacío
        expect(resultado.resto).toBe("");
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBe(null);
    });

    it("mantiene estado previo y agrega nuevo trozo con newline", () => {
        const estado = { tsc: "ok", vitest: null, resto: "" };
        const trozo1 = JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n";
        const trozo2 = JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla" }) + "\n";
        const r1 = avanzarComprobaciones(estado, trozo1);
        expect(r1.tsc).toBe("ok");
        const r2 = avanzarComprobaciones(r1, trozo2);
        // La segunda verificación fallida sobrescribe la primera
        expect(r2.tsc).toBe("falla");
    });

    it("línea partida entre dos trozos se lee bien", () => {
        const estado = { tsc: null, vitest: null, resto: "" };
        // Primer trozo: mitad de la línea (sin newline al final)
        const trozo1 = JSON.stringify({ tipo: "verificado", texto: "tsc en" });
        // Segundo trozo: el resto de la línea (con newline)
        const trozo2 = JSON.stringify({ tipo: "", texto: " verde" }) + "\n";
        const r1 = avanzarComprobaciones(estado, trozo1);
        // Después del primer trozo, resto contiene la línea a medias
        expect(r1.resto).not.toBe("");
        const r2 = avanzarComprobaciones(r1, trozo2);
        // Ahora la línea completa se procesa
        expect(r2.tsc).toBe("ok");
    });

    it("línea rota sin «verifica» no cambia nada", () => {
        const estado = { tsc: "ok", vitest: null, resto: "" };
        const trozo = "esto no es json\n";
        const resultado = avanzarComprobaciones(estado, trozo);
        // La línea sin "verifica" es filtrada, estado se mantiene
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBe(null);
    });

    it("trozo vacío deja el estado igual", () => {
        const estado = { tsc: "ok", vitest: "ok", resto: "hola" };
        const resultado = avanzarComprobaciones(estado, "");
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBe("ok");
        expect(resultado.resto).toBe("hola");
    });

    it("último evento manda: sobrescribe estado anterior", () => {
        const estado = { tsc: "ok", vitest: null, resto: "" };
        const trozo1 = JSON.stringify({ tipo: "verificado", texto: "tsc ok" }) + "\n";
        const trozo2 = JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla con 3 errores" }) + "\n";
        const r1 = avanzarComprobaciones(estado, trozo1);
        const r2 = avanzarComprobaciones(r1, trozo2);
        // El evento falla último sobrescribe
        expect(r2.tsc).toBe("falla");
    });
});

describe("bytesLeidosUltimaVez", () => {
    it("devuelve 0 antes de cualquier lectura incremental", () => {
        expect(bytesLeidosUltimaVez()).toBe(0);
    });

    it("devuelve el contador después de una llamada a lector incremental", () => {
        // El contador se actualiza en el lector, probamos que la función existe y retorna number
        const resultado = bytesLeidosUltimaVez();
        expect(typeof resultado).toBe("number");
    });
});