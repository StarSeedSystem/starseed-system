// @vitest-environment jsdom
/**
 * FPV1221H · URLs base de los servidores locales, por neurona (FF-PRV-04, FF-CFG-27).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): la regla de
 * `check_base_url` (solo https o esta máquina) y la sección `[base_urls]` de su configuración.
 * Los casos son los de la tarea y propios: no se copió ningún vector de sus pruebas.
 */
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControlDirectoSection } from "@/components/astraura/control-directo-section";
import { isSyncedKey } from "@/lib/sync/realtime-sync";
import * as P from "../perfil";
import { VENDEDORES, resolverEspec, urlBaseValida } from "../planificador";

const VACIAS = { ollama: "", lmstudio: "", vllm: "", bitnet: "", laya: "" };
const leer = () => P.leerUrlsBase(urlBaseValida);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("validación", () => {
  it("rechaza http de otra máquina; acepta esta máquina y https", () => {
    expect(P.revisarUrlBase("http://192.168.1.5:11434", urlBaseValida).ok).toBe(false);
    expect(P.revisarUrlBase("http://127.0.0.1:11434", urlBaseValida)).toEqual({ ok: true, url: "http://127.0.0.1:11434/v1" });
    expect(P.revisarUrlBase("https://ollama.ejemplo", urlBaseValida)).toEqual({ ok: true, url: "https://ollama.ejemplo/v1" });
  });

  it("vacío es «por defecto»; una ruta propia se respeta sin la barra final", () => {
    expect(P.revisarUrlBase("  ", urlBaseValida)).toEqual({ ok: true, url: "" });
    expect(P.revisarUrlBase(" http://localhost:9000/api/v1/ ", urlBaseValida)).toEqual({ ok: true, url: "http://localhost:9000/api/v1" });
  });

  it("no admite usuario ni parámetros en la dirección, ni otros protocolos", () => {
    for (const mala of ["https://ana@ollama.ejemplo", "https://ollama.ejemplo/v1?a=b", "https://ollama.ejemplo/#a", "ftp://127.0.0.1", "hola"]) {
      expect(P.revisarUrlBase(mala, urlBaseValida).ok, mala).toBe(false);
    }
  });

  it("lo guardado que no vale vuelve a «por defecto» y no entra nada desconocido", () => {
    expect(P.normalizarUrlsBase(null, urlBaseValida)).toEqual(VACIAS);
    expect(P.normalizarUrlsBase({ ollama: "http://10.0.0.2:1", vllm: 7, otro: "https://a.b" }, urlBaseValida)).toEqual(VACIAS);
  });
});

describe("uso y guardado en esta neurona", () => {
  it("resolverEspec usa la URL guardada, y la de fábrica si está vacía", () => {
    const urlsBase = P.guardarUrlsBase({ ollama: "http://127.0.0.1:12000" }, urlBaseValida);
    expect(leer()).toEqual(urlsBase);
    expect(resolverEspec("ollama:qwen3", urlsBase).destino).toMatchObject({ baseUrl: "http://127.0.0.1:12000/v1" });
    for (const s of ["lmstudio", "vllm", "bitnet"] as const) {
      expect(resolverEspec(`${s}:m`, urlsBase).destino).toMatchObject({ baseUrl: P.URL_BASE_POR_DEFECTO[s] });
    }
    expect(VENDEDORES.ollama).toMatchObject({ baseUrl: P.URL_BASE_POR_DEFECTO.ollama });
  });

  it("no viaja con la cuenta ni con el perfil, y un perfil ajeno no la cambia", () => {
    P.guardarUrlsBase({ ollama: "https://ollama.ejemplo" }, urlBaseValida);
    const conUrls = { ...P.ajustesPorDefecto(), urlsBase: leer() } as P.AjustesControlDirecto;
    const perfil = P.exportarPerfilControl(conUrls, "Casa");
    P.guardarAjustesControl({ modo: "guia" });
    expect(perfil + localStorage.getItem(P.CLAVE_AJUSTES_CONTROL)).not.toMatch(/urlsBase|ollama\.ejemplo/);
    expect(isSyncedKey(P.CLAVE_URLS_BASE_CONTROL)).toBe(false);

    const ajeno = JSON.parse(perfil) as { ajustes: Record<string, unknown> };
    ajeno.ajustes.urlsBase = { ollama: "https://otro.ejemplo" };
    expect(JSON.stringify(P.importarPerfilControl(JSON.stringify(ajeno), P.ajustesPorDefecto()))).not.toContain("otro.ejemplo");
    expect(leer().ollama).toBe("https://ollama.ejemplo/v1");
  });

  it("la sonda pide la lista de modelos; Laya no la tiene y se mira en su raíz", () => {
    expect(P.urlSondaServidor("ollama", "")).toBe("http://127.0.0.1:11434/v1/models");
    expect(P.urlSondaServidor("laya", "")).toBe("http://127.0.0.1:4470/");
  });
});

describe("panel", () => {
  const campo = () => screen.getByLabelText("Dirección de Ollama");
  const probar = (url: string, red: unknown) => {
    vi.stubGlobal("fetch", red);
    if (!screen.queryByLabelText("Dirección de Ollama")) render(createElement(ControlDirectoSection));
    fireEvent.change(campo(), { target: { value: url } });
    fireEvent.click(screen.getByRole("button", { name: "Probar Ollama" }));
  };
  const dice = (texto: RegExp) => waitFor(() => expect(screen.getByRole("status").textContent).toMatch(texto));

  it("una dirección de otra máquina se avisa, no se guarda y no se llama", async () => {
    const red = vi.fn();
    probar("http://192.168.1.5:11434", red);
    await dice(/https/);
    expect(campo().getAttribute("aria-invalid")).toBe("true");
    expect(leer().ollama).toBe("");
    expect(red).not.toHaveBeenCalled();
  });

  it("«Probar» guarda la dirección, la llama y dice lo que pasó de verdad", async () => {
    const red = vi.fn(async (_url: string) => new Response("{}", { status: 200 }));
    probar("http://127.0.0.1:12000", red);
    await dice(/^Responde/);
    expect(red.mock.calls[0][0]).toBe("http://127.0.0.1:12000/v1/models");
    expect(leer().ollama).toBe("http://127.0.0.1:12000/v1");
    probar("http://127.0.0.1:12001", vi.fn().mockRejectedValue(new TypeError("fallo")));
    await dice(/^No contesta/);
  });

  it("un servidor https externo no se llama sin tu consentimiento", async () => {
    const red = vi.fn();
    probar("https://ollama.ejemplo", red);
    await dice(/fuera de este aparato/);
    expect(red).not.toHaveBeenCalled();
  });
});
