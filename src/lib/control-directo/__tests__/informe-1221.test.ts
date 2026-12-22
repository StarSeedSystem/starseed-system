import { describe, it, expect } from "vitest";
import { informeDiagnostico } from "../informe";

describe("informeDiagnostico", () => {
  it("el informe de un estado falso contiene BitNet y su latencia", () => {
    const datos = {
      version: "1.2.3",
      plataforma: "macOS",
      capas: [
        { nombre: "BitNet", url: "http://localhost:8790", latenciaMs: 24 },
        { nombre: "Needle WASM", url: "http://localhost:4470", latenciaMs: 12 },
      ],
      permisos: [
        { tipo: "red", concedido: false },
        { tipo: "micrófono", concedido: true },
      ],
      ajustes: {
        modo: "ensayo",
        politicaPorCapa: { BitNet: true, Needle: false },
        soloLocal: true,
      },
    };

    const resultado = informeDiagnostico(datos);
    expect(resultado).contains("BitNet");
    expect(resultado).contains("24 ms");
  });

  it("si los datos traen una petición o una cadena con forma de clave, no aparecen", () => {
    const datos = {
      version: "1.2.3",
      plataforma: "Linux",
      capas: [
        { nombre: "BitNet", url: "http://localhost:8790", latenciaMs: 30 },
      ],
      peticiones: [
        { metodo: "GET", url: "http://example.com/api/secret" },
      ],
      claves: [
        "OPENROUTER_API_KEY=sk-or-abcdefghijklmnopqrstuvwxyz123456",
        "token: abcDEF123",
      ],
    };

    const resultado = informeDiagnostico(datos);

    expect(resultado).not.contains("http://example.com/api/secret");
    expect(resultado).not.contains("OPENROUTER_API_KEY");
    expect(resultado).not.contains("token: abcDEF123");
  });

  it("el informe es estable (mismo estado → mismo texto)", () => {
    const estado = {
      version: "2.0.0",
      plataforma: "Windows",
      capas: [
        { nombre: "Laya", url: "http://localhost:4470", latenciaMs: 15 },
      ],
      permisos: [
        { tipo: "red", concedido: true },
      ],
      ajustes: {
        modo: "conducir",
        soloLocal: false,
      },
    };

    const primera = informeDiagnostico(estado);
    const segunda = informeDiagnostico(estado);

    expect(primera).toBe(segunda);
  });
});