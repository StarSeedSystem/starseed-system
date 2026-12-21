/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { describe, it, expect } from "vitest";
import { escucharPeticion, esComandoConocido } from "@/lib/control-directo/voz";

describe("escucharPeticion - Freefall 1221", () => {
  it("quita el prefijo de ruido y devuelve la transcripción limpia", () => {
    expect(escucharPeticion("[ruido] baja un poco")).toBe("baja un poco");
  });

  it("devuelve cadena vacía para entrada nula o vacía", () => {
    expect(escucharPeticion("")).toBe("");
    expect(escucharPeticion("   ")).toBe("");
  });

  it("quita signos de puntuación al final de la transcripción", () => {
    expect(escucharPeticion("baja un poco!")).toBe("baja un poco");
  });

  it("traduce comando reconocido", () => {
    expect(esComandoConocido("baja")).toBe(true);
    expect(esComandoConocido("alta")).toBe(true);
    expect(esComandoConocido("texto desconocido")).toBe(false);
  });
});