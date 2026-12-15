import { describe, expect, it } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";
import { MemoryRoot, MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "../propuesta-cambio";

describe("manifiestoDeCanal", () => {
    const canal = "principal";

    it("convierte archivos válidos en ramas con hash, tipo y scope", () => {
        const archivos = [
            { ruta: "nota.md", contenido: "Contenido de la nota" },
            { ruta: "sub/carpeta/archivo.txt", contenido: "Otro contenido" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.canal).toBe(canal);
        expect(resultado.ramas).toHaveLength(2);
        expect(resultado.omitidos).toHaveLength(0);

        const rama1 = resultado.ramas.find((r) => r.archivo === "nota.md")!;
        expect(rama1.rama).toBe("nota.md");
        expect(rama1.tipo).toBe("memory"); // tipo más adecuado para archivos de canal
        expect(rama1.scope).toBe("canal");
        expect(rama1.hash).toBe(sha256Texto("Contenido de la nota"));
        expect(rama1.status).toBe("ok");

        const rama2 = resultado.ramas.find((r) => r.archivo === "sub/carpeta/archivo.txt")!;
        expect(rama2.rama).toBe("sub/carpeta/archivo.txt");
        expect(rama2.hash).toBe(sha256Texto("Otro contenido"));
    });

    it("ordena las ramas por ruta de forma determinista (independiente del orden de entrada)", () => {
        const archivos = [
            { ruta: "z/ultimo.md", contenido: "z" },
            { ruta: "a/primero.md", contenido: "a" },
            { ruta: "m/medio.md", contenido: "m" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        const rutas = resultado.ramas.map((r) => r.archivo);
        expect(rutas).toEqual(["a/primero.md", "m/medio.md", "z/ultimo.md"]);
    });

    it("elimina duplicados: gana la última ocurrencia de la misma ruta", () => {
        const archivos = [
            { ruta: "dup.md", contenido: "primero" },
            { ruta: "otro.md", contenido: "otro" },
            { ruta: "dup.md", contenido: "segundo" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas).toHaveLength(2);
        const dup = resultado.ramas.find((r) => r.archivo === "dup.md")!;
        expect(dup.hash).toBe(sha256Texto("segundo"));
    });

    it("descarta archivos con nombre prohibido (.env, claves, etc.)", () => {
        const archivos = [
            { ruta: ".env", contenido: "SECRETO=123" },
            { ruta: "config/.env.local", contenido: "X=1" },
            { ruta: "claves/secret.pem", contenido: "---KEY---" },
            { ruta: "normal.md", contenido: "ok" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas).toHaveLength(1);
        expect(resultado.ramas[0].archivo).toBe("normal.md");
        expect(resultado.omitidos).toHaveLength(3);
        expect(resultado.omitidos.map((o) => o.ruta).sort()).toEqual([".env", "claves/secret.pem", "config/.env.local"]);
        expect(resultado.omitidos.every((o) => o.motivo.includes("prohibido") || o.motivo.includes("nombre"))).toBe(true);
    });

    it("descarta rutas con '..'", () => {
        const archivos = [
            { ruta: "a/../b.md", contenido: "x" },
            { ruta: "ok.md", contenido: "ok" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas).toHaveLength(1);
        expect(resultado.omitidos).toHaveLength(1);
        expect(resultado.omitidos[0].ruta).toBe("a/../b.md");
        expect(resultado.omitidos[0].motivo).toContain("..");
    });

    it("descarta contenidos mayores a 200 KB", () => {
        const grande = "x".repeat(201 * 1024); // 201 KB
        const archivos = [
            { ruta: "grande.txt", contenido: grande },
            { ruta: "pequeño.txt", contenido: "ok" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas).toHaveLength(1);
        expect(resultado.ramas[0].archivo).toBe("pequeño.txt");
        expect(resultado.omitidos).toHaveLength(1);
        expect(resultado.omitidos[0].ruta).toBe("grande.txt");
        expect(resultado.omitidos[0].motivo).toContain("200");
    });

    it("descarta archivos binarios (presencia de NUL)", () => {
        const archivos = [
            { ruta: "binario.dat", contenido: "texto\u0000binario" },
            { ruta: "texto.md", contenido: "ok" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas).toHaveLength(1);
        expect(resultado.ramas[0].archivo).toBe("texto.md");
        expect(resultado.omitidos).toHaveLength(1);
        expect(resultado.omitidos[0].ruta).toBe("binario.dat");
        expect(resultado.omitidos[0].motivo).toContain("binario");
    });

    it("mismo contenido produce mismo hash", () => {
        const archivos = [
            { ruta: "a.md", contenido: "igual" },
            { ruta: "b.md", contenido: "igual" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        expect(resultado.ramas[0].hash).toBe(resultado.ramas[1].hash);
        expect(resultado.ramas[0].hash).toBe(sha256Texto("igual"));
    });

    it("el resultado es asignable a MemoryRoot (compatibilidad de tipos)", () => {
        const archivos = [{ ruta: "test.md", contenido: "contenido" }];
        const resultado = manifiestoDeCanal(canal, archivos);

        // Esto compila solo si las ramas tienen la forma correcta de MemoryRootBranch
        const memoryRoot: MemoryRoot = {
            id: "test-root",
            name: "Test",
            uri: "canal://principal",
            kind: "local",
            branches: resultado.ramas,
        };
        expect(memoryRoot.branches).toHaveLength(1);
        expect(BRANCH_TIPOS.includes(memoryRoot.branches[0].tipo)).toBe(true);
    });

    it("normaliza la ruta (barra simple, sin .., sin segmentos vacíos)", () => {
        const archivos = [
            { ruta: "a//b/./c.md", contenido: "x" },
            { ruta: "normal.md", contenido: "y" },
        ];
        const resultado = manifiestoDeCanal(canal, archivos);

        // La normalización debe quitar // y /./
        const rama = resultado.ramas.find((r) => r.archivo.includes("a/b/c.md"))!;
        expect(rama.archivo).toBe("a/b/c.md");
        expect(rama.rama).toBe("a/b/c.md");
    });

    it("maneja array vacío", () => {
        const resultado = manifiestoDeCanal(canal, []);
        expect(resultado.canal).toBe(canal);
        expect(resultado.ramas).toHaveLength(0);
        expect(resultado.omitidos).toHaveLength(0);
    });
});

describe("manifiestoDeCanal - edge cases", () => {
    it("archivo en raíz con nombre simple", () => {
        const resultado = manifiestoDeCanal("general", [{ ruta: "README.md", contenido: "# Título" }]);
        expect(resultado.ramas[0].rama).toBe("README.md");
        expect(resultado.ramas[0].archivo).toBe("README.md");
    });

    it("ruta con espacios y caracteres especiales válidos", () => {
        const archivos = [{ ruta: "carpeta con espacios/archivo (1).md", contenido: "x" }];
        const resultado = manifiestoDeCanal("principal", archivos);
        expect(resultado.ramas).toHaveLength(1);
        expect(resultado.ramas[0].archivo).toBe("carpeta con espacios/archivo (1).md");
    });

    it("scope siempre es 'canal' para archivos de canal", () => {
        const resultado = manifiestoDeCanal("audiovisual", [{ ruta: "x.md", contenido: "y" }]);
        expect(resultado.ramas[0].scope).toBe("canal");
    });

    it("tipo siempre es uno de BRANCH_TIPOS válidos", () => {
        const resultado = manifiestoDeCanal("contactos", [{ ruta: "x.md", contenido: "y" }]);
        expect(BRANCH_TIPOS.includes(resultado.ramas[0].tipo)).toBe(true);
    });
});