import { describe, expect, it } from "vitest";
import type { DestinoIA } from "@/lib/recursos-ia/enrutado";
import { elegirModeloPropio, modelosDeServidorPropio } from "../servidor-propio";

describe("modelosDeServidorPropio", () => {
  it("con baseUrl null devuelve []", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: null,
      motivo: "prueba",
    };
    expect(modelosDeServidorPropio(destino, ["model-1"])).toEqual([]);
  });

  it("con baseUrl vacío devuelve []", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "",
      motivo: "prueba",
    };
    expect(modelosDeServidorPropio(destino, ["model-1"])).toEqual([]);
  });

  it("con baseUrl con esquema ftp: devuelve []", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "ftp://example.com/v1",
      motivo: "prueba",
    };
    expect(modelosDeServidorPropio(destino, ["model-1"])).toEqual([]);
  });

  it("con destino local devuelve descriptores con local=true y prefijo servidor-propio/", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "http://127.0.0.1:4480/v1",
      motivo: "servidor propio",
    };
    const result = modelosDeServidorPropio(destino, ["gpt-4", "claude-3"]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: "servidor-propio/gpt-4",
      nombre: "gpt-4",
      baseUrl: "http://127.0.0.1:4480/v1",
      neuronaId: "neuron-1",
      via: "local",
      local: true,
    });
    expect(result[0].motivo).toBe("servidor propio");
    expect(result[1]).toMatchObject({
      id: "servidor-propio/claude-3",
      nombre: "claude-3",
      via: "local",
      local: true,
    });
  });

  it("con malla-local devuelve descriptores con local=true", () => {
    const destino: DestinoIA = {
      via: "malla-local",
      neuronaId: "neuron-2",
      baseUrl: "http://192.168.1.100:4480/v1",
      motivo: "por malla local",
    };
    const result = modelosDeServidorPropio(destino, ["model-a"]);
    expect(result).toHaveLength(1);
    expect(result[0].via).toBe("malla-local");
    expect(result[0].local).toBe(true);
  });

  it("ids repetidos aparecen una sola vez", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "http://127.0.0.1:4480/v1",
      motivo: "prueba",
    };
    const result = modelosDeServidorPropio(destino, ["gpt-4", "gpt-4", "claude-3"]);
    expect(result).toHaveLength(2);
    const ids = result.map((m) => m.id);
    expect(ids).toContain("servidor-propio/gpt-4");
    expect(ids.filter((id) => id === "servidor-propio/gpt-4")).toHaveLength(1);
  });

  it("ids de más de 120 caracteres se descartan", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "http://127.0.0.1:4480/v1",
      motivo: "prueba",
    };
    const largoId = "a".repeat(121);
    const result = modelosDeServidorPropio(destino, ["gpt-4", largoId, "claude-3"]);
    expect(result).toHaveLength(2);
    expect(result.map((m) => m.id)).not.toContain(`servidor-propio/${largoId}`);
  });

  it("máximo 50 modelos se recortan", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "http://127.0.0.1:4480/v1",
      motivo: "prueba",
    };
    const ids = Array.from({ length: 60 }, (_, i) => `model-${i}`);
    const result = modelosDeServidorPropio(destino, ids);
    expect(result).toHaveLength(50);
  });

  it("ids vacíos devuelve []", () => {
    const destino: DestinoIA = {
      via: "local",
      neuronaId: "neuron-1",
      baseUrl: "http://127.0.0.1:4480/v1",
      motivo: "prueba",
    };
    expect(modelosDeServidorPropio(destino, [])).toEqual([]);
  });

  it("con via internet no es local", () => {
    const destino: DestinoIA = {
      via: "internet",
      neuronaId: "neuron-1",
      baseUrl: "http://example.com:8080/v1",
      motivo: "servidor remoto",
    };
    const result = modelosDeServidorPropio(destino, ["model-1"]);
    expect(result).toHaveLength(1);
    expect(result[0].local).toBe(false);
    expect(result[0].via).toBe("internet");
  });
});

describe("elegirModeloPropio", () => {
  const modelos = [
    { id: "servidor-propio/gpt-4", nombre: "GPT-4", baseUrl: "http://example.com/v1", neuronaId: "n1", via: "local" as const, motivo: "", local: true },
    { id: "servidor-propio/claude-3", nombre: "Claude-3", baseUrl: "http://example.com/v1", neuronaId: "n1", via: "local" as const, motivo: "", local: true },
  ];

  it("devuelve el preferido si existe", () => {
    const result = elegirModeloPropio(modelos, "servidor-propio/gpt-4");
    expect(result?.id).toBe("servidor-propio/gpt-4");
  });

  it("devuelve el primero si el preferido no existe", () => {
    const result = elegirModeloPropio(modelos, "servidor-propio/nonexistent");
    expect(result?.id).toBe("servidor-propio/gpt-4");
  });

  it("devuelve null si la lista está vacía", () => {
    const result = elegirModeloPropio([], "servidor-propio/gpt-4");
    expect(result).toBeNull();
  });

  it("devuelve null si no hay preferido ni modelos", () => {
    const result = elegirModeloPropio([], undefined);
    expect(result).toBeNull();
  });
});