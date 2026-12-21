// @vitest-environment jsdom
/**
 * FFS1221-04 · Bucle de sesión real: el bucle de Freefall (`brain/loop.py`) en `SesionControl`.
 * Vectores de Freefall: `tests/test_loop.py`, `test_clock.py`, `test_acting.py` (adaptados).
 * Deterministas y sin red: planificador de guion, reloj falso, compuerta y ejecutor inyectados.
 */
import { describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos, MENSAJE_OTRO_AGENTE } from "../bloqueo-agente";
import { EntradaUsuario, ParadaEmergencia, pasarCompuerta, type AccionControl, type ContextoCompuerta } from "../compuerta";
import { crearControlDirecto, riesgoCompartido } from "../crear-control";
import {
  SesionControl,
  crearPlanificadorFalso,
  type CompuertaFn,
  type ConfiguracionSesion,
  type DecisorFn,
  type EjecutorFn,
  type ObservacionSesion,
  type Planificador,
} from "../sesion";
import { LIMITE_TURNOS_RECHAZADOS } from "../sesion-turnos";

const decisorTranquilo: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });
const compuertaAbierta: CompuertaFn = async (_a, c) => ({ ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" });

function relojFalso(paso = 1): () => number {
  let t = 0;
  return () => (t += paso);
}

function base(extra: Partial<ConfiguracionSesion> & { planificador: Planificador }): ConfiguracionSesion {
  return {
    decisor: decisorTranquilo,
    compuerta: compuertaAbierta,
    ejecutor: vi.fn<EjecutorFn>(async () => ({ ok: true })),
    modo: "conducir",
    nivelDestino: "controlar",
    cuadro: { ancho: 800, alto: 600 },
    reloj: relojFalso(),
    bloqueos: crearRegistroBloqueos(),
    ...extra,
  };
}

/** Una pantalla que cambia cada vez que algo corre (para la repetición y los relojes de respuesta). */
function pantallaViva() {
  let version = 0;
  const observar = (): ObservacionSesion => ({ ancho: 800, alto: 600, firma: `v${version}`, elementos: [] });
  const ejecutor = vi.fn<EjecutorFn>(async () => {
    version += 1;
    return { ok: true };
  });
  return { observar, ejecutor };
}

describe("bucle · turnos y retorno al modelo", () => {
  it("un planificador falso de 3 turnos termina en done y cada turno recibe el resultado del anterior", async () => {
    const plan = crearPlanificadorFalso([["click 10 20"], ['type "hola"'], ["done listo"]]);
    const viva = pantallaViva();
    const s = new SesionControl(base({ planificador: plan, observar: viva.observar, ejecutor: viva.ejecutor }));
    const r = await s.iniciar("prepara la nota de hoy");
    expect(r.final).toBe("done");
    expect(r.estado).toBe("completada");
    expect(r.turnos).toBe(3);
    expect(r.resumen).toBe("listo");
    expect(plan.llamadas).toHaveLength(3);
    expect(plan.llamadas[0].contexto).toContain("Confirmed commands: none");
    expect(plan.llamadas[1].contexto).toContain("click 10 20 (ok)");
    expect(plan.llamadas[2].contexto).toContain('type "hola" (ok)');
    expect(plan.llamadas[0].sistema.length).toBeGreaterThan(100);
    expect(viva.ejecutor).toHaveBeenCalledTimes(3);
  });

  it("las líneas llegan en trozos y cada una corre en cuanto se cierra, mientras el modelo sigue escribiendo", async () => {
    const orden: string[] = [];
    const ejecutor = vi.fn<EjecutorFn>(async (a) => {
      orden.push(`ejecuta ${a.orden?.raw}`);
      return { ok: true };
    });
    const planificador: Planificador = {
      generar: async function* () {},
      turno: async function* () {
        orden.push("escribe 1");
        yield "click 1 1\nclick 2";
        orden.push("escribe 2");
        yield " 2\ndone\n";
      },
    };
    const r = await new SesionControl(base({ planificador, ejecutor })).iniciar("prepara la nota de hoy");
    expect(r.final).toBe("done");
    expect(orden).toEqual(["escribe 1", "ejecuta click 1 1", "escribe 2", "ejecuta click 2 2", "ejecuta done"]);
  });

  it("solo líneas rechazadas: stuck en el turno 3 sin ejecutar nada", async () => {
    expect(LIMITE_TURNOS_RECHAZADOS).toBe(3);
    const plan = crearPlanificadorFalso([["click 9999 5"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, ejecutor })).iniciar("prepara la nota de hoy");
    expect(r.final).toBe("stuck");
    expect(r.estado).toBe("detenida");
    expect(r.turnos).toBe(3);
    expect(r.motivoDetencion).toMatch(/every line was refused in 3 turns in a row/);
    expect(ejecutor).not.toHaveBeenCalled();
    expect(r.rechazos).toHaveLength(3);
    expect(plan.llamadas[1].contexto).toMatch(/Feedback: rejected 'click 9999 5': point 9999,5 outside screenshot/);
  });

  it("solo líneas denegadas por la compuerta también acaban en stuck al tercer turno", async () => {
    const plan = crearPlanificadorFalso([["click 1 1"]]);
    const compuerta: CompuertaFn = async (_a, c) => ({ ejecutar: false, modo: c.modo, requiereConfirmacion: false, motivo: "Prohibido aquí" });
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, compuerta, ejecutor })).iniciar("x");
    expect(r.final).toBe("stuck");
    expect(r.turnos).toBe(3);
    expect(ejecutor).not.toHaveBeenCalled();
    expect(r.confirmadas[0]).toBe("click 1 1 (denied: Prohibido aquí)");
  });

  it("tras una línea rechazada el resto de la respuesta no corre y el modelo lo sabe", async () => {
    const plan = crearPlanificadorFalso([["click 1 1", "click 9999 9", "click 3 3"], ["done"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, ejecutor })).iniciar("x");
    expect(r.final).toBe("done");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 1 1", "done"]);
    expect(r.omitidas).toEqual(["click 3 3"]);
    expect(plan.llamadas[1].contexto).toContain("The 1 line(s) after the rejected line did not run: 'click 3 3'");
    expect(r.plan.map((l) => l.veredicto)).toEqual(["permitir", "rechazada", "omitida", "permitir"]);
  });

  it("lo que el modelo escribe después de done no corre", async () => {
    const plan = crearPlanificadorFalso([["done hecho", "click 1 1"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, ejecutor })).iniciar("x");
    expect(r.final).toBe("done");
    expect(ejecutor).toHaveBeenCalledTimes(1); // solo `done` (va al destino para que el cliente lo vea)
    expect(r.omitidas).toEqual(["click 1 1"]);
  });

  it("un turno solo con say termina en asked (el modelo necesita a la persona)", async () => {
    const plan = crearPlanificadorFalso([['say "¿Qué archivo?"']]);
    const r = await new SesionControl(base({ planificador: plan })).iniciar("prepara el informe");
    expect(r.final).toBe("asked");
    expect(r.dicho).toEqual(["¿Qué archivo?"]);
    expect(r.turnos).toBe(1);
  });

  it("un fallo de una línea vuelve al modelo con su código y una pista", async () => {
    const plan = crearPlanificadorFalso([["click #4"], ["done"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: false, codigo: "stale_target", motivo: "el elemento #4 cambió" }));
    const tabla = { get: (n: number) => (n === 4 ? { role: "button", x: 1, y: 1, w: 10, h: 10 } : undefined), table: "t1" };
    const r = await new SesionControl(base({ planificador: plan, ejecutor, elementos: tabla })).iniciar("x");
    expect(r.final).toBe("done");
    expect(plan.llamadas[1].contexto).toContain("(error: stale_target)");
    expect(plan.llamadas[1].contexto).toMatch(/failed: stale_target: el elemento #4 cambió/);
    expect(r.plan[0]).toMatchObject({ codigo: "stale_target", ejecutada: false });
  });
});

describe("bucle · repetición", () => {
  it("las mismas acciones tres turnos sin que cambie la pantalla: aviso, luego se saltan y stuck", async () => {
    const plan = crearPlanificadorFalso([["click 5 5"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const observar = (): ObservacionSesion => ({ ancho: 800, alto: 600, firma: "igual" });
    const r = await new SesionControl(base({ planificador: plan, ejecutor, observar })).iniciar("x");
    expect(r.final).toBe("stuck");
    expect(r.turnos).toBe(3);
    expect(ejecutor).toHaveBeenCalledTimes(2);
    expect(plan.llamadas[2].contexto).toContain("You wrote exactly the same actions as last turn: click 5 5");
    expect(r.motivoDetencion).toMatch(/skipped a third attempt at the same actions: click 5 5/);
    expect(r.plan[2].veredicto).toBe("repetida");
  });

  it("si la pantalla cambia, repetir es avanzar (no se salta)", async () => {
    const plan = crearPlanificadorFalso([["press pagedown"], ["press pagedown"], ["press pagedown"], ["done"]]);
    const viva = pantallaViva();
    const r = await new SesionControl(base({ planificador: plan, observar: viva.observar, ejecutor: viva.ejecutor })).iniciar("lee la nota entera");
    expect(r.final).toBe("done");
    expect(r.plan.filter((l) => l.veredicto === "repetida")).toHaveLength(0);
  });
});

describe("bucle · límites y reintento", () => {
  it("se agota el límite de turnos: budget (turnos)", async () => {
    const plan = crearPlanificadorFalso([["wait 1"]]);
    const r = await new SesionControl(base({ planificador: plan, limites: { turnos: 2 } })).iniciar("x");
    expect(r.final).toBe("budget");
    expect(r.limite).toBe("turnos");
    expect(r.turnos).toBe(2);
  });

  it("se agota el tiempo: budget (segundos)", async () => {
    const plan = crearPlanificadorFalso([["wait 1"]]);
    const r = await new SesionControl(base({ planificador: plan, limites: { segundos: 0.01 }, reloj: relojFalso(5) })).iniciar("x");
    expect(r.final).toBe("budget");
    expect(r.limite).toBe("segundos");
  });

  it("se agotan los tokens a mitad de turno: la línea que escribía no corre", async () => {
    const plan = crearPlanificadorFalso([["click 1 1", "click 2 2", "click 3 3"]], { trozo: 4 });
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, ejecutor, limites: { tokens: 4 } })).iniciar("x");
    expect(r.final).toBe("budget");
    expect(r.limite).toBe("tokens");
    expect(ejecutor.mock.calls.length).toBeLessThan(3);
  });

  it("el modelo falla antes de escribir: un reintento del mismo turno, y sigue", async () => {
    let n = 0;
    const planificador: Planificador = {
      generar: async function* () {},
      turno: async function* () {
        n += 1;
        if (n === 1) throw new Error("conexión caída");
        yield "done\n";
      },
    };
    const r = await new SesionControl(base({ planificador })).iniciar("x");
    expect(r.final).toBe("done");
    expect(n).toBe(2);
    expect(r.turnos).toBe(1);
  });

  it("dos fallos seguidos: error con el modelo que falló", async () => {
    const planificador = {
      intentos: [{ spec: "ollama:qwen3-vl:4b-instruct" }],
      generar: async function* () {},
      turno: async function* () {
        throw new Error("sin conexión");
      },
    } as unknown as Planificador;
    const r = await new SesionControl(base({ planificador })).iniciar("x");
    expect(r.final).toBe("error");
    expect(r.codigo).toBe("planner_failed");
    expect(r.motivoDetencion).toMatch(/tras un reintento: sin conexión/);
    expect(r.modeloFallido).toBe("ollama:qwen3-vl:4b-instruct");
  });
});

describe("bucle · un solo agente por neurona", () => {
  it("dos sesiones sobre la misma neurona: la segunda recibe «otro agente está actuando»", async () => {
    const bloqueos = crearRegistroBloqueos();
    let soltar!: () => void;
    const espera = new Promise<void>((r) => (soltar = r));
    const lenta: Planificador = {
      generar: async function* () {},
      turno: async function* () {
        await espera;
        yield "done\n";
      },
    };
    const a = new SesionControl(base({ planificador: lenta, bloqueos, neurona: "n1", idSesion: "a" }));
    const b = new SesionControl(base({ planificador: crearPlanificadorFalso([["done"]]), bloqueos, neurona: "n1", idSesion: "b" }));
    const pa = a.iniciar("primera");
    await Promise.resolve();
    const rb = await b.iniciar("segunda");
    expect(rb.final).toBe("error");
    expect(rb.codigo).toBe("agent_acting");
    expect(rb.motivoDetencion).toBe(MENSAJE_OTRO_AGENTE);
    expect(rb.motivoDetencion).toMatch(/Otro agente está actuando/);
    soltar();
    expect((await pa).final).toBe("done");
    // Al terminar, el cerrojo se suelta: la segunda ya puede.
    expect((await b.iniciar("segunda otra vez")).final).toBe("done");
  });

  it("otra neurona u otro modo que no actúa (ensayo, guía) no toman el cerrojo", async () => {
    const bloqueos = crearRegistroBloqueos();
    const soltar = bloqueos.tomar("n1", "otra");
    const ensayo = new SesionControl(base({ planificador: crearPlanificadorFalso([["done"]]), bloqueos, neurona: "n1", modo: "ensayo" }));
    expect((await ensayo.iniciar("x")).final).toBe("done");
    const otra = new SesionControl(base({ planificador: crearPlanificadorFalso([["done"]]), bloqueos, neurona: "n2" }));
    expect((await otra.iniciar("x")).final).toBe("done");
    soltar?.();
  });
});

describe("bucle · confirmación reanudable", () => {
  const compuertaPregunta: CompuertaFn = async (a, c) =>
    a.tipo === "press" && a.objetivo === "return"
      ? { ejecutar: false, modo: c.modo, requiereConfirmacion: true, veredicto: "confirmar", motivo: "Return may send" }
      : { ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" };

  it("se para en needs_confirmation con la línea pendiente; aceptada, sigue desde esa línea", async () => {
    const plan = crearPlanificadorFalso([["click 1 1", "press return", 'type "x"'], ["done enviado"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const eventos: string[] = [];
    const s = new SesionControl(base({ planificador: plan, ejecutor, compuerta: compuertaPregunta, alEvento: (e) => eventos.push(e.tipo) }));
    const r1 = await s.iniciar("manda la nota de hoy");
    expect(r1.final).toBe("needs_confirmation");
    expect(r1.estado).toBe("pausada");
    expect(r1.pendiente).toMatchObject({ motivo: "confirmacion", linea: "press return", razon: "Return may send" });
    expect(r1.pendiente?.resto.map((p) => p.raw)).toEqual(['type "x"']);
    expect(ejecutor).toHaveBeenCalledTimes(1);
    expect(eventos).toContain("confirmacion");

    const r2 = await s.confirmar(true);
    expect(r2.final).toBe("done");
    expect(r2.resumen).toBe("enviado");
    const lineas = ejecutor.mock.calls.map((c) => c[0].orden?.raw);
    expect(lineas).toEqual(["click 1 1", "press return", 'type "x"', "done enviado"]);
    // Aceptada: el ejecutor no vuelve a preguntar. Solo la línea que la persona aceptó lleva
    // `confirmado`; las demás, que la compuerta permitió, van con `permitidaPorSesion` (FRV1221A · MEDIA-1).
    expect(ejecutor.mock.calls[1][1]).toMatchObject({ confirmado: true });
    expect(ejecutor.mock.calls[0][1]?.confirmado).toBeUndefined();
    expect(ejecutor.mock.calls[0][1]).toMatchObject({ permitidaPorSesion: true });
    expect(ejecutor.mock.calls[2][1]?.confirmado).toBeUndefined();
    expect(plan.llamadas[1].contexto).toContain("press return (ok)");
  });

  it("rechazada: la línea queda denegada, el resto de su turno no corre y el modelo lo sabe", async () => {
    const plan = crearPlanificadorFalso([["press return", 'type "x"'], ["done"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const s = new SesionControl(base({ planificador: plan, ejecutor, compuerta: compuertaPregunta }));
    expect((await s.iniciar("manda la nota de hoy")).final).toBe("needs_confirmation");
    const r = await s.confirmar(false);
    expect(r.final).toBe("done");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["done"]);
    expect(plan.llamadas[1].contexto).toContain("press return (denied: not confirmed by the user)");
    expect(plan.llamadas[1].contexto).toContain("did not run: 'type \"x\"'");
  });

  it("con una pregunta en línea (pastilla, voz) no se para: pregunta y sigue", async () => {
    const plan = crearPlanificadorFalso([["press return"], ["done"]]);
    const confirmar = vi.fn(async () => true);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, ejecutor, compuerta: compuertaPregunta, confirmar })).iniciar("x");
    expect(r.final).toBe("done");
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(ejecutor).toHaveBeenCalledTimes(2);
  });
});

describe("bucle · ensayo visible", () => {
  it("el ensayo lista cada línea planificada con su veredicto y no ejecuta nada", async () => {
    const plan = crearPlanificadorFalso([["click 10 10", "press delete", "done listo"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const compuerta: CompuertaFn = async (a, c) => pasarCompuerta(a, c);
    const r = await new SesionControl(base({ planificador: plan, ejecutor, compuerta, modo: "ensayo" })).iniciar("limpia la nota de hoy");
    expect(ejecutor).not.toHaveBeenCalled();
    expect(r.final).toBe("done");
    expect(r.plan.map((l) => [l.linea, l.veredicto, l.simulada, l.ejecutada])).toEqual([
      ["click 10 10", "permitir", true, false],
      ["press delete", "confirmar", true, false],
      ["done listo", "permitir", true, false],
    ]);
    expect(r.confirmadas).toEqual(["click 10 10 (ok, simulated)", "press delete (ok, simulated, would ask user)", "done listo (ok, simulated)"]);
  });

  it("en ensayo una línea que se denegaría aparece denegada", async () => {
    const plan = crearPlanificadorFalso([["click 1 1"]]);
    const compuerta: CompuertaFn = async (_a, c) => ({ ejecutar: false, modo: c.modo, requiereConfirmacion: false, enVivoSeria: "denegar", motivo: "nivel insuficiente" });
    const r = await new SesionControl(base({ planificador: plan, compuerta, modo: "ensayo", limites: { turnos: 1 } })).iniciar("x");
    expect(r.plan[0]).toMatchObject({ veredicto: "denegar", motivo: "nivel insuficiente", ejecutada: false });
  });
});

describe("bucle · seis relojes por acción", () => {
  it("cada acción mide observación, transporte, inferencia, envío, respuesta y retorno", async () => {
    const plan = crearPlanificadorFalso([["click 10 20"], ["done"]]);
    const viva = pantallaViva();
    const r = await new SesionControl(base({ planificador: plan, observar: viva.observar, ejecutor: viva.ejecutor })).iniciar("x");
    const rel = r.plan[0].relojes!;
    for (const k of ["observacion", "transporte", "inferencia", "envio", "respuesta", "retorno"] as const) {
      expect(typeof rel[k], k).toBe("number");
      expect(rel[k]!, k).toBeGreaterThanOrEqual(0);
    }
    expect(r.tiemposPorOrden[0].respuesta).toBe(rel.respuesta);
    expect(r.tiemposPorOrden).toHaveLength(2);
  });

  it("si la pantalla no cambió, respuesta y retorno quedan sin medir (null), nunca inventados", async () => {
    const plan = crearPlanificadorFalso([["click 10 20"], ["done"]]);
    const observar = (): ObservacionSesion => ({ ancho: 800, alto: 600, firma: "fija" });
    const r = await new SesionControl(base({ planificador: plan, observar })).iniciar("x");
    expect(r.plan[0].relojes?.respuesta).toBeNull();
    expect(r.plan[0].relojes?.retorno).toBeNull();
  });
});

describe("bucle · Esc dos veces y «tu entrada gana»", () => {
  it("Esc dos veces durante el turno para: stopped, nada más sale y se suelta lo mantenido", async () => {
    const parada = new ParadaEmergencia();
    const soltarTodo = vi.fn();
    let s!: SesionControl;
    const ejecutor = vi.fn<EjecutorFn>(async () => {
      s.registrarEsc(100);
      s.registrarEsc(200);
      return { ok: true };
    });
    const plan = crearPlanificadorFalso([["click 1 1", "click 2 2"], ["done"]]);
    s = new SesionControl(base({ planificador: plan, ejecutor, parada, soltarTodo }));
    const r = await s.iniciar("x");
    expect(r.final).toBe("stopped");
    expect(ejecutor).toHaveBeenCalledTimes(1);
    expect(soltarTodo).toHaveBeenCalled();
    expect(parada.activa).toBe(true);
  });

  it("detener() desde la interfaz para antes del siguiente turno", async () => {
    let s!: SesionControl;
    const ejecutor = vi.fn<EjecutorFn>(async () => {
      s.detener();
      return { ok: true };
    });
    s = new SesionControl(base({ planificador: crearPlanificadorFalso([["click 1 1"], ["done"]]), ejecutor }));
    const r = await s.iniciar("x");
    expect(r.final).toBe("stopped");
    expect(r.turnos).toBe(1);
  });

  it("la persona toca el teclado: paused, lo que faltaba no corre y reanudar replanifica con el aviso", async () => {
    let ahora = 0;
    const reloj = () => (ahora += 1);
    const entradaUsuario = new EntradaUsuario();
    let s!: SesionControl;
    let primera = true;
    const ejecutor = vi.fn<EjecutorFn>(async () => {
      if (primera) {
        primera = false;
        s.registrarEntradaUsuario(ahora);
      }
      return { ok: true };
    });
    const soltarTodo = vi.fn();
    const plan = crearPlanificadorFalso([["click 1 1", "click 2 2"], ["done"]]);
    s = new SesionControl(base({ planificador: plan, ejecutor, entradaUsuario, reloj, soltarTodo }));
    const r1 = await s.iniciar("prepara la nota de hoy");
    expect(r1.final).toBe("paused");
    expect(r1.estado).toBe("pausada");
    expect(soltarTodo).toHaveBeenCalled();
    // Aún no ha pasado 1,5 s quieto: reanudar no hace nada.
    expect((await s.reanudar()).final).toBe("paused");
    ahora += 2000;
    const r2 = await s.reanudar();
    expect(r2.final).toBe("done");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 1 1", "done"]);
    expect(plan.llamadas[1].contexto).toContain("The user interrupted; re-check the screen before acting.");
  });

  it("si la compuerta pausa una línea, queda pendiente y reanudar la vuelve a pasar por la compuerta", async () => {
    let pausa = true;
    const compuerta: CompuertaFn = async (a, c) =>
      a.objetivo === "2,2" && pausa
        ? { ejecutar: false, modo: c.modo, requiereConfirmacion: false, pausar: true, motivo: "Tu entrada gana" }
        : { ejecutar: true, modo: c.modo, requiereConfirmacion: false };
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const s = new SesionControl(base({ planificador: crearPlanificadorFalso([["click 1 1", "click 2 2"], ["done"]]), compuerta, ejecutor }));
    const r1 = await s.iniciar("prepara la nota de hoy");
    expect(r1.final).toBe("paused");
    expect(r1.pendiente).toMatchObject({ motivo: "pausa", linea: "click 2 2" });
    pausa = false;
    const r2 = await s.reanudar();
    expect(r2.final).toBe("done");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 1 1", "click 2 2", "done"]);
  });
});

describe("bucle · contexto completo de la compuerta", () => {
  it("la compuerta recibe foco, objetivos, app, plataforma, destino, agente prestado y el riesgo del decisor", async () => {
    const vistos: ContextoCompuerta[] = [];
    const compuerta: CompuertaFn = async (_a, c) => {
      vistos.push(c);
      return { ejecutar: true, modo: c.modo, requiereConfirmacion: false };
    };
    const foco = { role: "textfield", x: 0, y: 0, w: 100, h: 20 };
    const boton = { role: "button", label: "Enviar", x: 50, y: 50, w: 40, h: 20 };
    const observar = (): ObservacionSesion => ({ ancho: 800, alto: 600, app: "Notas", foco, infos: [boton] });
    const fijarRiesgo = vi.fn();
    const decisor: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: true, planViejo: false, riesgo: 0.75 });
    const plan = crearPlanificadorFalso([["click 60 55", "done"]]);
    await new SesionControl(
      base({
        planificador: plan,
        compuerta,
        decisor,
        observar,
        fijarRiesgo,
        plataforma: "linux",
        contextoCompuerta: { agentePrestado: { permisoSolicitante: "ver" }, destino: { tipo: "neurona", nivelPermiso: "actuar" } as unknown as ContextoCompuerta["destino"] },
      }),
    ).iniciar("manda el formulario de hoy");
    const c = vistos[0];
    expect(c.foco).toBe(foco);
    expect(c.objetivos).toEqual([boton]);
    expect(c.app).toBe("Notas");
    expect(c.plataforma).toBe("linux");
    expect(c.agentePrestado).toEqual({ permisoSolicitante: "ver" });
    expect(c.destino).toMatchObject({ tipo: "neurona" });
    expect(c.contexto).toMatch(/^Task: manda el formulario de hoy/);
    expect(fijarRiesgo).toHaveBeenCalledWith(0.75);
  });

  it("el decisor dice que la pantalla cambió (plan viejo): la línea no corre y el modelo replanifica", async () => {
    let n = 0;
    const decisor: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: n++ === 0 });
    const plan = crearPlanificadorFalso([["click 1 1", "click 2 2"], ["done"]]);
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const r = await new SesionControl(base({ planificador: plan, decisor, ejecutor })).iniciar("x");
    expect(r.final).toBe("done");
    expect(r.plan[0].veredicto).toBe("replanificar");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["done"]);
    expect(plan.llamadas[1].contexto).toContain("The screen changed before this line ran");
  });
});

describe("crearControlDirecto · piezas reales por defecto", () => {
  it("riesgoCompartido pasa el riesgo del decisor a la escala de la compuerta", async () => {
    const r = riesgoCompartido();
    const pregunta = [{ nombre: "risk" as const, instrucciones: "", niveles: 5 }];
    r.fijar(0.75);
    expect(await r.decisor.decidir(pregunta, { texto: "", imagenes: [] })).toEqual([{ nombre: "risk", puntuacion: 3 }]);
    r.fijar(null);
    await expect(r.decisor.decidir(pregunta, { texto: "", imagenes: [] })).rejects.toThrow(/no dio un riesgo usable/);
    r.fijar(undefined);
    await expect(r.decisor.decidir(pregunta, { texto: "", imagenes: [] })).rejects.toThrow(/sin riesgo/);
  });

  it("en ensayo dentro del OS: compuerta real, tabla del DOM y nada sale; el plan enseña cada veredicto", async () => {
    document.body.innerHTML = '<button id="b" style="position:absolute">Guardar</button>';
    // El riesgo del decisor de la sesión llega a la compuerta real: alto en la tecla de borrar.
    const decisor: DecisorFn = async (a) => ({ esParaMi: true, yaHecho: false, esRiesgoso: a.tipo === "press", planViejo: false, riesgo: a.tipo === "press" ? 0.9 : 0 });
    const control = crearControlDirecto({
      planificador: crearPlanificadorFalso([["click 5 5", "press delete", "done"]]),
      decisor,
      bloqueos: crearRegistroBloqueos(),
      cuadro: { ancho: 800, alto: 600 },
    });
    expect(control.compuerta).not.toBeNull();
    const r = await control.ejecutar("prueba");
    expect(r.final).toBe("done");
    expect(r.plan.map((l) => [l.linea, l.veredicto, l.simulada])).toEqual([
      ["click 5 5", "permitir", true],
      ["press delete", "confirmar", true],
      ["done", "permitir", true],
    ]);
    document.body.innerHTML = "";
  });

  it("Esc dos veces con la fábrica para, y la tarea siguiente rearma la parada", async () => {
    const control = crearControlDirecto({
      modo: "conducir",
      planificador: crearPlanificadorFalso([["done"]]),
      decisor: decisorTranquilo,
      compuerta: compuertaAbierta,
      ejecutor: async () => ({ ok: true }),
      bloqueos: crearRegistroBloqueos(),
    });
    control.registrarEsc(10);
    expect(control.registrarEsc(20)).toBe(true);
    expect(control.parada.activa).toBe(true);
    const r = await control.ejecutar("otra tarea");
    expect(r.final).toBe("done");
    expect(control.parada.activa).toBe(false);
  });

  it("la fábrica inyectable: un ejecutor propio recibe el contexto de la compuerta, sin `confirmado` si nadie confirmó", async () => {
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({
      modo: "conducir",
      planificador: crearPlanificadorFalso([["click 1 1"], ["done"]]),
      decisor: decisorTranquilo,
      compuerta: compuertaAbierta,
      ejecutor,
      bloqueos: crearRegistroBloqueos(),
      app: "Editor",
    });
    await control.ejecutar("x");
    const [accion, op] = ejecutor.mock.calls[0] as [AccionControl, { confirmado?: boolean; permitidaPorSesion?: boolean; compuerta?: Partial<ContextoCompuerta> }];
    expect(accion.orden?.raw).toBe("click 1 1");
    // Nadie confirmó «click 1 1»: no lleva `confirmado` (FRV1221A · MEDIA-1), solo que la sesión ya la evaluó.
    expect(op.confirmado).toBeUndefined();
    expect(op.permitidaPorSesion).toBe(true);
    expect(op.compuerta?.app).toBe("Editor");
  });
});
