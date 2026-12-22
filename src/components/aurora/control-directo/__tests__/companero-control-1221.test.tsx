/**
 * FOR1221A · compañero y caja del control directo (FFS1221-13, parte de interfaz de FFS1221-15).
 * Vectores de Freefall: `BuddyModel.preview` (el ensayo enseña dónde actuaría), `ConfirmPill`
 * (Aceptar/No contestan a la línea pendiente), `KillSwitch` (Esc Esc en 1 s para) e `InputArbiter`
 * (la entrada de la persona pausa; Reanudar sigue).
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "@/lib/control-directo/bloqueo-agente";
import { ControladorControlUI } from "@/lib/control-directo/control-ui";
import type { ControlDirecto } from "@/lib/control-directo/crear-control";
import { ajustesPorDefecto, aplicarParcheControl, type AjustesControlDirecto, type ParcheAjustesControl } from "@/lib/control-directo/perfil";
import { crearPlanificadorFalso, type CompuertaFn, type DecisorFn, type Planificador, type ResultadoSesion } from "@/lib/control-directo/sesion";
import { CATALOGO_FUNCIONES_BASICAS, loadFuncionesBasicas, RUTINAS_STORAGE_KEY } from "@/lib/dock/funciones-basicas";
import { CompaneroControl } from "../companero-control";

const decisorTranquilo: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });

function almacen(inicial: AjustesControlDirecto) {
  let a = inicial;
  return {
    leer: () => a,
    guardar: vi.fn((p: ParcheAjustesControl) => {
      a = aplicarParcheControl(a, p);
      return a;
    }),
    get actual() {
      return a;
    },
  };
}

function ajustesElegidos(modo: AjustesControlDirecto["modo"] = "fondo"): AjustesControlDirecto {
  return aplicarParcheControl(ajustesPorDefecto(), { primerUso: "elegido", modo });
}

function pedirPorLaCaja(texto: string) {
  const caja = screen.getByRole("dialog", { name: "Control directo de Astraura" });
  fireEvent.change(within(caja).getByLabelText("Pide a Astraura que haga algo"), { target: { value: texto } });
  fireEvent.click(within(caja).getByRole("button", { name: "Pedir" }));
}

function resultado(parcial: Partial<ResultadoSesion>): ResultadoSesion {
  return {
    estado: "completada",
    final: "done",
    mensaje: "Hecho.",
    turnos: 1,
    ordenesEjecutadas: [],
    tiemposPorOrden: [],
    rechazos: [],
    omitidas: [],
    prosa: [],
    plan: [],
    pendiente: null,
    confirmadas: [],
    avisos: [],
    dicho: [],
    tokens: 0,
    ...parcial,
  } as ResultadoSesion;
}

/** Un control falso que se queda esperando confirmación de `press enter`. */
function controlEsperando() {
  const pendiente = {
    motivo: "confirmacion" as const,
    linea: "press enter",
    accion: { tipo: "press", objetivo: "enter" },
    origen: "planificador" as const,
    turno: 1,
    razon: "Return que envía",
    resto: [],
  };
  const control = {
    ejecutar: vi.fn(async () => resultado({ final: "needs_confirmation", estado: "pausada", mensaje: "Necesito tu confirmación para seguir.", pendiente })),
    confirmar: vi.fn(async (ok: boolean) => resultado({ final: "done", mensaje: ok ? "Hecho." : "Hecho sin enviar." })),
    reanudar: vi.fn(),
    detener: vi.fn(),
    registrarEsc: vi.fn(() => false),
    registrarEntradaUsuario: vi.fn(),
  } as unknown as ControlDirecto & { confirmar: ReturnType<typeof vi.fn> };
  return control;
}

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("caja y compañero · ensayo del primer uso", () => {
  it("la primera petición es un ensayo: el plan sale línea a línea con su veredicto y luego se elige modo", async () => {
    document.body.innerHTML = '<button id="b" style="position:absolute">Guardar</button>';
    const a = almacen(ajustesPorDefecto());
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: (l) => (l.startsWith("click") ? { x: 5, y: 5, width: 24, height: 24 } : null),
      extra: {
        planificador: crearPlanificadorFalso([["click 5 5", "press delete", "done"]]),
        decisor: async (acc) => ({ esParaMi: true, yaHecho: false, esRiesgoso: acc.tipo === "press", planViejo: false, riesgo: acc.tipo === "press" ? 0.9 : 0 }),
        bloqueos: crearRegistroBloqueos(),
        cuadro: { ancho: 800, alto: 600 },
      },
    });
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    act(() => c.abrir("orbe"));
    expect(screen.getByText(/Primer uso:/)).toBeTruthy();
    pedirPorLaCaja("guarda el documento");

    const plan = await screen.findByRole("list", { name: "Plan" });
    await waitFor(() => expect(within(plan).getAllByRole("listitem")).toHaveLength(3));
    const filas = within(plan).getAllByRole("listitem").map((li) => li.textContent);
    expect(filas[0]).toContain("click 5 5");
    expect(filas[0]).toContain("haría");
    expect(filas[1]).toContain("press delete");
    expect(filas[1]).toContain("preguntaría");
    expect(c.getSnapshot().modo).toBe("ensayo");
    // El compañero señala dónde lo habría hecho, sin tocar nada.
    expect(document.querySelector("[data-companero]")).not.toBeNull();
    // Tras el ensayo: elegir modo, y queda guardado.
    expect(await screen.findByRole("group", { name: "Elige cómo actúa Astraura" })).toBeTruthy();
    expect(a.actual.primerUso).toBe("ensayado");
    fireEvent.click(screen.getByRole("button", { name: /Segundo plano/ }));
    expect(a.actual.primerUso).toBe("elegido");
    expect(a.actual.modo).toBe("fondo");
    expect(c.getSnapshot().modo).toBe("fondo");
  });
});

describe("pastilla de confirmación", () => {
  it.each([
    ["Aceptar", true],
    ["No", false],
  ])("«%s» llama a confirmar(%s)", async (boton, esperado) => {
    const a = almacen(ajustesElegidos());
    const control = controlEsperando();
    const c = new ControladorControlUI({ leerAjustes: a.leer, guardarAjustes: a.guardar, objetivo: () => null, crear: () => control });
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    act(() => c.abrir("orbe"));
    pedirPorLaCaja("envía el mensaje");
    const pastilla = await screen.findByRole("alertdialog", { name: "Confirmar acción" });
    expect(within(pastilla).getByText("press enter")).toBeTruthy();
    expect(screen.getByTestId("estado-companero").textContent).toBe("Esperando confirmación");
    fireEvent.click(within(pastilla).getByRole("button", { name: new RegExp(boton) }));
    await waitFor(() => expect(control.confirmar).toHaveBeenCalledWith(esperado));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Confirmar acción" })).toBeNull());
  });

  it("un clic sintético (no de la persona) no aprueba", async () => {
    const a = almacen(ajustesElegidos());
    const control = controlEsperando();
    const c = new ControladorControlUI({ leerAjustes: a.leer, guardarAjustes: a.guardar, objetivo: () => null, crear: () => control });
    render(<CompaneroControl controlador={c} />);
    act(() => c.abrir("orbe"));
    pedirPorLaCaja("envía el mensaje");
    const pastilla = await screen.findByRole("alertdialog", { name: "Confirmar acción" });
    fireEvent.click(within(pastilla).getByRole("button", { name: /Aceptar/ }));
    await new Promise((r) => setTimeout(r, 0));
    expect(control.confirmar).not.toHaveBeenCalled();
  });
});

describe("parada y «tu entrada gana» con el motor real", () => {
  it("Esc dos veces para la sesión que espera confirmación y quita la pastilla", async () => {
    let t = 1000;
    const a = almacen(ajustesElegidos("fondo"));
    const pideConfirmar: CompuertaFn = async (_acc, ctx) => ({ ejecutar: false, modo: ctx.modo, requiereConfirmacion: true, veredicto: "confirmar", motivo: "Return que envía" });
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      reloj: () => t,
      extra: {
        planificador: crearPlanificadorFalso([["press enter"], ["done"]]),
        decisor: decisorTranquilo,
        compuerta: pideConfirmar,
        ejecutor: async () => ({ ok: true }),
        bloqueos: crearRegistroBloqueos(),
      },
    });
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    act(() => c.abrir("dock"));
    pedirPorLaCaja("manda el informe a mi equipo");
    await screen.findByRole("alertdialog", { name: "Confirmar acción" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(c.getSnapshot().estado).toBe("esperando");
    t += 300;
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(c.getSnapshot().estado).toBe("parado"));
    expect(screen.queryByRole("alertdialog", { name: "Confirmar acción" })).toBeNull();
    expect(screen.getByTestId("estado-companero").textContent).toBe("Parado");
  });

  it("la entrada de la persona pausa la sesión y Reanudar la sigue cuando se queda quieta", async () => {
    let t = 1000;
    let soltar: () => void = () => {};
    const compuerta = new Promise<void>((r) => {
      soltar = r;
    });
    // Planificador por turnos: el primero espera a que la persona toque la página.
    let turnos = 0;
    const planificador: Planificador = {
      async *generar() {
        yield "done\n";
      },
      async *turno() {
        turnos += 1;
        if (turnos === 1) {
          await compuerta;
          yield "click 10 10\n";
        } else yield "done\n";
      },
    };
    const ejecutor = vi.fn(async () => ({ ok: true }));
    const a = almacen(ajustesElegidos("fondo"));
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      reloj: () => t,
      extra: {
        planificador,
        decisor: decisorTranquilo,
        compuerta: async (_acc, ctx) => ({ ejecutar: true, modo: ctx.modo, requiereConfirmacion: false, veredicto: "permitir" }),
        ejecutor,
        bloqueos: crearRegistroBloqueos(),
      },
    });
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    act(() => c.abrir("orbe"));
    pedirPorLaCaja("ordena las notas de esta semana");
    await waitFor(() => expect(c.getSnapshot().corriendo).toBe(true));
    // La persona toca la página (fuera de las superficies del control directo).
    fireEvent.pointerDown(document.body);
    soltar();
    await waitFor(() => expect(c.getSnapshot().estado).toBe("pausado"));
    expect(ejecutor).not.toHaveBeenCalled();
    const reanudar = await screen.findByRole("button", { name: /Reanudar/ });
    t += 2000; // 1,5 s quieta
    fireEvent.click(reanudar);
    await waitFor(() => expect(c.getSnapshot().estado).toBe("hecho"));
    expect(ejecutor).toHaveBeenCalledTimes(1);
  });
});

describe("FTA1221G · guardar la sesión como rutina", () => {
  function pedirEn(modo: AjustesControlDirecto["modo"]) {
    const a = almacen(ajustesElegidos(modo));
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      extra: {
        planificador: crearPlanificadorFalso([["click 10 10", "done"]]),
        decisor: decisorTranquilo,
        compuerta: async (_acc, ctx) => ({ ejecutar: true, modo: ctx.modo, requiereConfirmacion: false, veredicto: "permitir" }),
        ejecutor: async () => ({ ok: true }),
        bloqueos: crearRegistroBloqueos(),
      },
    });
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    act(() => c.abrir("orbe"));
    pedirPorLaCaja("ordena las notas de esta semana");
    return c;
  }

  it("el botón guarda lo que se hizo y la rutina sale en el catálogo del dock", async () => {
    pedirEn("fondo");
    fireEvent.click(await screen.findByRole("button", { name: "Guardar como rutina" }));
    await waitFor(() => expect(window.localStorage.getItem(RUTINAS_STORAGE_KEY)).not.toBeNull());
    const [rutina] = JSON.parse(window.localStorage.getItem(RUTINAS_STORAGE_KEY)!);
    expect(rutina.nombre).toBe("ordena las notas de esta semana");
    expect(rutina.pasos[0]).toMatch(/^click 10 10/);
    loadFuncionesBasicas();
    expect(CATALOGO_FUNCIONES_BASICAS.map((f) => f.etiqueta)).toContain("Rutina: ordena las notas de esta semana");
  });

  it("un ensayo no hizo nada: no ofrece guardarlo", async () => {
    const c = pedirEn("ensayo");
    await waitFor(() => expect(c.getSnapshot().final).toBe("done"));
    expect(screen.queryByRole("button", { name: "Guardar como rutina" })).toBeNull();
  });
});
