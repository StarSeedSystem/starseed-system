import { describe, it, expect } from "vitest";
import {
  EstadoSesion,
  TipoPeticion,
  PeticionControl,
  OrdenPlanificador,
  RespuestaDecisor,
  TiemposAccion,
  ResultadoAccion,
  SesionControl,
  PlanificadorFalso,
  DecisorFalso,
  EjecutorFalso,
  ContextoPlanificador,
  ContextoDecisor,
  crearSesion,
  ejecutarSesion,
  marcarDobleEsc,
  marcarEntradaUsuario,
  obtenerResumenSesion,
  intentarReflejo,
  parsearOrdenInstantanea,
} from "../sesion";
import type { AccionControl } from "../compuerta";
import type { DestinoControl, NivelPermiso, MedioTransporte } from "../destinos";

const destinoBase: DestinoControl = {
  id: "local",
  tipo: "esta-neurona",
  nombre: "Esta neurona",
  color: "#00F0FF",
  nivelPermiso: "actuar",
  medioPreferido: "capa",
  requiereConsentimiento: false,
};

const peticionBase: PeticionControl = {
  id: "peticion-1",
  tipo: "texto",
  contenido: "click en el botón",
  destinoId: "local",
  timestamp: new Date().toISOString(),
};

describe("sesion · tipos y estructuras", () => {
  it("define los estados de sesión válidos", () => {
    const estados: EstadoSesion[] = [
      "iniciando",
      "escuchando",
      "planificando",
      "ejecutando",
      "pausada",
      "detenida",
      "error",
    ];
    expect(estados).toHaveLength(7);
  });

  it("define tipos de petición válidos", () => {
    const tipos: TipoPeticion[] = ["texto", "voz", "mcp"];
    expect(tipos).toHaveLength(3);
  });

  it("crea PeticionControl válida", () => {
    const peticion: PeticionControl = {
      id: "p-1",
      tipo: "voz",
      contenido: "hola",
      destinoId: "local",
      timestamp: "2024-01-01T00:00:00.000Z",
    };
    expect(peticion.tipo).toBe("voz");
  });

  it("crea OrdenPlanificador con línea y timestamp", () => {
    const orden: OrdenPlanificador = {
      linea: 1,
      accion: { tipo: "click", objetivo: "#btn" },
      timestamp: "2024-01-01T00:00:00.000Z",
    };
    expect(orden.linea).toBe(1);
  });

  it("crea RespuestaDecisor con campos booleanos y confianza", () => {
    const respuesta: RespuestaDecisor = {
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
      confianza: 0.95,
    };
    expect(respuesta.confianza).toBeGreaterThan(0.8);
  });

  it("crea TiemposAccion con desglose y total", () => {
    const tiempos: TiemposAccion = {
      observacionMs: 10,
      inferenciaMs: 50,
      envioMs: 5,
      respuestaMs: 2,
      totalMs: 67,
    };
    expect(tiempos.totalMs).toBe(10 + 50 + 5 + 2);
  });
});

describe("sesion · crearSesion", () => {
  it("crea sesión con estado inicial 'iniciando'", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    expect(sesion.estado).toBe("iniciando");
    expect(sesion.id).toContain("sesion-");
    expect(sesion.peticion).toBe(peticionBase);
    expect(sesion.destino).toBe(destinoBase);
    expect(sesion.ordenes).toHaveLength(0);
    expect(sesion.resultados).toHaveLength(0);
    expect(sesion.dobleEsc).toBe(false);
    expect(sesion.entradaUsuario).toBe(false);
  });

  it("permite sobrescribir modo y confirmacionPorDestino", () => {
    const sesion = crearSesion(peticionBase, destinoBase, {
      modo: "ensayo",
      confirmacionPorDestino: false,
    });
    expect(sesion.estado).toBe("iniciando");
  });
});

describe("sesion · parsearOrdenInstantanea", () => {
  it("mapea 'baja' a press Escape", () => {
    const accion = parsearOrdenInstantanea("baja");
    expect(accion.tipo).toBe("press");
    expect(accion.objetivo).toBe("Escape");
  });

  it("mapea 'siguiente pestaña' a Control+Tab", () => {
    const accion = parsearOrdenInstantanea("siguiente pestaña");
    expect(accion.tipo).toBe("press");
    expect(accion.objetivo).toBe("Control+Tab");
  });

  it("mapea 'pestaña anterior' a Control+Shift+Tab", () => {
    const accion = parsearOrdenInstantanea("pestaña anterior");
    expect(accion.objetivo).toBe("Control+Shift+Tab");
  });

  it("mapea 'acerca' a Command+,", () => {
    const accion = parsearOrdenInstantanea("acerca");
    expect(accion.objetivo).toBe("Command+,");
  });

  it("mapea 'otra vez' y 'repite' a say", () => {
    expect(parsearOrdenInstantanea("otra vez").tipo).toBe("say");
    expect(parsearOrdenInstantanea("repite").tipo).toBe("say");
  });

  it("mapea aplicaciones a open", () => {
    expect(parsearOrdenInstantanea("abre safari").objetivo).toBe("Safari");
    expect(parsearOrdenInstantanea("abre chrome").objetivo).toBe("Chrome");
    expect(parsearOrdenInstantanea("abre firefox").objetivo).toBe("Firefox");
  });

  it("mapea minimiza, maximiza, cierra pestaña, cierra ventana", () => {
    expect(parsearOrdenInstantanea("minimiza").objetivo).toBe("Command+M");
    expect(parsearOrdenInstantanea("maximiza").objetivo).toBe("Command+Control+F");
    expect(parsearOrdenInstantanea("cierra pestaña").objetivo).toBe("Command+W");
    expect(parsearOrdenInstantanea("cierra ventana").objetivo).toBe("Command+Shift+W");
  });

  it("devuelve say para orden desconocida", () => {
    const accion = parsearOrdenInstantanea("orden inventada");
    expect(accion.tipo).toBe("say");
    expect(accion.texto).toContain("no reconocida");
  });
});

describe("sesion · intentarReflejo", () => {
  it("devuelve orden para 'baja' en el texto", async () => {
    const ordenes = await intentarReflejo("baja ahora", destinoBase);
    expect(ordenes).toHaveLength(1);
    expect(ordenes[0].accion.tipo).toBe("press");
    expect(ordenes[0].accion.objetivo).toBe("Escape");
  });

  it("devuelve orden para 'siguiente pestaña'", async () => {
    const ordenes = await intentarReflejo("ve a la siguiente pestaña", destinoBase);
    expect(ordenes).toHaveLength(1);
    expect(ordenes[0].accion.objetivo).toBe("Control+Tab");
  });

  it("devuelve array vacío si no hay coincidencia", async () => {
    const ordenes = await intentarReflejo("escribe un correo largo", destinoBase);
    expect(ordenes).toHaveLength(0);
  });

  it("ignora mayúsculas y espacios", async () => {
    const ordenes = await intentarReflejo("  BAJA  ", destinoBase);
    expect(ordenes).toHaveLength(1);
  });

  it("devuelve solo la primera coincidencia", async () => {
    const ordenes = await intentarReflejo("baja y siguiente pestaña", destinoBase);
    expect(ordenes).toHaveLength(1);
    expect(ordenes[0].accion.objetivo).toBe("Escape");
  });
});

describe("sesion · marcarDobleEsc", () => {
  it("marca dobleEsc y cambia estado a detenida", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    sesion.estado = "ejecutando";
    marcarDobleEsc(sesion);
    expect(sesion.dobleEsc).toBe(true);
    expect(sesion.estado).toBe("detenida");
  });
});

describe("sesion · marcarEntradaUsuario", () => {
  it("pausa la sesión cuando entrada es true", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    sesion.estado = "ejecutando";
    marcarEntradaUsuario(sesion, true);
    expect(sesion.entradaUsuario).toBe(true);
    expect(sesion.estado).toBe("pausada");
  });

  it("reanuda la sesión cuando entrada pasa a false", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    sesion.estado = "pausada";
    sesion.entradaUsuario = true;
    marcarEntradaUsuario(sesion, false);
    expect(sesion.entradaUsuario).toBe(false);
    expect(sesion.estado).toBe("ejecutando");
  });

  it("no cambia estado si no estaba pausada", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    sesion.estado = "iniciando";
    marcarEntradaUsuario(sesion, false);
    expect(sesion.estado).toBe("iniciando");
  });
});

describe("sesion · obtenerResumenSesion", () => {
  it("devuelve ceros para sesión sin resultados", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    const resumen = obtenerResumenSesion(sesion);
    expect(resumen.totalAcciones).toBe(0);
    expect(resumen.exitosas).toBe(0);
    expect(resumen.fallidas).toBe(0);
    expect(resumen.tiempoTotalMs).toBe(0);
    expect(resumen.tiempoPromedioMs).toBe(0);
  });

  it("calcula totales y promedios correctamente", () => {
    const sesion = crearSesion(peticionBase, destinoBase);
    sesion.resultados = [
      { accion: { tipo: "click", objetivo: "#a" }, decision: { ejecutar: true, modo: "conducir", requiereConfirmacion: false }, tiempos: { observacionMs: 10, inferenciaMs: 20, envioMs: 5, respuestaMs: 2, totalMs: 37 }, exito: true },
      { accion: { tipo: "type", objetivo: "#b" }, decision: { ejecutar: true, modo: "conducir", requiereConfirmacion: false }, tiempos: { observacionMs: 15, inferenciaMs: 25, envioMs: 3, respuestaMs: 1, totalMs: 44 }, exito: true },
      { accion: { tipo: "press", objetivo: "Enter" }, decision: { ejecutar: false, modo: "conducir", requiereConfirmacion: false }, tiempos: { observacionMs: 5, inferenciaMs: 10, envioMs: 0, respuestaMs: 0, totalMs: 15 }, exito: false },
    ];
    const resumen = obtenerResumenSesion(sesion);
    expect(resumen.totalAcciones).toBe(3);
    expect(resumen.exitosas).toBe(2);
    expect(resumen.fallidas).toBe(1);
    expect(resumen.tiempoTotalMs).toBe(37 + 44 + 15);
    expect(resumen.tiempoPromedioMs).toBeCloseTo((37 + 44 + 15) / 3);
  });
});

describe("sesion · ejecutarSesion - reflejo instantáneo", () => {
  const planificadorFalso: PlanificadorFalso = async function* () {
    // No debería llamarse si reflejo resuelve
  };

  const decisorFalso: DecisorFalso = async () => ({
    esParaMi: true,
    yaHecho: false,
    esRiesgoso: false,
    planViejo: false,
    confianza: 1.0,
  });

  const ejecutorFalso: EjecutorFalso = async () => ({ exito: true });

  const obtenerPantalla = async () => "pantalla actual";

  const compuertaFalso = (accion: AccionControl) => ({
    ejecutar: true,
    modo: "conducir" as const,
    requiereConfirmacion: false,
  });

  it("ejecuta orden de reflejo y para", async () => {
    const peticion: PeticionControl = {
      ...peticionBase,
      contenido: "baja",
    };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.resultados).toHaveLength(1);
    expect(resultado.resultados[0].accion.tipo).toBe("press");
    expect(resultado.resultados[0].exito).toBe(true);
    expect(resultado.estado).toBe("ejecutando");
  });

  it("no llama al planificador si reflejo resuelve", async () => {
    let llamadasPlanificador = 0;
    const planificadorConContador: PlanificadorFalso = async function* () {
      llamadasPlanificador++;
      yield { linea: 1, accion: { tipo: "click", objetivo: "#x" }, timestamp: new Date().toISOString() };
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "baja" };
    const sesion = crearSesion(peticion, destinoBase);

    await ejecutarSesion(sesion, {
      planificador: planificadorConContador,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(llamadasPlanificador).toBe(0);
  });
});

describe("sesion · ejecutarSesion - planificador en flujo", () => {
  const decisorFalso: DecisorFalso = async () => ({
    esParaMi: true,
    yaHecho: false,
    esRiesgoso: false,
    planViejo: false,
    confianza: 1.0,
  });

  const ejecutorFalso: EjecutorFalso = async () => ({ exito: true });

  const obtenerPantalla = async () => "pantalla";

  const compuertaFalso = (accion: AccionControl) => ({
    ejecutar: true,
    modo: "conducir" as const,
    requiereConfirmacion: false,
  });

  it("usa planificador cuando no hay reflejo", async () => {
    let ordenesGeneradas = 0;
    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 3; i++) {
        ordenesGeneradas++;
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "navega y haz clic" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(ordenesGeneradas).toBe(3);
    expect(resultado.ordenes).toHaveLength(3);
    expect(resultado.resultados).toHaveLength(3);
    expect(resultado.resultados.every((r) => r.exito)).toBe(true);
  });

  it("para si decisor dice yaHecho", async () => {
    let llamadoDecisor = 0;
    const decisorConYaHecho: DecisorFalso = async () => {
      llamadoDecisor++;
      return {
        esParaMi: true,
        yaHecho: llamadoDecisor >= 2,
        esRiesgoso: false,
        planViejo: false,
        confianza: 1.0,
      };
    };

    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 5; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea larga" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorConYaHecho,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.resultados.length).toBeLessThanOrEqual(2);
  });

  it("para si decisor dice planViejo", async () => {
    const decisorPlanViejo: DecisorFalso = async () => ({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: true,
      confianza: 1.0,
    });

    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 5; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorPlanViejo,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.resultados.length).toBe(1);
  });

  it("para si decisor dice esRiesgoso con alta confianza", async () => {
    const decisorRiesgoso: DecisorFalso = async () => ({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: true,
      planViejo: false,
      confianza: 0.9,
    });

    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 5; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorRiesgoso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.resultados.length).toBe(1);
  });

  it("NO para si decisor dice esRiesgoso con baja confianza", async () => {
    const decisorRiesgosoBaja: DecisorFalso = async () => ({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: true,
      planViejo: false,
      confianza: 0.5,
    });

    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 3; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorRiesgosoBaja,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.resultados.length).toBe(3);
  });
});

describe("sesion · ejecutarSesion - parada y pausa", () => {
  const decisorFalso: DecisorFalso = async () => ({
    esParaMi: true,
    yaHecho: false,
    esRiesgoso: false,
    planViejo: false,
    confianza: 1.0,
  });

  const ejecutorFalso: EjecutorFalso = async () => ({ exito: true });

  const obtenerPantalla = async () => "pantalla";

  const compuertaFalso = (accion: AccionControl) => ({
    ejecutar: true,
    modo: "conducir" as const,
    requiereConfirmacion: false,
  });

  it("para toda ejecución si dobleEsc se activa", async () => {
    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 10; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea larga" };
    const sesion = crearSesion(peticion, destinoBase);

    // Simular doble Esc después de 2 acciones
    const decisorConEsc: DecisorFalso = async (accion, ctx) => {
      if (ctx.historial.length >= 2) {
        marcarDobleEsc(sesion);
      }
      return decisorFalso(accion, ctx);
    };

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorConEsc,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.dobleEsc).toBe(true);
    expect(resultado.estado).toBe("detenida");
    expect(resultado.resultados.length).toBeLessThanOrEqual(2);
  });

  it("pausa si entradaUsuario se activa", async () => {
    const planificadorFalso: PlanificadorFalso = async function* () {
      for (let i = 1; i <= 10; i++) {
        yield {
          linea: i,
          accion: { tipo: "click", objetivo: `#btn${i}` },
          timestamp: new Date().toISOString(),
        };
      }
    };

    const peticion: PeticionControl = { ...peticionBase, contenido: "tarea larga" };
    const sesion = crearSesion(peticion, destinoBase);

    const decisorConPausa: DecisorFalso = async (accion, ctx) => {
      if (ctx.historial.length >= 2) {
        marcarEntradaUsuario(sesion, true);
      }
      return decisorFalso(accion, ctx);
    };

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorConPausa,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    expect(resultado.entradaUsuario).toBe(true);
    expect(resultado.estado).toBe("pausada");
    expect(resultado.resultados.length).toBeLessThanOrEqual(2);
  });
});

describe("sesion · ejecutarSesion - compuerta bloquea", () => {
  const planificadorFalso: PlanificadorFalso = async function* () {
    yield {
      linea: 1,
      accion: { tipo: "click", objetivo: "#btn" },
      timestamp: new Date().toISOString(),
    };
  };

  const decisorFalso: DecisorFalso = async () => ({
    esParaMi: true,
    yaHecho: false,
    esRiesgoso: false,
    planViejo: false,
    confianza: 1.0,
  });

  const ejecutorFalso: EjecutorFalso = async () => ({ exito: true });

  const obtenerPantalla = async () => "pantalla";

  it("registra fallo si compuerta bloquea por modo ensayo", async () => {
    const compuertaEnsayo = (accion: AccionControl) => ({
      ejecutar: false,
      modo: "ensayo" as const,
      requiereConfirmacion: false,
      motivo: "Modo ensayo: solo planea, no ejecuta",
    });

    const peticion: PeticionControl = { ...peticionBase, contenido: "click en botón" };
    const sesion = crearSesion(peticion, destinoBase, { modo: "ensayo" });

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaEnsayo,
    });

    expect(resultado.resultados[0].exito).toBe(false);
    expect(resultado.resultados[0].error).toContain("ensayo");
  });

  it("registra fallo si compuerta pide confirmación", async () => {
    const compuertaConfirma = (accion: AccionControl) => ({
      ejecutar: false,
      modo: "conducir" as const,
      requiereConfirmacion: true,
      motivo: "Acción de riesgo alto requiere confirmación",
    });

    const peticion: PeticionControl = { ...peticionBase, contenido: "borrar archivo" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaConfirma,
    });

    expect(resultado.resultados[0].exito).toBe(false);
    expect(resultado.resultados[0].decision.requiereConfirmacion).toBe(true);
  });

  it("registra fallo si ejecutor falla", async () => {
    const compuertaOk = (accion: AccionControl) => ({
      ejecutar: true,
      modo: "conducir" as const,
      requiereConfirmacion: false,
    });

    const ejecutorFalla: EjecutorFalso = async () => ({ exito: false, error: "Elemento no encontrado" });

    const peticion: PeticionControl = { ...peticionBase, contenido: "click en botón" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalla,
      obtenerPantalla,
      compuerta: compuertaOk,
    });

    expect(resultado.resultados[0].exito).toBe(false);
    expect(resultado.resultados[0].error).toBe("Elemento no encontrado");
  });
});

describe("sesion · ejecutarSesion - tiempos registrados", () => {
  const planificadorFalso: PlanificadorFalso = async function* () {
    yield {
      linea: 1,
      accion: { tipo: "click", objetivo: "#btn" },
      timestamp: new Date().toISOString(),
    };
  };

  const decisorFalso: DecisorFalso = async () => ({
    esParaMi: true,
    yaHecho: false,
    esRiesgoso: false,
    planViejo: false,
    confianza: 1.0,
  });

  const ejecutorFalso: EjecutorFalso = async () => {
    await new Promise((r) => setTimeout(r, 5));
    return { exito: true };
  };

  const obtenerPantalla = async () => {
    await new Promise((r) => setTimeout(r, 2));
    return "pantalla";
  };

  const compuertaFalso = (accion: AccionControl) => ({
    ejecutar: true,
    modo: "conducir" as const,
    requiereConfirmacion: false,
  });

  it("registra tiempos de observación, inferencia, envío y respuesta", async () => {
    const peticion: PeticionControl = { ...peticionBase, contenido: "click en botón" };
    const sesion = crearSesion(peticion, destinoBase);

    const resultado = await ejecutarSesion(sesion, {
      planificador: planificadorFalso,
      decisor: decisorFalso,
      ejecutor: ejecutorFalso,
      obtenerPantalla,
      compuerta: compuertaFalso,
    });

    const tiempos = resultado.resultados[0].tiempos;
    expect(tiempos.observacionMs).toBeGreaterThanOrEqual(2);
    expect(tiempos.inferenciaMs).toBeGreaterThanOrEqual(0);
    expect(tiempos.envioMs).toBeGreaterThanOrEqual(5);
    expect(tiempos.respuestaMs).toBeGreaterThanOrEqual(0);
    expect(tiempos.totalMs).toBe(
      tiempos.observacionMs + tiempos.inferenciaMs + tiempos.envioMs + tiempos.respuestaMs
    );
  });
});