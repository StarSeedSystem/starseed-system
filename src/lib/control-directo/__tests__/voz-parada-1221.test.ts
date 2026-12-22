/**
 * FVO1221F · Parar por voz, contestar la pastilla y cortar la voz de Astraura al hablar encima.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar). Escrito desde la
 * descripción del encargo: falta cotejarlo con `tests/test_session_audio_stop.py` y `tests/test_live_duplex.py`.
 */

import { describe, expect, it, vi } from "vitest";
import { ControladorControlUI } from "../control-ui";
import type { ControlDirecto } from "../crear-control";
import { ajustesPorDefecto } from "../perfil";
import type { ResultadoSesion } from "../sesion";
import { crearVozControl, decidirVoz } from "../voz";

const resultado = (final: ResultadoSesion["final"], extra: object = {}) =>
  ({ final, plan: [], dicho: [], resumen: "", mensaje: final, tokens: 0, ...extra }) as unknown as ResultadoSesion;
const PASTILLA = resultado("needs_confirmation", { pendiente: { linea: 'click "Publicar"' } });
const VOZ = { ...ajustesPorDefecto().voz, hablarRespuestas: true };

/** Controlador con una petición corriendo hasta `acabar()`, y el oído falso de esta neurona. */
async function montar(opciones: { porVoz?: boolean } = { porVoz: true }) {
  let acabar: (r: ResultadoSesion) => void = () => {};
  let empezada: () => void = () => {};
  const enMarcha = new Promise<void>((r) => (empezada = r));
  const detener = vi.fn();
  const confirmar = vi.fn(async () => resultado("done"));
  const control = {
    ejecutar: () => (empezada(), new Promise<ResultadoSesion>((r) => (acabar = r))),
    confirmar,
    detener,
  } as unknown as ControlDirecto;
  const ajustes = ajustesPorDefecto();
  ajustes.primerUso = "elegido";
  ajustes.historial.guardar = false;
  let decir: (t: string) => void = () => {};
  const soltar = vi.fn();
  const abrirOido = vi.fn(async (alTexto: (t: string) => void) => ((decir = alTexto), { soltar }));
  const c = new ControladorControlUI({ leerAjustes: () => ajustes, objetivo: () => null, crear: () => control, voz: { abrirOido } });
  const tarea = c.pedir("ordena las notas", opciones);
  await enMarcha;
  return { c, detener, confirmar, abrirOido, soltar, decir: (t: string) => decir(t), acabar: async (r: ResultadoSesion) => (acabar(r), void (await tarea)) };
}

describe("parar por voz", () => {
  it("«para» mientras corre: detiene una vez, en el acto", async () => {
    const { decir, detener } = await montar();
    decir("¡Para!");
    expect(detener.mock.calls).toEqual([["Parada por voz"]]);
  });

  it("«para qué sirve» no para", async () => {
    const { decir, detener } = await montar();
    decir("para qué sirve");
    expect(detener).not.toHaveBeenCalled();
  });

  it("sin sesión corriendo, «para» no hace nada y el micrófono ya está suelto", async () => {
    const { c, detener, soltar, acabar } = await montar();
    await acabar(resultado("done"));
    expect(c.procesarTranscripcion("para")).toBeNull();
    expect(detener).not.toHaveBeenCalled();
    expect(c.getSnapshot().estado).toBe("hecho");
    expect(soltar).toHaveBeenCalledTimes(1);
  });

  it("una petición escrita no abre el micrófono", async () => {
    const { abrirOido } = await montar({});
    expect(abrirOido).not.toHaveBeenCalled();
  });

  it("si la sesión acaba mientras se abre el oído, el micrófono no se queda abierto", async () => {
    const soltar = vi.fn();
    let abierto: (m: { soltar: () => void }) => void = () => {};
    const voz = crearVozControl({ abrirOido: () => new Promise((r) => (abierto = r)) });
    voz.escuchar(() => {}, "es");
    voz.dejarDeEscuchar();
    abierto({ soltar });
    await vi.waitFor(() => expect(soltar).toHaveBeenCalledTimes(1));
  });
});

describe("contestar la pastilla por voz", () => {
  it("«sí, hazlo» acepta", async () => {
    const { decir, confirmar, acabar } = await montar();
    await acabar(PASTILLA);
    decir("sí, hazlo");
    expect(confirmar.mock.calls).toEqual([[true]]);
  });

  it("«no» la rechaza y «para» detiene la sesión", async () => {
    const a = await montar();
    await a.acabar(PASTILLA);
    a.decir("no");
    expect(a.confirmar.mock.calls).toEqual([[false]]);
    const b = await montar();
    await b.acabar(PASTILLA);
    b.decir("para");
    expect(b.detener).toHaveBeenCalledTimes(1);
    expect(b.confirmar).not.toHaveBeenCalled();
  });

  it("solo aprueba un «sí» entero; nunca una frase que empieza igual ni el eco de Astraura", () => {
    const s = { activa: true, pendiente: true };
    expect(decidirVoz("Vale, adelante.", s)).toBe("si");
    for (const t of ["claro que no", "si lo haces pierdo todo", "sí, espera", "para qué sirve"]) expect(decidirVoz(t, s), t).toBeNull();
    expect(decidirVoz("sí", { ...s, enEco: true })).toBeNull();
    expect(decidirVoz("sí", { activa: true, pendiente: false })).toBeNull();
  });
});

describe("hablar encima", () => {
  it("corta la respuesta hablada y suelta el micrófono", async () => {
    let interrumpir: () => void = () => {};
    const soltar = vi.fn();
    const callar = vi.fn(async () => {});
    const montarCorte = vi.fn(async (o: { alInterrumpir: () => void }) => ((interrumpir = o.alInterrumpir), { soltar }));
    const voz = crearVozControl({ montarCorte, callar, hablar: async (_t, o) => (o?.onStart?.(), true), reloj: () => 5000 });
    await voz.hablar("He ordenado tus notas", VOZ);
    expect(montarCorte.mock.calls[0][0]).toMatchObject({ inicioHabla: 5000 });
    expect(voz.enEco()).toBe(true);
    expect(callar).not.toHaveBeenCalled();
    interrumpir();
    expect(callar).toHaveBeenCalledTimes(1);
    expect(soltar).toHaveBeenCalledTimes(1);
  });

  it("al acabar de hablar suelta el micrófono; con las respuestas habladas apagadas no lo abre", async () => {
    const soltar = vi.fn();
    const montarCorte = vi.fn(async () => ({ soltar }));
    let fin: () => void = () => {};
    const voz = crearVozControl({ montarCorte, hablar: async (_t, o) => (o?.onStart?.(), (fin = () => o?.onEnd?.()), true) });
    await voz.hablar("Hecho", { ...VOZ, hablarRespuestas: false });
    expect(montarCorte).not.toHaveBeenCalled();
    await voz.hablar("Hecho", VOZ);
    fin();
    expect(soltar).toHaveBeenCalledTimes(1);
  });
});
