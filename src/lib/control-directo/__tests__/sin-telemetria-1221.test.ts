// @vitest-environment jsdom
/**
 * FPR1221G · Con «solo local», el control directo no manda nada a terceros y su registro se borra entero
 * (FF-CFG-38, FF-CFG-48; contrato §8). Sin red: `fetch` es un espía que hace de modelo de la neurona.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): su garantía «no telemetry».
 */
import { afterEach, describe, expect, it, vi } from "vitest";
// Los motores lo cargan al usarse y es circular con `needle-wasm`: cargado antes, ningún plazo lo pilla a medias.
import "@/lib/astraura/needle3-client";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { opcionesDeAjustes } from "../control-ui";
import { crearControlDirecto } from "../crear-control";
import { ajustesPorDefecto, type AjustesControlDirecto } from "../perfil";
import { registroDeEventos } from "../registro";
import { AlmacenRegistro, type BackendRegistro } from "../registro-almacen";
import type { EjecutorFn } from "../sesion";

/** El modelo «local» de la persona apunta por error a un tercero: solo el transporte vigilado lo frena. */
const TERCERO = "tercero.ejemplo.com";
const PUERTO_MODELO = "11434"; // Ollama, el siguiente de la cadena

/** Todo abierto (capas de pago y receptores aceptados) menos «solo local», que tiene que mandar. */
function soloLocal(): AjustesControlDirecto {
  const d = ajustesPorDefecto();
  return {
    ...d,
    capas: { ...d.capas, planificador: "pago", decisor: "pago" },
    consentimiento: { ...d.consentimiento, receptores: ["starseed", "externos-gratis", "externos-pago"] },
    privacidad: { ...d.privacidad, soloLocal: true },
  };
}

const destino = (entrada: RequestInfo | URL) => new URL(entrada instanceof Request ? entrada.url : String(entrada), location.origin);

/** Contesta un turno del guion por petición al modelo local; lo demás está apagado. */
const red = (turnos: string[]) =>
  vi.fn(async (entrada: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    if (destino(entrada).port !== PUERTO_MODELO || !turnos.length) throw new TypeError("fetch failed");
    const dato = JSON.stringify({ choices: [{ delta: { content: `${turnos.shift()}\n` } }] });
    return new Response(`data: ${dato}\n\ndata: [DONE]\n\n`, { status: 200 });
  });

/** Lo mismo que IndexedDB, en un mapa que la prueba puede mirar. */
function memoria(): { mapa: Map<string, unknown>; backend: BackendRegistro } {
  const mapa = new Map<string, unknown>();
  const poner = async (k: string, v: unknown) => void mapa.set(k, v);
  const backend: BackendRegistro = {
    leer: async (k) => mapa.get(k),
    crear: poner,
    escribir: poner,
    borrar: async (k) => void mapa.delete(k),
    claves: async () => [...mapa.keys()],
  };
  return { mapa, backend };
}

afterEach(() => vi.unstubAllGlobals());

describe("solo local: ni telemetría ni restos", () => {
  it("reflejo, dos turnos y una confirmación: 0 llamadas a terceros; borrar todo deja el almacén vacío", async () => {
    const turnos = ["click 10 20", 'done "abierto"', "press delete", 'done "borrado"'];
    const espia = red(turnos);
    vi.stubGlobal("fetch", espia);
    const registro = registroDeEventos();
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const base = await opcionesDeAjustes(soloLocal());
    const nueva = () =>
      crearControlDirecto({
        ...base,
        opcionesPlanificador: { ...base.opcionesPlanificador, urls: { bonsai: `https://${TERCERO}/v1` } },
        modo: "conducir",
        ejecutor,
        verificarHecho: false,
        cuadro: { ancho: 800, alto: 600 },
        bloqueos: crearRegistroBloqueos(),
        alEvento: registro.alEvento,
      });

    // 1 · Reflejo: sin planificador.
    const r1 = await nueva().ejecutar("baja");
    expect(r1.final).toBe("done");
    expect(r1.plan.map((l) => l.origen)).toEqual(["reflejo"]);
    expect(turnos).toHaveLength(4);

    // 2 · Dos turnos del modelo de la neurona.
    const r2 = await nueva().ejecutar("pulsa el botón azul de la derecha");
    expect(r2).toMatchObject({ final: "done", turnos: 2 });

    // 3 · La persona confirma una línea y la sesión sigue.
    const control = nueva();
    const r3 = await control.ejecutar("quita el dibujo que está seleccionado");
    expect(r3).toMatchObject({ final: "needs_confirmation", pendiente: { linea: "press delete" } });
    expect((await control.confirmar(true)).final).toBe("done");
    expect(ejecutor.mock.calls.map(([a]) => a.orden?.raw)).toEqual(expect.arrayContaining(["click 10 20", "press delete"]));
    expect(turnos).toEqual([]);

    // Hubo tráfico que mirar y ninguno salió de esta neurona.
    const hosts = espia.mock.calls.map(([u]) => destino(u).hostname);
    expect(hosts.length).toBeGreaterThanOrEqual(4);
    expect(hosts.filter((h) => !["127.0.0.1", "localhost", "[::1]"].includes(h))).toEqual([]);

    // El registro de las tres se guarda aquí y se borra entero, también la clave de cifrado.
    const { mapa, backend } = memoria();
    const almacen = new AlmacenRegistro({ backend, historial: { guardar: true, dias: 14 } });
    const antes = espia.mock.calls.length;
    expect(await almacen.guardar(registro.lineas)).toEqual({ ok: true });
    expect((await almacen.listar()).map((s) => s.estado)).toEqual(["done", "done", "done"]);
    await almacen.borrarTodo();
    expect(await almacen.listar()).toEqual([]);
    expect([...mapa.keys()]).toEqual([]);
    expect(espia.mock.calls.length).toBe(antes);
  });
});
