import { describe, it, expect } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";
import type { MemoryRootBranch } from "@/lib/memorias/memory-root";
import type { MemoryRoot } from "@/lib/memorias/memory-root";

// Rutas válidas para el canal "general" según RAICES_POR_CANAL
const archivosBase = [
  { ruta: "scripts/puente/archivo1.ts", contenido: "# Contenido 1" },
  { ruta: "src/components/mando/archivo2.tsx", contenido: "Contenido 2" },
  { ruta: "architecture/archivo3.md", contenido: "Contenido 3" },
];

describe("manifiestoDeCanal", () => {
  it("convierte archivos de canal en ramas de MemoryRoot", () => {
    const resultado = manifiestoDeCanal("general", archivosBase);

    expect(resultado.canal).toBe("general");
    expect(resultado.ramas.length).toBe(3);
    expect(resultado.omitidos.length).toBe(0);

    const ramas = resultado.ramas as MemoryRootBranch[];
    expect(ramas[0].rama).toBe("architecture/archivo3.md");
    expect(ramas[0].tipo).toBe("memory");
    expect(ramas[0].archivo).toBe("architecture/archivo3.md");
    expect(ramas[0].scope).toBe("canal");
    expect(ramas[0].hash).toBeDefined();
    expect(ramas[0].status).toBe("ok");
  });

  it("calcula hash SHA-256 correcto y determinista", () => {
    const archivos = [{ ruta: "scripts/puente/test.ts", contenido: "hola mundo" }];
    const r1 = manifiestoDeCanal("general", archivos);
    const r2 = manifiestoDeCanal("general", archivos);

    expect(r1.ramas[0].hash).toBe(r2.ramas[0].hash);
    expect(r1.ramas[0].hash).toHaveLength(64);
  });

  it("ordena ramas determinísticamente por ruta", () => {
    const archivosDesordenados = [
      { ruta: "src/components/mando/z/ultimo.ts", contenido: "z" },
      { ruta: "architecture/a/primero.md", contenido: "a" },
      { ruta: "scripts/puente/m/medio.ts", contenido: "m" },
    ];
    const resultado = manifiestoDeCanal("general", archivosDesordenados);

    const rutas = resultado.ramas.map((r) => r.rama);
    expect(rutas).toEqual([
      "architecture/a/primero.md",
      "scripts/puente/m/medio.ts",
      "src/components/mando/z/ultimo.ts",
    ]);
  });

  it("elimina duplicados: gana la última ocurrencia", () => {
    const archivosConDuplicados = [
      { ruta: "scripts/puente/dup.ts", contenido: "primero" },
      { ruta: "scripts/puente/dup.ts", contenido: "segundo" },
      { ruta: "architecture/otro.md", contenido: "otro" },
    ];
    const resultado = manifiestoDeCanal("general", archivosConDuplicados);

    expect(resultado.ramas.length).toBe(2);
    const dup = resultado.ramas.find((r) => r.rama === "scripts/puente/dup.ts");
    expect(dup?.hash).toBeDefined();
    // El hash debe corresponder a "segundo"
    const hashEsperado = require("crypto").createHash("sha256").update("segundo", "utf8").digest("hex");
    expect(dup?.hash).toBe(hashEsperado);
  });

  it("omite archivos con nombre prohibido (.env)", () => {
    const archivos = [
      { ruta: "scripts/puente/.env", contenido: "SECRETO=123" },
      { ruta: "architecture/normal.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("scripts/puente/.env");
    expect(resultado.omitidos[0].motivo).toContain("prohibido");
  });

  it("omite rutas con '..'", () => {
    const archivos = [
      { ruta: "scripts/puente/../fuera.ts", contenido: "fuera" },
      { ruta: "architecture/ok.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("scripts/puente/../fuera.ts");
    expect(resultado.omitidos[0].motivo).toContain("..");
  });

  it("omite contenido mayor a 200 KB", () => {
    const grande = "x".repeat(201 * 1024);
    const archivos = [
      { ruta: "scripts/puente/grande.ts", contenido: grande },
      { ruta: "architecture/pequeño.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("scripts/puente/grande.ts");
    expect(resultado.omitidos[0].motivo).toContain("200");
  });

  it("omite archivos binarios (con NUL)", () => {
    const archivos = [
      { ruta: "scripts/puente/binario.dat", contenido: "texto\u0000binario" },
      { ruta: "architecture/texto.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(1);
    expect(resultado.omitidos.length).toBe(1);
    expect(resultado.omitidos[0].ruta).toBe("scripts/puente/binario.dat");
    expect(resultado.omitidos[0].motivo).toContain("binario");
  });

  it("normaliza rutas con barras y sin '..'", () => {
    const archivos = [
      { ruta: "scripts/puente//doble//barra.ts", contenido: "ok" },
      { ruta: "architecture/./punto.md", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);

    expect(resultado.ramas.length).toBe(2);
    expect(resultado.ramas[0].rama).toBe("architecture/punto.md");
    expect(resultado.ramas[1].rama).toBe("scripts/puente/doble/barra.ts");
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
    const resultado = manifiestoDeCanal("audiovisual", [
      { ruta: "memory/diseno/archivo.md", contenido: "ok" },
    ]);

    for (const rama of resultado.ramas) {
      expect(rama.scope).toBe("canal");
    }
  });
});