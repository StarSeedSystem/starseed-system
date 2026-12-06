import { describe, it, expect } from "vitest";
import { informeRonda, ResultadoPrueba } from "./informe-ronda";

describe("informeRonda", () => {
  it("devuelve frase con 'no hubo pruebas' con lista vacía", () => {
    const r = informeRonda("0.5.1-prueba.86", []);
    expect(r).toBe("No hubo pruebas para la 0.5.1-prueba.86.");
  });

  it("genera tabla y frase con todos bien", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac", destino: "teléfono", estado: "bien", via: "bluetooth" },
      { origen: "A1", destino: "tableta", estado: "bien", via: "wifi" },
    ];
    const r = informeRonda("0.5.1-prueba.86", resultados);
    expect(r).toContain("Desde | Hacia | Resultado | Por dónde");
    expect(r).toContain("Mac | teléfono | bien | bluetooth");
    expect(r).toContain("A1 | tableta | bien | wifi");
    expect(r).toMatch(/2 de 2 bien con la 0\.5\.1-prueba\.86\./);
  });

  it("indica fallos con destinos especificados", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac", destino: "teléfono", estado: "bien" },
      { origen: "A1", destino: "tableta", estado: "mal" },
      { origen: "Servidor", destino: "cliente", estado: "mal" },
    ];
    const r = informeRonda("0.5.1-prueba.86", resultados);
    expect(r).toContain("A1 | tableta | mal");
    expect(r).toContain("Servidor | cliente | mal");
    expect(r).toMatch(/1 de 3 bien; fallan A1 → tableta y Servidor → cliente\./);
  });

  it("incluye sin-veredicto cuando corresponde", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Node1", destino: "Node2", estado: "sin-veredicto" },
      { origen: "Node3", destino: "Node4", estado: "bien" },
    ];
    const r = informeRonda("v1.0.0", resultados);
    expect(r).toContain("Node1 | Node2 | sin-veredicto |");
    expect(r).toMatch(/1 de 2 bien con la v1\.0\.0\./);
  });

  it("escapa el carácter | en los nombres", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac|PC", destino: "teléfono|cel", estado: "bien" },
    ];
    const r = informeRonda("test", resultados);
    expect(r).toContain("Mac\\|PC | teléfono\\|cel | bien |");
  });
});