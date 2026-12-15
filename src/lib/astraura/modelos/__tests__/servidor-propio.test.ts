import { describe, it, expect } from "vitest";
import { modelosDeServidorPropio, elegirModeloPropio } from "../servidor-propio";
import type { DestinoIA } from "../../../recursos-ia/enrutado";
import { Via } from "../../../recursos-ia/tipos";

describe("modelosDeServidorPropio", () => {
  it("devuelve [] cuando baseUrl es null", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: null, motivo: "test" };
    expect(modelosDeServidorPropio(destino, ["m1"])).toEqual([]);
  });

  it("devuelve [] cuando baseUrl está vacío", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "", motivo: "test" };
    expect(modelosDeServidorPropio(destino, ["m1"])).toEqual([]);
  });

  it("devuelve [] cuando baseUrl tiene esquema ftp", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "ftp://ejemplo.com", motivo: "test" };
    expect(modelosDeServidorPropio(destino, ["m1"])).toEqual([]);
  });

  it("devuelve local=false para vía malla-local", () => {
    const destino: DestinoIA = { via: "malla-local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["m1"]);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].local).toBe(true);
  });

  it("devuelve local=false para vía internet o red-starseed", () => {
    const destino: DestinoIA = { via: "internet", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["m1"]);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].local).toBe(false);
  });

  it("devuelve descriptores con local=true y prefijo servidor-propio al destino local", () => {
    const destino: DestinoIA = { via: "local", neuronaId: "a1", baseUrl: "http://127.0.0.1:4480/v1", motivo: "Servidor local" };
    const resultado = modelosDeServidorPropio(destino, ["m1"]);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("servidor-propio/m1");
    expect(resultado[0].local).toBe(true);
  });

  it("usa el neuronaId cuando está disponible", () => {
    const destino: DestinoIA = { via: "local", neuronaId: "a1", baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["m1"]);
    expect(resultado[0].neuronaId).toBe("a1");
  });

  it("usa el id cuando neuronaId no está disponible", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["m1"]);
    expect(resultado[0].neuronaId).toBe("m1");
  });

  it("descarta ids vacíos", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["", "m1", ""]);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("servidor-propio/m1");
  });

  it("descarta ids con más de 120 caracteres", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const idLargo = "a".repeat(130);
    const resultado = modelosDeServidorPropio(destino, ["m1", idLargo]);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("servidor-propio/m1");
  });

  it("elimina ids repetidos", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const resultado = modelosDeServidorPropio(destino, ["m1", "m1", "m2", "m1"]);
    expect(resultado).toHaveLength(2);
    const ids = resultado.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("limita a máximo 50 resultados", () => {
    const destino: DestinoIA = { via: "local", neuronaId: null, baseUrl: "http://127.0.0.1:4480/v1", motivo: "test" };
    const ids: string[] = [];
    for (let i = 0; i < 70; i++) {
      ids.push(`id-${i}`);
    }
    const resultado = modelosDeServidorPropio(destino, ids);
    expect(resultado).toHaveLength(50);
  });
});

describe("elegirModeloPropio", () => {
  it("devuelve null cuando no hay modelos", () => {
    expect(elegirModeloPropio([])).toBe(null);
    expect(elegirModeloPropio([], "preferido")).toBe(null);
  });

  it("devuelve el modelo preferido si existe", () => {
    const modelos = [
      { id: "m1", nombre: "Modelo 1", baseUrl: "http://1.example.com", neuronaId: "a1", via: "local" as Via, motivo: "test", local: true },
      { id: "m2", nombre: "Modelo 2", baseUrl: "http://2.example.com", neuronaId: "a2", via: "local" as Via, motivo: "test", local: true },
    ];
    const resultado = elegirModeloPropio(modelos, "m2");
    expect(resultado).not.toBe(null);
    expect(resultado?.id).toBe("m2");
  });

  it("devuelve el primero si no hay preferido", () => {
    const modelos = [
      { id: "m1", nombre: "Modelo 1", baseUrl: "http://1.example.com", neuronaId: "a1", via: "local" as Via, motivo: "test", local: true },
      { id: "m2", nombre: "Modelo 2", baseUrl: "http://2.example.com", neuronaId: "a2", via: "local" as Via, motivo: "test", local: true },
    ];
    const resultado = elegirModeloPropio(modelos);
    expect(resultado).not.toBe(null);
    expect(resultado?.id).toBe("m1");
  });

  it("devuelve null si el preferido no existe en la lista", () => {
    const modelos = [
      { id: "m1", nombre: "Modelo 1", baseUrl: "http://1.example.com", neuronaId: "a1", via: "local" as Via, motivo: "test", local: true },
    ];
    const resultado = elegirModeloPropio(modelos, "m2");
    expect(resultado).not.toBe(null);
    expect(resultado?.id).toBe("m1");
  });
});