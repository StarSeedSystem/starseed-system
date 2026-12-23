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
import { CompaneroCaja } from "@/components/aurora/control-directo/companero-caja";
import { isSyncedKey } from "@/lib/sync/realtime-sync";
import { ControladorControlUI, opcionesDeAjustes } from "../control-ui";
import * as P from "../perfil";
import { VENDEDORES, crearPlanificador, resolverEspec, urlBaseValida } from "../planificador";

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

describe("las peticiones usan las direcciones guardadas", () => {
  const PREGUNTA = { nombre: "risk", tipo: "score" as const, instrucciones: "¿riesgo?", niveles: 5 };
  const conCapas = (p: P.PoliticaCapa) => P.aceptarReceptores(P.aplicarParcheControl(P.ajustesPorDefecto(), { capas: { planificador: p, decisor: p } }));
  /** Una vuelta del planificador local, de BitNet y de Laya: a qué direcciones se llamó. */
  const llamadas = async (a: P.AjustesControlDirecto) => {
    const red = vi.fn(async (_url: RequestInfo | URL) => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", red);
    const o = await opcionesDeAjustes(a);
    const plan = crearPlanificador({ ...o.opcionesPlanificador, cadena: o.opcionesPlanificador?.cadena?.filter((e) => e.fuente === "local") });
    for await (const _ of plan.turno({ sistema: "s", contexto: "c" })) void _;
    for (const { motor } of o.opcionesDecisor?.eslabones ?? []) {
      if (motor.nombre === "bitnet" || motor.nombre === "jev") await motor.decidir([PREGUNTA], { texto: "click 1 1" }).catch(() => null);
    }
    return red.mock.calls.map(([u]) => String(u));
  };

  it("planificador, BitNet y Laya llaman a los puertos de esta neurona", async () => {
    P.guardarUrlsBase({ ollama: "http://127.0.0.1:12000", lmstudio: "http://127.0.0.1:12001", bitnet: "http://127.0.0.1:12002", laya: "http://127.0.0.1:12003" }, urlBaseValida);
    const urls = await llamadas(conCapas("local"));
    for (const u of ["12000/v1/chat/completions", "12001/v1/chat/completions", "12002/v1/chat/completions", "12002/completion", "12003/v1/systemone"]) {
      expect(urls).toContain(`http://127.0.0.1:${u}`);
    }
    expect(urls.join(" ")).not.toMatch(/:(11434|1234|8790|4470)\//);
  });

  it("sin direcciones guardadas, las de fábrica", async () => {
    const urls = await llamadas(conCapas("local"));
    expect(urls).toEqual(expect.arrayContaining(["http://127.0.0.1:11434/v1/chat/completions", "http://127.0.0.1:8790/completion", "http://127.0.0.1:4470/v1/systemone"]));
  });

  it("una de fuera solo la usa el planificador, y solo si su capa admite externos", async () => {
    P.guardarUrlsBase({ ollama: "https://ollama.ejemplo", bitnet: "https://bitnet.ejemplo", laya: "https://laya.ejemplo" }, urlBaseValida);
    const fuera = (urls: string[]) => urls.filter((u) => !u.startsWith("http://127.0.0.1:"));
    const aceptado = conCapas("externo");
    expect(fuera(await llamadas(aceptado))).toEqual(["https://ollama.ejemplo/v1/chat/completions", "https://bitnet.ejemplo/v1/chat/completions"]);
    // Aunque lo aceptaras antes, bajar la capa a «local» vuelve a cerrar la salida.
    expect(fuera(await llamadas(P.aplicarParcheControl(aceptado, { capas: { planificador: "local" } })))).toEqual([]);
  });

  it("la caja busca el modelo local en la dirección guardada y no sondea las de fuera", async () => {
    P.guardarAjustesControl({ capas: { planificador: "local" } });
    P.guardarUrlsBase({ ollama: "http://127.0.0.1:12000", lmstudio: "https://estudio.ejemplo" }, urlBaseValida);
    const c = new ControladorControlUI();
    const sondear = vi.fn(async (_url: string) => false);
    render(createElement(CompaneroCaja, { estado: { ...c.getSnapshot(), abierta: true }, controlador: c, sondear }));
    await waitFor(() => expect(sondear).toHaveBeenCalledTimes(3));
    const urls = sondear.mock.calls.map(([u]) => u);
    expect(urls).toEqual(expect.arrayContaining(["http://127.0.0.1:12000/v1", "http://127.0.0.1:8790/v1"]));
    expect(urls.join(" ")).not.toContain("estudio.ejemplo");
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
