// Servidor de IA propio como origen de modelos de Astraura (RIA1214A · BKL1214).
// Puro: sin red, sin disco ni credenciales; la lista de ids la trae quien llama.
// Contrato: architecture/recursos-ia-neurona.md §6 (puerto 4480, ruta /v1) y §7 (RIA1023D).
import { describe, expect, it } from "vitest";
import type { DestinoIA } from "@/lib/recursos-ia/enrutado";
import type { Via } from "@/lib/recursos-ia/tipos";
import {
  elegirModeloPropio,
  MAXIMO_LARGO_ID,
  MAXIMO_MODELOS_PROPIOS,
  modelosDeServidorPropio,
  PREFIJO_ID_PROPIO,
  type ModeloServidorPropio,
} from "../servidor-propio";

const destino = (parcial: Partial<DestinoIA> = {}): DestinoIA => ({
  via: "local",
  neuronaId: "mac-8",
  baseUrl: "http://127.0.0.1:4480/v1",
  motivo: "El servidor propio de IA corre en esta neurona mismo (127.0.0.1, puerto 4480).",
  ...parcial,
});

describe("modelosDeServidorPropio: cuándo hay modelos y cuándo no", () => {
  it("sin baseUrl (null o vacía) o con un esquema que no sea http(s) devuelve []", () => {
    for (const baseUrl of [null, "", "   ", "ftp://127.0.0.1:4480/v1", "httpx://127.0.0.1:4480/v1"]) {
      expect(modelosDeServidorPropio(destino({ baseUrl }), ["bitnet/b1.58-2B"]), String(baseUrl)).toEqual([]);
    }
  });

  it("con destino local: un descriptor por id con prefijo servidor-propio/, local=true y los campos del destino", () => {
    const modelos = modelosDeServidorPropio(destino(), ["bitnet/b1.58-2B", "ollama/qwen3.5:9b"]);
    expect(modelos.map((m) => m.id)).toEqual([
      `${PREFIJO_ID_PROPIO}/bitnet/b1.58-2B`,
      `${PREFIJO_ID_PROPIO}/ollama/qwen3.5:9b`,
    ]);
    expect(modelos[0]).toMatchObject({
      nombre: "bitnet/b1.58-2B",
      baseUrl: "http://127.0.0.1:4480/v1",
      neuronaId: "mac-8",
      via: "local",
      motivo: destino().motivo,
      local: true,
    });
  });

  it("malla-local también es local; internet, red-starseed y antena no lo son", () => {
    const via: Via = "malla-local";
    expect(modelosDeServidorPropio(destino({ via }), ["bitnet"])[0].local).toBe(true);
    for (const viaLejos of ["internet", "red-starseed", "antena"] as const) {
      expect(modelosDeServidorPropio(destino({ via: viaLejos }), ["bitnet"])[0].local, viaLejos).toBe(false);
    }
  });

  it("ids vacíos, repetidos o de más de 120 caracteres se descartan; los repetidos aparecen una vez", () => {
    const modelos = modelosDeServidorPropio(destino(), [
      "",
      "   ",
      "bitnet",
      "bitnet",
      "a".repeat(MAXIMO_LARGO_ID + 1),
      "ollama/qwen3.5:9b",
      "bitnet",
    ]);
    expect(modelos.map((m) => m.id)).toEqual([`${PREFIJO_ID_PROPIO}/bitnet`, `${PREFIJO_ID_PROPIO}/ollama/qwen3.5:9b`]);
  });

  it("sin ids no hay modelos; con más de 50 se recortan a los primeros 50", () => {
    expect(modelosDeServidorPropio(destino(), [])).toEqual([]);
    const sesenta = Array.from({ length: 60 }, (_, i) => `modelo-${i}`);
    const modelos = modelosDeServidorPropio(destino(), sesenta);
    expect(modelos).toHaveLength(MAXIMO_MODELOS_PROPIOS);
    expect(modelos[0]?.id).toBe(`${PREFIJO_ID_PROPIO}/modelo-0`);
    expect(modelos[49]?.id).toBe(`${PREFIJO_ID_PROPIO}/modelo-49`);
  });

  it("una neurona desconocida (neuronaId null) se conserva tal cual", () => {
    expect(modelosDeServidorPropio(destino({ neuronaId: null }), ["bitnet"])[0].neuronaId).toBeNull();
  });
});

describe("elegirModeloPropio: el preferido si está, si no el primero, o nada", () => {
  const modelos: ModeloServidorPropio[] = modelosDeServidorPropio(destino(), ["bitnet", "ollama/qwen3.5:9b"]);

  it("sin modelos devuelve null (lista vacía o llamada sin ids)", () => {
    expect(elegirModeloPropio([])).toBeNull();
    expect(elegirModeloPropio(modelosDeServidorPropio(destino(), []))).toBeNull();
  });

  it("sin preferido devuelve el primero", () => {
    expect(elegirModeloPropio(modelos)?.id).toBe(`${PREFIJO_ID_PROPIO}/bitnet`);
  });

  it("un preferido que existe manda sobre el primero; uno que no existe no rompe", () => {
    expect(elegirModeloPropio(modelos, `${PREFIJO_ID_PROPIO}/ollama/qwen3.5:9b`)?.id).toBe(
      `${PREFIJO_ID_PROPIO}/ollama/qwen3.5:9b`,
    );
    expect(elegirModeloPropio(modelos, `${PREFIJO_ID_PROPIO}/no-existe`)?.id).toBe(`${PREFIJO_ID_PROPIO}/bitnet`);
  });
});
