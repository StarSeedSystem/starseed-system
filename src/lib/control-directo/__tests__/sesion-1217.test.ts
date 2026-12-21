import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  SesionControl,
  tipoEventoSesion,
  OrdenEjecucion,
  TiemposAccion,
  PlanificadorFalso,
  crearPlanificadorFalso,
  DecisionDecisor,
  EstadoSesion,
  ResultadoSesion,
} from "../sesion";

describe("sesion · tipos básicos", () => {
  it("define tipos de evento de sesión", () => {
    expect(tipoEventoSesion.inicio).toBe("inicio");
    expect(tipoEventoSesion.ordenRecibida).toBe("ordenRecibida");
    expect(tipoEventoSesion.ordenEjecutada).toBe("ordenEjecutada");
    expect(tipoEventoSesion.decisorConsultado).toBe("decisorConsultado");
    expect(tipoEventoSesion.pausada).toBe("pausada");
    expect(tipoEventoSesion.detenida).toBe("detenida");
    expect(tipoEventoSesion.error).toBe("error");
  });
});

describe("sesion · PlanificadorFalso", () => {
  it("escribe órdenes en flujo línea por línea", async () => {
    const planificador = crearPlanificadorFalso([
      "click #btn-enviar",
      "type #input-texto hola mundo",
      "press Enter",
      "done",
    ]);

    const ordenes: string[] = [];
    for await (const orden of planificador.generar("enviar mensaje")) {
      ordenes.push(orden);
    }

    expect(ordenes).toEqual([
      "click #btn-enviar",
      "type #input-texto hola mundo",
      "press Enter",
      "done",
    ]);
  });

  it("devuelve array vacío si no hay plan", async () => {
    const planificador = crearPlanificadorFalso([]);
    const ordenes: string[] = [];
    for await (const orden of planificador.generar("nada")) {
      ordenes.push(orden);
    }
    expect(ordenes).toEqual([]);
  });
});

describe("sesion · DecisionDecisor", () => {
  it("responde preguntas cerradas del decisor", () => {
    const decision: DecisionDecisor = {
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    };
    expect(decision.esParaMi).toBe(true);
    expect(decision.yaHecho).toBe(false);
  });
});

describe("sesion · TiemposAccion", () => {
  it("registra los seis tiempos por acción", () => {
    const tiempos: TiemposAccion = {
      observacion: 10,
      transporte: 5,
      inferencia: 50,
      envio: 2,
      respuesta: 30,
      retorno: 3,
    };
    expect(tiempos.observacion).toBe(10);
    expect(tiempos.inferencia).toBe(50);
  });
});

describe("sesion · SesionControl", () => {
  let sesion: SesionControl;
  let planificadorFalso: PlanificadorFalso;
  let decisorMock: ReturnType<typeof vi.fn>;
  let compuertaMock: ReturnType<typeof vi.fn>;
  let ejecutorMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    planificadorFalso = crearPlanificadorFalso([
      "click 10 20",
      'type "prueba"',
      "done",
    ]);

    decisorMock = vi.fn().mockResolvedValue({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });

    compuertaMock = vi.fn().mockResolvedValue({
      ejecutar: true,
      modo: "conducir",
      requiereConfirmacion: false,
    });

    ejecutorMock = vi.fn().mockResolvedValue({ ok: true });

    sesion = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaMock,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
      dobleEscActivo: false,
      entradaUsuarioActiva: false,
    });
  });

  it("inicia sesión y procesa petición simple", async () => {
    const resultado = await sesion.iniciar("click en botón");

    expect(resultado.estado).toBe("completada");
    expect(resultado.ordenesEjecutadas.length).toBeGreaterThan(0);
    expect(decisorMock).toHaveBeenCalled();
    expect(compuertaMock).toHaveBeenCalled();
    expect(ejecutorMock).toHaveBeenCalled();
  });

  it("ejecuta órdenes instantáneas (reflejo) sin pasar por planificador", async () => {
    const generarMock = vi.fn().mockImplementation(async function* () {});
    const planificadorVacio: PlanificadorFalso = {
      ordenesPredefinidas: [],
      llamadas: [],
      generar: generarMock,
    };
    const sesionReflejo = new SesionControl({
      planificador: planificadorVacio,
      decisor: decisorMock,
      compuerta: compuertaMock,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
    });

    const resultado = await sesionReflejo.iniciar("pestaña siguiente");

    expect(resultado.ordenesEjecutadas.some((o) => o.accion.tipo === "press" && o.origen === "reflejo")).toBe(true);
    expect(resultado.reflejo?.intencion).not.toBeNull();
    expect(generarMock).not.toHaveBeenCalled();
  });

  it("consulta al decisor para cada orden del planificador que toca la pantalla", async () => {
    await sesion.iniciar("plan de tres pasos");

    // `done` no toca la pantalla: no se le pregunta al decisor (Freefall solo puntúa lo que actúa).
    expect(decisorMock).toHaveBeenCalledTimes(2);
  });

  it("pasa cada orden por la compuerta antes de ejecutar", async () => {
    await sesion.iniciar("plan de tres pasos");

    expect(compuertaMock).toHaveBeenCalledTimes(3);
  });

  it("detiene la sesión si compuerta bloquea por doble Esc", async () => {
    const compuertaBloqueada = vi.fn().mockResolvedValue({
      ejecutar: false,
      modo: "conducir",
      requiereConfirmacion: false,
      motivo: "Parada de emergencia: doble Esc activado",
    });

    const sesionEsc = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaBloqueada,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
      dobleEscActivo: true,
    });

    const resultado = await sesionEsc.iniciar("cualquier cosa");

    expect(resultado.estado).toBe("detenida");
    expect(resultado.motivoDetencion).toContain("Esc");
  });

  it("pausa la sesión si entradaUsuarioActiva es true", async () => {
    const compuertaPausa = vi.fn().mockResolvedValue({
      ejecutar: false,
      modo: "conducir",
      requiereConfirmacion: false,
      motivo: "Tu entrada gana: pausa por actividad del usuario",
    });

    const sesionPausa = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaPausa,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
      entradaUsuarioActiva: true,
    });

    const resultado = await sesionPausa.iniciar("cualquier cosa");

    expect(resultado.estado).toBe("pausada");
    expect(resultado.motivoDetencion).toContain("entrada");
  });

  it("registra tiempos de cada acción ejecutada", async () => {
    const ejecutorConTiempos = vi.fn().mockResolvedValue({
      ok: true,
      tiempos: {
        observacion: 10,
        transporte: 5,
        inferencia: 50,
        envio: 2,
        respuesta: 30,
        retorno: 3,
      },
    });

    const sesionTiempos = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaMock,
      ejecutor: ejecutorConTiempos,
      modo: "conducir",
      nivelDestino: "controlar",
    });

    const resultado = await sesionTiempos.iniciar("plan de tres pasos");

    expect(resultado.tiemposPorOrden.length).toBe(3);
    expect(resultado.tiemposPorOrden[0]).toHaveProperty("observacion");
    expect(resultado.tiemposPorOrden[0]).toHaveProperty("inferencia");
    expect(resultado.tiemposPorOrden[0]).toHaveProperty("retorno");
  });

  it("maneja modo ensayo: no ejecuta, solo planea", async () => {
    const compuertaEnsayo = vi.fn().mockResolvedValue({
      ejecutar: false,
      modo: "ensayo",
      requiereConfirmacion: false,
      motivo: "Modo ensayo: solo planea, no ejecuta",
    });

    const sesionEnsayo = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaEnsayo,
      ejecutor: ejecutorMock,
      modo: "ensayo",
      nivelDestino: "controlar",
    });

    const resultado = await sesionEnsayo.iniciar("plan en ensayo");

    expect(resultado.estado).toBe("completada");
    expect(ejecutorMock).not.toHaveBeenCalled();
  });

  it("maneja modo guía: solo permite señalar y tinta", async () => {
    const compuertaGuia = vi.fn().mockImplementation((accion: { tipo: string }) => {
      if (["point", "circle", "arrow", "highlight", "inspect"].includes(accion.tipo)) {
        return Promise.resolve({ ejecutar: true, modo: "guia", requiereConfirmacion: false });
      }
      return Promise.resolve({
        ejecutar: false,
        modo: "guia",
        requiereConfirmacion: false,
        motivo: "Modo guía: solo señalar y tinta, no actúa",
      });
    });

    const planificadorGuia = crearPlanificadorFalso(["point 10 20", "click 10 20", "done"]);
    const sesionGuia = new SesionControl({
      planificador: planificadorGuia,
      decisor: decisorMock,
      compuerta: compuertaGuia,
      ejecutor: ejecutorMock,
      modo: "guia",
      nivelDestino: "ver",
    });

    const resultado = await sesionGuia.iniciar("guía visual");

    expect(resultado.ordenesEjecutadas.filter((o) => o.ejecutada).length).toBe(1); // solo point
  });

  it("devuelve error si ejecutor falla", async () => {
    const ejecutorError = vi.fn().mockRejectedValue(new Error("Fallo de ejecución"));

    const sesionError = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorMock,
      compuerta: compuertaMock,
      ejecutor: ejecutorError,
      modo: "conducir",
      nivelDestino: "controlar",
    });

    const resultado = await sesionError.iniciar("plan que falla");

    expect(resultado.estado).toBe("error");
    expect(resultado.error).toContain("Fallo de ejecución");
  });

  it("detiene si decisor dice 'yaHecho'", async () => {
    const decisorHecho = vi.fn().mockResolvedValue({
      esParaMi: true,
      yaHecho: true,
      esRiesgoso: false,
      planViejo: false,
    });

    const sesionHecho = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorHecho,
      compuerta: compuertaMock,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
    });

    const resultado = await sesionHecho.iniciar("plan ya completado");

    expect(resultado.estado).toBe("completada");
    expect(resultado.motivoDetencion).toContain("hecho");
  });

  it("detiene si decisor dice 'planViejo'", async () => {
    const decisorViejo = vi.fn().mockResolvedValue({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: true,
    });

    const sesionViejo = new SesionControl({
      planificador: planificadorFalso,
      decisor: decisorViejo,
      compuerta: compuertaMock,
      ejecutor: ejecutorMock,
      modo: "conducir",
      nivelDestino: "controlar",
    });

    const resultado = await sesionViejo.iniciar("plan obsoleto");

    expect(resultado.estado).toBe("detenida");
    expect(resultado.motivoDetencion).toContain("viejo");
  });
});