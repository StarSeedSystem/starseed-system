import { describe, it, expect } from "vitest";
import { informeRonda, type ResultadoPrueba } from "../informe-ronda";

describe("informeRonda", () => {
  it("devuelve tabla y frase cuando todo está bien", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac", destino: "teléfono", estado: "bien" },
      { origen: "A1", destino: "tableta", estado: "bien", via: "Wi-Fi" },
    ];
    const out = informeRonda("0.5.1-prueba.86", resultados);
    expect(out).toContain("| Desde | Hacia | Resultado | Por dónde |");
    expect(out).toContain("| Mac | teléfono | bien |  |");
    expect(out).toContain("| A1 | tableta | bien | Wi-Fi |");
    expect(out).toContain("2 de 2 bien con la 0.5.1-prueba.86.");
  });

  it("devuelve tabla y frase con fallos mezclados", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac", destino: "teléfono", estado: "bien" },
      { origen: "A1", destino: "tableta", estado: "mal" },
      { origen: "servidor", destino: "cliente", estado: "bien", via: "cable" },
    ];
    const out = informeRonda("1.0.0", resultados);
    expect(out).toContain("| Mac | teléfono | bien |  |");
    expect(out).toContain("| A1 | tableta | mal |  |");
    expect(out).toContain("| servidor | cliente | bien | cable |");
    expect(out).toContain("2 de 3 bien; fallan A1 → tableta.");
  });

  it("incluye sin-veredicto en la cuenta y en la frase", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac", destino: "teléfono", estado: "bien" },
      { origen: "A1", destino: "tableta", estado: "sin-veredicto" },
    ];
    const out = informeRonda("0.9.0", resultados);
    expect(out).toContain("| A1 | tableta | sin-veredicto |  |");
    expect(out).toContain("1 de 2 bien; 1 sin veredicto.");
  });

  it("lista vacía devuelve frase sin tabla", () => {
    const out = informeRonda("0.1.0", []);
    expect(out).toBe("No hubo pruebas en la 0.1.0.");
  });

  it("escapa el carácter | en los nombres", () => {
    const resultados: ResultadoPrueba[] = [
      { origen: "Mac | Pro", destino: "teléfono", estado: "bien" },
      { origen: "A1", destino: "tableta | nueva", estado: "mal", via: "Wi-Fi | 5GHz" },
    ];
    const out = informeRonda("0.2.0", resultados);
    expect(out).toContain("Mac \\| Pro");
    expect(out).toContain("tableta \\| nueva");
    expect(out).toContain("Wi-Fi \\| 5GHz");
  });
});