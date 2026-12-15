import { describe, it, expect } from "vitest";
import { manifiestoDeCanal } from "../manifiesto-canal";

describe("manifiestoDeCanal", () => {
  it("debe generar un manifiesto válido para archivos simples", () => {
    const archivos = [
      { ruta: "docs/nota.md", contenido: "hola" },
      { ruta: "src/main.ts", contenido: "console.log('test')" },
    ];
    const resultado = manifiestoDeCanal("principal", archivos);
    
    expect(resultado.ramas).toHaveLength(2);
    expect(resultado.ramas[0].rama).toBe("docs/nota.md");
    expect(resultado.ramas[1].rama).toBe("src/main.ts");
    expect(resultado.ramas[0].hash).toBeDefined();
  });

  it("debe omitir archivos prohibidos", () => {
    const archivos = [
      { ruta: ".env", contenido: "SECRET=123" },
      { ruta: "src/main.ts", contenido: "ok" },
    ];
    const resultado = manifiestoDeCanal("general", archivos);
    
    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.omitidos).toHaveLength(1);
    expect(resultado.omitidos[0].motivo).toBe("Nombre prohibido");
  });

  it("debe manejar duplicados eligiendo la última ruta", () => {
    const archivos = [
      { ruta: "a.md", contenido: "v1" },
      { ruta: "a.md", contenido: "v2" },
    ];
    const resultado = manifiestoDeCanal("audiovisual", archivos);
    
    expect(resultado.ramas).toHaveLength(1);
    expect(resultado.ramas[0].hash).not.toBeUndefined();
    // V2 hash for 'v2'
    expect(resultado.ramas[0].hash).toBe("fb04dcb6970e4c3d1873de51fd5a50d7bb46b3383113602665c350ec40b5f990");
  });
});
