import { describe, it, expect } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";
import type { MemoryRoot, MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS } from "@/lib/memory-sync/manifest";

describe("manifiestoDeCanal", () => {
  it("convierte archivos de canal en ramas de MemoryRoot", () => {
    const archivos = [
      { ruta: "nota.md", contenido: "# Nota\nContenido" },
      { ruta: "config.json", contenido: '{"clave": "valor"}' },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.canal).toBe("general");
    expect(resultado.ramas).toHaveLength(2);
    expect(resultado.omitidos).toHaveLength(0);

    const rama1 = resultado.ramas.find((r) => r.archivo === "nota.md");
    const rama2 = resultado.ramas.find((r) => r.archivo === "config.json");

    expect(rama1).toBeDefined();
    expect(rama2).toBeDefined();
    expect(rama1!.rama).toBe("nota.md");
    expect(rama2!.rama).toBe("config.json");
    expect(BRANCH_TIPOS).toContain(rama1!.tipo);
    expect(BRANCH_TIPOS).toContain(rama2!.tipo);
    expect(rama1!.hash).toBeDefined();
    expect(rama2!.hash).toBeDefined();
    expect(rama1!.scope).toBe("general");
    expect(rama2!.scope).toBe("general");
  });

  it("ordena las ramas de forma determinista por ruta", () => {
    const archivos = [
      { ruta: "zebra.md", contenido: "z" },
      { ruta: "alpha.md", contenido: "a" },
      { ruta: "beta.md", contenido: "b" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    const rutas = resultado.ramas.map((r) => r.archivo);
    expect(rutas).toEqual(["alpha.md", "beta.md", "zebra.md"]);
  });

  it("elimina duplicados: gana la última ocurrencia", () => {
    const archivos = [
      { ruta: "dup.md", contenido: "primero" },
      { ruta: "dup.md", contenido: "segundo" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.ramas[0].hash).toBeDefined();
    // El hash debe corresponder a "segundo"
    const crypto = require("node:crypto");
    const hashEsperado = crypto.createHash("sha256").update("segundo").digest("hex");
    expect(resultado.ramas[0].hash).toBe(hashEsperado);
  });

  it("omite archivos .env", () => {
    const archivos = [
      { ruta: ".env", contenido: "SECRETO=123" },
      { ruta: "normal.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.ramas[0].archivo).toBe("normal.md");
    expect(resultado.omitidos).toHaveLength(1);
    expect(resultado.omitidos[0].ruta).toBe(".env");
    expect(resultado.omitidos[0].motivo).toContain("prohibido");
  });

  it("omite rutas con '..'", () => {
    const archivos = [
      { ruta: "sub/../fuera.md", contenido: "mal" },
      { ruta: "ok.md", contenido: "bien" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.omitidos).toHaveLength(1);
    expect(resultado.omitidos[0].motivo).toContain("..");
  });

  it("omite contenidos mayores a 200 KB", () => {
    const grande = "x".repeat(201 * 1024);
    const archivos = [
      { ruta: "grande.txt", contenido: grande },
      { ruta: "pequeño.txt", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.omitidos).toHaveLength(1);
    expect(resultado.omitidos[0].motivo).toContain("200 KB");
  });

  it("omite archivos binarios (con NUL)", () => {
    const archivos = [
      { ruta: "binario.dat", contenido: "texto\u0000binario" },
      { ruta: "texto.txt", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.omitidos).toHaveLength(1);
    expect(resultado.omitidos[0].motivo).toContain("binario");
  });

  it("mismo contenido produce mismo hash", () => {
    const archivos = [
      { ruta: "a.md", contenido: "igual" },
      { ruta: "b.md", contenido: "igual" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas[0].hash).toBe(resultado.ramas[1].hash);
  });

  it("el resultado es asignable a MemoryRoot (compatibilidad de tipos)", () => {
    const archivos = [{ ruta: "test.md", contenido: "contenido" }];
    const resultado = manifiestoDeCanal("general", archivos);

    const memoryRoot: MemoryRoot = {
      id: "test-root",
      name: "Test",
      uri: "",
      kind: "local",
      branches: resultado.ramas,
      lastSync: new Date().toISOString(),
    };

    expect(memoryRoot.branches).toHaveLength(1);
    expect(memoryRoot.branches[0].rama).toBe("test.md");
    expect(memoryRoot.branches[0].tipo).toBeDefined();
    expect(memoryRoot.branches[0].archivo).toBe("test.md");
    expect(memoryRoot.branches[0].scope).toBe("general");
    expect(memoryRoot.branches[0].hash).toBeDefined();
  });

  it("usa 'memory' como tipo por defecto para archivos de canal", () => {
    const archivos = [{ ruta: "cualquiera.txt", contenido: "contenido" }];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas[0].tipo).toBe("memory");
  });

  it("normaliza la ruta con '/' y sin '..'", () => {
    const archivos = [{ ruta: "carpeta\\sub\\archivo.md", contenido: "test" }];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas[0].rama).toBe("carpeta/sub/archivo.md");
    expect(resultado.ramas[0].archivo).toBe("carpeta/sub/archivo.md");
  });

  it("maneja array vacío", () => {
    const resultado = manifiestoDeCanal("general", []);

    expect(resultado.canal).toBe("general");
    expect(resultado.ramas).toHaveLength(0);
    expect(resultado.omitidos).toHaveLength(0);
  });
});