// Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ControladorControlUI } from "../control-ui";
import { esPalabraDeParada } from "../voz-texto";
import { respuestaSiNo } from "../confirmacion-voz";

describe("voz parada - FVO1221F", () => {
  let controlador: ControladorControlUI;

  beforeEach(() => {
    vi.useFakeTimers();
    controlador = new ControladorControlUI({
      crear: vi.fn(),
      extra: {},
      leerAjustes: () => ({
        version: 1,
        primerUso: "elegido",
        modo: "fondo",
        conducirPermitido: false,
        orbe: { pulsar: "control-directo", mantener: "menu-astraura" },
        confirmaciones: { "esta-neurona": true, "neurona-cuenta": true, "nodo-privado": true, "nodo-publico": true, "servidor-privado": true, "servidor-publico": true },
        cuentaAtras: 10,
        capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "local" },
        umbralDecisor: 0.6,
        limites: { turnos: 6, segundos: 120 },
        destinos: { "esta-neurona": "controlar", "neurona-cuenta": "controlar", "nodo-privado": "ver", "nodo-publico": "ninguno", "servidor-privado": "ver", "servidor-publico": "ninguno" },
        transporte: "auto",
        companero: { mostrar: true, velocidad: "normal" },
        consentimiento: { receptores: [], aceptadoEn: "" },
        voz: { pulsarParaHablar: true, idioma: "es", soloLocal: true, hablarRespuestas: false, motorVoz: null, velocidadVoz: 1.0 },
        atajos: { hablar: "say", abrir: "open", pararTodo: "esc esc", paradaExtra: null, confirmar: "enter", cancelar: "esc" },
        entrada: { tolerancia: "estandar", velocidad: "normal" },
        tinta: { dibujar: true, verDibujos: false, seguirCursor: true },
        privacidad: { soloLocal: false, compartir: "pantalla", seccion: null, appsExcluidas: [] },
        historial: { guardar: false, dias: 14 },
      }),
      guardarAjustes: vi.fn(),
      reloj: () => Date.now(),
    });
  });

  afterEach(() => {
    controlador.destruir();
    vi.useRealTimers();
  });

  describe("esPalabraDeParada (FVO1221A)", () => {
    it("reconoce palabras de parada exactas ES/EN", () => {
      expect(esPalabraDeParada("¡Para!")).toBe(true);
      expect(esPalabraDeParada("stop.")).toBe(true);
      expect(esPalabraDeParada("basta")).toBe(true);
      expect(esPalabraDeParada("detente")).toBe(true);
      expect(esPalabraDeParada("alto")).toBe(true);
      expect(esPalabraDeParada("cancel")).toBe(true);
      expect(esPalabraDeParada("cancelar")).toBe(true);
      expect(esPalabraDeParada("halt")).toBe(true);
      expect(esPalabraDeParada("enough")).toBe(true);
      expect(esPalabraDeParada("cease")).toBe(true);
    });

    it("NO para con frases que contienen la palabra pero no son órdenes de parada", () => {
      expect(esPalabraDeParada("para qué sirve esto")).toBe(false);
      expect(esPalabraDeParada("para abrir el archivo")).toBe(false);
      expect(esPalabraDeParada("stop doing that")).toBe(false);
      expect(esPalabraDeParada("detente un momento")).toBe(false);
    });

    it("devuelve false para texto vacío", () => {
      expect(esPalabraDeParada("")).toBe(false);
      expect(esPalabraDeParada("   ")).toBe(false);
    });
  });

  describe("respuestaSiNo (FPA1221D)", () => {
    it("reconoce afirmaciones", () => {
      expect(respuestaSiNo("sí")).toBe("si");
      expect(respuestaSiNo("si")).toBe("si");
      expect(respuestaSiNo("vale")).toBe("si");
      expect(respuestaSiNo("adelante")).toBe("si");
      expect(respuestaSiNo("hazlo")).toBe("si");
      expect(respuestaSiNo("yes")).toBe("si");
      expect(respuestaSiNo("go ahead")).toBe("si");
      expect(respuestaSiNo("de acuerdo")).toBe("si");
      expect(respuestaSiNo("claro")).toBe("si");
      expect(respuestaSiNo("por supuesto")).toBe("si");
      expect(respuestaSiNo("sí, hazlo")).toBe("si");
      expect(respuestaSiNo("vale, adelante")).toBe("si");
    });

    it("reconoce negaciones", () => {
      expect(respuestaSiNo("no")).toBe("no");
      expect(respuestaSiNo("no lo hagas")).toBe("no");
      expect(respuestaSiNo("no gracias")).toBe("no");
      expect(respuestaSiNo("stop")).toBe("no");
      expect(respuestaSiNo("cancel")).toBe("no");
      expect(respuestaSiNo("para")).toBe("no");
      expect(respuestaSiNo("never mind")).toBe("no");
      expect(respuestaSiNo("no, para")).toBe("no");
    });

    it("devuelve null para frases ambiguas", () => {
      expect(respuestaSiNo("sí pero no")).toBeNull();
      expect(respuestaSiNo("quizá")).toBeNull();
      expect(respuestaSiNo("maybe")).toBeNull();
      expect(respuestaSiNo("")).toBeNull();
    });
  });

  function crearControlFalso(detenerMock: ReturnType<typeof vi.fn>, confirmarMock?: ReturnType<typeof vi.fn>) {
    return {
      ejecutar: vi.fn().mockResolvedValue({ final: "done", plan: [], dicho: [], resumen: "", mensaje: "", pendiente: null, tokens: 0 }),
      confirmar: confirmarMock ?? vi.fn(),
      reanudar: vi.fn(),
      detener: detenerMock,
      registrarEsc: vi.fn(),
      registrarEntradaUsuario: vi.fn(),
      parada: { activa: false },
      resultado: { tokens: 0 },
    };
  }

  function configurarControlador(controlFalso: ReturnType<typeof crearControlFalso>) {
    controlador = new ControladorControlUI({
      crear: vi.fn().mockResolvedValue(controlFalso),
      extra: {},
      leerAjustes: () => ({
        version: 1,
        primerUso: "elegido",
        modo: "fondo",
        conducirPermitido: false,
        orbe: { pulsar: "control-directo", mantener: "menu-astraura" },
        confirmaciones: { "esta-neurona": true, "neurona-cuenta": true, "nodo-privado": true, "nodo-publico": true, "servidor-privado": true, "servidor-publico": true },
        cuentaAtras: 10,
        capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "local" },
        umbralDecisor: 0.6,
        limites: { turnos: 6, segundos: 120 },
        destinos: { "esta-neurona": "controlar", "neurona-cuenta": "controlar", "nodo-privado": "ver", "nodo-publico": "ninguno", "servidor-privado": "ver", "servidor-publico": "ninguno" },
        transporte: "auto",
        companero: { mostrar: true, velocidad: "normal" },
        consentimiento: { receptores: [], aceptadoEn: "" },
        voz: { pulsarParaHablar: true, idioma: "es", soloLocal: true, hablarRespuestas: false, motorVoz: null, velocidadVoz: 1.0 },
        atajos: { hablar: "say", abrir: "open", pararTodo: "esc esc", paradaExtra: null, confirmar: "enter", cancelar: "esc" },
        entrada: { tolerancia: "estandar", velocidad: "normal" },
        tinta: { dibujar: true, verDibujos: false, seguirCursor: true },
        privacidad: { soloLocal: false, compartir: "pantalla", seccion: null, appsExcluidas: [] },
        historial: { guardar: false, dias: 14 },
      }),
      guardarAjustes: vi.fn(),
      reloj: () => Date.now(),
    });
    // Asignar control falso directamente para evitar esperar cargarMotor/opcionesDeAjustes
    (controlador as any).control = controlFalso;
  }

  describe("Parada por voz durante sesión corriendo", () => {
    it("llama a detener una vez cuando llega transcripción 'para' en estado corriendo", async () => {
      const detenerMock = vi.fn();
      const controlFalso = crearControlFalso(detenerMock);
      configurarControlador(controlFalso);

      // Forzar estado corriendo
      (controlador as any).poner({ corriendo: true, estado: "pensando", pendiente: null });
      expect(controlador.getSnapshot().corriendo).toBe(true);

      await controlador.procesarTranscripcionVoz?.("para");

      expect(detenerMock).toHaveBeenCalledTimes(1);
      expect(detenerMock).toHaveBeenCalledWith("Parada por voz");
    });

    it("no hace nada cuando no hay sesión corriendo", async () => {
      const detenerMock = vi.fn();
      const controlFalso = crearControlFalso(detenerMock);
      configurarControlador(controlFalso);

      // Estado por defecto: no corriendo
      await controlador.procesarTranscripcionVoz?.("para");

      expect(detenerMock).not.toHaveBeenCalled();
    });

    it("no para con 'para qué sirve' durante sesión corriendo", async () => {
      const detenerMock = vi.fn();
      const controlFalso = crearControlFalso(detenerMock);
      configurarControlador(controlFalso);

      (controlador as any).poner({ corriendo: true, estado: "pensando", pendiente: null });
      expect(controlador.getSnapshot().corriendo).toBe(true);

      await controlador.procesarTranscripcionVoz?.("para qué sirve esto");

      expect(detenerMock).not.toHaveBeenCalled();
    });
  });

  describe("Respuesta sí/no por voz con pastilla visible", () => {
    it("llama a confirmar(true) con 'sí, hazlo' cuando hay pastilla pendiente", async () => {
      const confirmarMock = vi.fn().mockResolvedValue({ final: "done", plan: [], dicho: [], resumen: "", mensaje: "", pendiente: null, tokens: 0 });
      const controlFalso = crearControlFalso(vi.fn(), confirmarMock);
      configurarControlador(controlFalso);

      // Simular estado con pastilla pendiente (needs_confirmation)
      (controlador as any).poner({
        corriendo: false,
        pendiente: { linea: "click #1", razon: "confirmar", objetivo: null },
        final: "needs_confirmation",
        estado: "esperando",
      });

      await controlador.procesarTranscripcionVoz?.("sí, hazlo");

      expect(confirmarMock).toHaveBeenCalledTimes(1);
      expect(confirmarMock).toHaveBeenCalledWith(true);
    });

    it("llama a confirmar(false) con 'no' cuando hay pastilla pendiente", async () => {
      const confirmarMock = vi.fn().mockResolvedValue({ final: "done", plan: [], dicho: [], resumen: "", mensaje: "", pendiente: null, tokens: 0 });
      const controlFalso = crearControlFalso(vi.fn(), confirmarMock);
      configurarControlador(controlFalso);

      (controlador as any).poner({
        corriendo: false,
        pendiente: { linea: "click #1", razon: "confirmar", objetivo: null },
        final: "needs_confirmation",
        estado: "esperando",
      });

      await controlador.procesarTranscripcionVoz?.("no");

      expect(confirmarMock).toHaveBeenCalledTimes(1);
      expect(confirmarMock).toHaveBeenCalledWith(false);
    });

    it("no hace nada sin pastilla pendiente", async () => {
      const confirmarMock = vi.fn();
      const controlFalso = crearControlFalso(vi.fn(), confirmarMock);
      configurarControlador(controlFalso);

      // Sin pastilla pendiente
      (controlador as any).poner({
        corriendo: true,
        pendiente: null,
        final: null,
        estado: "pensando",
      });

      await controlador.procesarTranscripcionVoz?.("sí, hazlo");

      expect(confirmarMock).not.toHaveBeenCalled();
    });
  });

  describe("Barge-in: interrumpir voz de Astraura al hablar encima", () => {
    it("activa barge-in cuando hay respuesta hablada (dicho no null) y llega transcripción", async () => {
      const controlFalso = crearControlFalso(vi.fn());
      configurarControlador(controlFalso);

      // Simular estado con respuesta hablada en curso
      (controlador as any).poner({
        corriendo: true,
        pendiente: null,
        final: null,
        estado: "actuando",
        dicho: "Hola, ¿en qué puedo ayudarte?",
      });

      // Espiar el método privado activarBargeIn
      const activarSpy = vi.spyOn(controlador as any, "activarBargeIn");

      await controlador.procesarTranscripcionVoz?.("qué hora es");

      expect(activarSpy).toHaveBeenCalledTimes(1);
    });

    it("NO activa barge-in si no hay respuesta hablada (dicho es null)", async () => {
      const controlFalso = crearControlFalso(vi.fn());
      configurarControlador(controlFalso);

      (controlador as any).poner({
        corriendo: true,
        pendiente: null,
        final: null,
        estado: "pensando",
        dicho: null,
      });

      const activarSpy = vi.spyOn(controlador as any, "activarBargeIn");

      await controlador.procesarTranscripcionVoz?.("qué hora es");

      expect(activarSpy).not.toHaveBeenCalled();
    });

    it("desactiva barge-in al detener la sesión", async () => {
      const detenerMock = vi.fn();
      const controlFalso = crearControlFalso(detenerMock);
      configurarControlador(controlFalso);

      (controlador as any).poner({
        corriendo: true,
        pendiente: null,
        final: null,
        estado: "actuando",
        dicho: "Hola",
      });

      // Primero activar barge-in
      await controlador.procesarTranscripcionVoz?.("interrumpir");
      expect((controlador as any).bargeIn).not.toBeNull();

      // Luego detener
      controlador.detener("Prueba");
      expect((controlador as any).bargeIn).toBeNull();
    });
  });
});
