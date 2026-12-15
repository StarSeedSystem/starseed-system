import { describe, it, expect } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";
import type { MemoryRootBranch } from "@/lib/memorias/memory-root";
import type { MemoryRoot } from "@/lib/memorias/memory-root";

describe("manifiestoDeCanal", () => {
  const archivosBase = [
    { ruta: "canal/archivo1.md", contenido: "# Contenido 1" },
    { ruta: "canal/archivo2.txt", contenido: "Contenido 2" },
    { ruta: "canal/sub/archivo3.md", contenido: "Contenido 3" },
  ];

  it("convierte archivos de canal en ramas de MemoryRoot", () => {
    const resultado = manifiestoDeCanal("general", archivosBase);

    expect(resultado.canal).toBe("general");
    expect(resultado.ramas.length).toBe(3);
    expect(resultado.omitidos.length).toBe(0);

    const ramas = resultado.ramas as MemoryRootBranch[];
    expect(ramas[0].rama).toBe("canal/archivo1.md");
    expect(ramas[0].tipo).toBe("memory");
    expect(ramas[0].archivo).toBe("canal/archivo1.md");
    expect(ramas[0].scope).toBe("canal");
    expect(ramas[0].hash).toBeDefined();
    expect(ramas[0].status).toBe("ok");
  });

  it("calcula hash SHA-256 correcto y determinista", () => {
    const archivos = [{ ruta: "test.md", contenido: "hola mundo" }];
    const r1 = manifiestoDeCanal("general", archivos);
    const r2 = manifiestoDeCanal("general", archivos);

    expect(r1.ramas[0].hash).toBe(r2.ramas[0].hash);
    expect(r1.ramas[0].hash).toHaveLength(64);
  });

  it("ordena ramas determinísticamente por ruta", () => {
    const archivosDesordenados = [
      { ruta: "z/ultimo.md", contenido: "z" },
      { ruta: "a/primero.md", contenido: "a" },
      { ruta: "m/medio.md", contenido: "m" },
    ];
    const resultado = manifiestoDeCanal("general", archivosDesordenados);

    const rutas = resultado.ramas.map((r) => r.rama);
    expect(rutas).toEqual(["a/primero.md", "m/medio.md", "z/ultimo.md"]);
  });

  it("elimina duplicados: gana la última ocurrencia", () => {
    const archivosConDuplicados = [
      { ruta: "dup.md", contenido: "primero" },
      { ruta: "dup.md", contenido: "segundo" },
      { ruta: "otro.md", contenido: "otro" },
    ];
    const resultado = manifiestoDeCanal("general", archivosConDuplicados);

    expect(resultado.ramas.length).toBe(2);
    const dup = resultado.ramas.find((r) => r.rama === "dup.md");
    expect(dup?.hash).toBeDefined();
    // El hash debe corresponder a "segundo"
    const hashEsperado = require("crypto").createHash("sha256").update("segundo", "utf8").digest("hex");
    expect(dup?.hash).toBe(hashEsperado);
  });

  it("omite archivos con nombre prohibido (.env)", () => {
    const archivos = [
      { ruta: "canal/.env", contenido: "SECRETO=123" },
      { ruta: "canal/normal.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("canal/.env");
    expect(resultado.omitidos[0].motivo).toContain("prohibido");
  });

  it("omite rutas con '..'", () => {
    const archivos = [
      { ruta: "canal/../fuera.md", contenido: "fuera" },
      { ruta: "canal/ok.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("canal/../fuera.md");
    expect(resultado.omitidos[0].motivo).toContain("..");
  });

  it("omite contenido mayor a 200 KB", () => {
    const grande = "x".repeat(201 * 1024);
    const archivos = [
      { ruta: "canal/grande.md", contenido: grande },
      { ruta: "canal/pequeño.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("canal/grande.md");
    expect(resultado.omitidos[0].motivo).toContain("200");
  });

  it("omite archivos binarios (con NUL)", () => {
    const archivos = [
      { ruta: "canal/binario.dat", contenido: "texto\u0000binario" },
      { ruta: "canal/texto.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("canal/binario.dat");
    expect(resultado.omitidos[0].motivo).toContain("binario");
  });

  it("normaliza rutas con barras y sin '..'", () => {
    const archivos = [
      { ruta: "canal//doble//barra.md", contenido: "ok" },
      { ruta: "canal/./punto.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(2);
    expect(resultado.ramas[0].rama).toBe("canal/doble/barra.md");
    expect(resultado.ramas[1].rama).toBe("canal/punto.md");
  });

  it("resultado es asignable a MemoryRoot (compatibilidad de tipos)", () => {
    const resultado = manifiestoDeCanal("general", archivosBase);

    const memoryRoot: MemoryRoot = {
      id: "test-canal",
      name: "Canal de prueba",
      uri: "canal",
      kind: "local",
      branches: resultado.ramas,
      lastSync: new Date().toISOString(),
    };

    expect(memoryRoot.branches.length).toBe(3);
    expect(memoryRoot.branches[0].tipo).toBe("memory");
  });

  it("maneja array vacío", () => {
    const resultado = manifiestoDeCanal("general", []);

    expect(resultado.canal).toBe("general");
    expect(resultado.ramas.length).toBe(0);
    expect(resultado.omitidos.length).toBe(0);
  });

  it("usa scope 'canal' para todas las ramas", () => {
    const resultado = manifiestoDeCanal("audiovisual", archivosBase);

    for (const rama of resultado.ramas) {
      expect(rama.scope).toBe("canal");
    }
  });
});