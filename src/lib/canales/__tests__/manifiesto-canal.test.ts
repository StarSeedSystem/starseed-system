import { describe, expect, it } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";
import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { MemoryRoot } from "@/lib/memorias/memory-root";

describe("manifiestoDeCanal", () => {
    const archivoValido = { ruta: "memory/nota.md", contenido: "# Nota\nContenido de prueba" };

    it("devuelve ramas y omitidos para archivos válidos", () => {
        const r = manifiestoDeCanal("principal", [archivoValido]);
        expect(r.canal).toBe("principal");
        expect(r.ramas).toHaveLength(1);
        expect(r.omitidos).toHaveLength(0);
        const rama = r.ramas[0];
        expect(rama.rama).toBe("memory/nota.md");
        expect(rama.archivo).toBe("memory/nota.md");
        expect(rama.tipo).toBe("memory");
        expect(rama.scope).toBe("canal");
        expect(rama.hash).toBeDefined();
        expect(rama.hash).toHaveLength(64);
    });

    it("calcula hash consistente: mismo contenido = mismo hash", () => {
        const a1 = { ruta: "memory/a.md", contenido: "hola" };
        const a2 = { ruta: "memory/b.md", contenido: "hola" };
        const r = manifiestoDeCanal("principal", [a1, a2]);
        expect(r.ramas[0].hash).toBe(r.ramas[1].hash);
    });

    it("ordena determinísticamente por ruta (no por orden de entrada)", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/z.md", contenido: "z" },
            { ruta: "memory/a.md", contenido: "a" },
            { ruta: "memory/m.md", contenido: "m" },
        ]);
        expect(r.ramas.map((x) => x.rama)).toEqual(["memory/a.md", "memory/m.md", "memory/z.md"]);
    });

    it("elimina duplicados: gana la última ocurrencia de la misma ruta", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/dup.md", contenido: "primera" },
            { ruta: "memory/dup.md", contenido: "segunda" },
        ]);
        expect(r.ramas).toHaveLength(1);
        expect(r.ramas[0].contenido).not.toBeDefined();
        expect(r.ramas[0].hash).toBeDefined();
    });

    it("omite .env con motivo adecuado", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/.env", contenido: "SECRETO=1" },
            { ruta: "memory/.env.local", contenido: "LOCAL=1" },
            { ruta: "memory/.ENV", contenido: "X=1" },
        ]);
        expect(r.ramas).toHaveLength(0);
        expect(r.omitidos).toHaveLength(3);
        expect(r.omitidos.every((o) => o.motivo.includes("prohibido") || o.motivo.includes("nombre prohibido"))).toBe(true);
    });

    it("omite rutas con '..' ", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/../secreto.md", contenido: "x" },
            { ruta: "a/b/../../x.md", contenido: "y" },
        ]);
        expect(r.ramas).toHaveLength(0);
        expect(r.omitidos).toHaveLength(2);
        expect(r.omitidos.every((o) => o.motivo.includes(".."))).toBe(true);
    });

    it("omite contenido mayor a 200 KB", () => {
        const grande = "x".repeat(201 * 1024);
        const r = manifiestoDeCanal("principal", [{ ruta: "memory/grande.md", contenido: grande }]);
        expect(r.ramas).toHaveLength(0);
        expect(r.omitidos).toHaveLength(1);
        expect(r.omitidos[0].motivo).toContain("200");
    });

    it("omite binarios (presencia de NUL)", () => {
        const r = manifiestoDeCanal("principal", [{ ruta: "memory/bin.dat", contenido: "hola\u0000mundo" }]);
        expect(r.ramas).toHaveLength(0);
        expect(r.omitidos).toHaveLength(1);
        expect(r.omitidos[0].motivo).toContain("binario");
    });

    it("normaliza la ruta: usa '/' y quita '.', sin '..'", () => {
        const r = manifiestoDeCanal("principal", [{ ruta: "memory//diseno/./reglas.md", contenido: "x" }]);
        expect(r.ramas[0].rama).toBe("memory/diseno/reglas.md");
        expect(r.ramas[0].archivo).toBe("memory/diseno/reglas.md");
    });

    it("usa tipo 'memory' como el más cercano para archivos de canal", () => {
        const r = manifiestoDeCanal("principal", [archivoValido]);
        expect(r.ramas[0].tipo).toBe("memory");
    });

    it("scope es 'canal' para archivos de canal", () => {
        const r = manifiestoDeCanal("principal", [archivoValido]);
        expect(r.ramas[0].scope).toBe("canal");
    });

    it("resultado asignable a MemoryRoot (compatibilidad de tipos)", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/a.md", contenido: "a" },
            { ruta: "memory/b.md", contenido: "b" },
        ]);
        const memoryRoot: MemoryRoot = {
            id: "test",
            name: "Test",
            uri: "",
            kind: "local",
            branches: r.ramas,
        };
        expect(memoryRoot.branches).toHaveLength(2);
    });

    it("maneja canal desconocido sin romper", () => {
        const r = manifiestoDeCanal("canal-inexistente", [archivoValido]);
        expect(r.canal).toBe("canal-inexistente");
        expect(r.ramas).toHaveLength(1);
    });

    it("archivos vacíos se procesan (hash de string vacío)", () => {
        const r = manifiestoDeCanal("principal", [{ ruta: "memory/vacio.md", contenido: "" }]);
        expect(r.ramas).toHaveLength(1);
        expect(r.ramas[0].hash).toBeDefined();
    });

    it("omitidos incluye la ruta original y el motivo", () => {
        const r = manifiestoDeCanal("principal", [
            { ruta: "memory/.env", contenido: "X=1" },
            { ruta: "memory/../x.md", contenido: "y" },
        ]);
        expect(r.omitidos[0].ruta).toBe("memory/.env");
        expect(r.omitidos[1].ruta).toBe("memory/../x.md");
        expect(typeof r.omitidos[0].motivo).toBe("string");
        expect(typeof r.omitidos[1].motivo).toBe("string");
    });
});
