/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { esPalabraDeParada } from "@/lib/control-directo/voz-texto";
import { respuestaSiNo } from "@/lib/control-directo/confirmacion-voz";
import { ControladorControlUI } from "@/lib/control-directo/control-ui";
import { procesarTranscripcionVoz } from "@/lib/control-directo/voz";
import { crearPlanificadorFalso } from "@/lib/control-directo/sesion";

describe("voz parada y barge-in (FVO1221F)", () => {
  let controlador: ControladorControlUI;
  let clock: ReturnType<typeof vi.useFakeTimers>;

  beforeEach(() => {
    clock = vi.useFakeTimers();
    const planificadorFalso = crearPlanificadorFalso([
      "say \"Hola, ¿en qué puedo ayudarte?\"",
      "done \"listo\"",
    ]);
    controlador = new ControladorControlUI({
      extra: {
        planificador: planificadorFalso,
      },
    });
  });

  afterEach(() => {
    clock.useRealTimers();
    controlador.destruir();
  });

  describe("esPalabraDeParada (FVO1221A)", () => {
    it("debe detectar 'para' como palabra de parada", () => {
      expect(esPalabraDeParada("para")).toBe(true);
    });

    it("debe detectar 'stop' como palabra de parada", () => {
      expect(esPalabraDeParada("stop")).toBe(true);
    });

    it("debe detectar 'detente' como palabra de parada", () => {
      expect(esPalabraDeParada("detente")).toBe(true);
    });

    it("NO debe detectar 'para qué sirve' como palabra de parada", () => {
      expect(esPalabraDeParada("para qué sirve")).toBe(false);
    });

    it("NO debe detectar 'parada' como palabra de parada", () => {
      expect(esPalabraDeParada("parada")).toBe(false);
    });
  });

  describe("respuestaSiNo (FPA1221D)", () => {
    it("debe devolver 'si' para 'sí, hazlo'", () => {
      expect(respuestaSiNo("sí, hazlo")).toBe("si");
    });

    it("debe devolver 'no' para 'no lo hagas'", () => {
      expect(respuestaSiNo("no lo hagas")).toBe("no");
    });

    it("debe devolver null para frases ambiguas", () => {
      expect(respuestaSiNo("quizá")).toBe(null);
    });
  });

  describe("procesarTranscripcionVoz - parada por voz", () => {
    it("transcripción 'para' durante corriendo → detener llamado una vez", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      // Simular estado corriendo
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("para", controlador);

      expect(resultado).toBe(true);
      expect(detenerSpy).toHaveBeenCalledTimes(1);
      expect(detenerSpy).toHaveBeenCalledWith("Parada por voz");
    });

    it("transcripción 'stop' durante corriendo → detener llamado", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("stop", controlador);

      expect(resultado).toBe(true);
      expect(detenerSpy).toHaveBeenCalledWith("Parada por voz");
    });

    it("transcripción 'detente' durante corriendo → detener llamado", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("detente", controlador);

      expect(resultado).toBe(true);
      expect(detenerSpy).toHaveBeenCalledWith("Parada por voz");
    });

    it("'para qué sirve' NO para la sesión", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("para qué sirve", controlador);

      expect(resultado).toBe(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });

    it("sin sesión corriendo, 'para' no hace nada", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      // No abrir ni poner corriendo=true

      const resultado = procesarTranscripcionVoz("para", controlador);

      expect(resultado).toBe(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });

    it("transcripción vacía no hace nada", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("", controlador);

      expect(resultado).toBe(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });

    it("transcripción solo ruido no hace nada", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true });

      const resultado = procesarTranscripcionVoz("[ruido]", controlador);

      expect(resultado).toBe(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });
  });

  describe("procesarTranscripcionVoz - confirmación por voz", () => {
    it("con pastilla visible, 'sí, hazlo' → confirmar(true)", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("sí, hazlo", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(true);
    });

    it("con pastilla visible, 'no lo hagas' → confirmar(false)", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("no lo hagas", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(false);
    });

    it("con pastilla visible, 'vale' → confirmar(true)", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("vale", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(true);
    });

    it("con pastilla visible, 'cancel' → confirmar(false)", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("cancel", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(false);
    });

    it("sin pastilla visible, 'sí' no llama a confirmar", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({ corriendo: true, pendiente: null });

      const resultado = procesarTranscripcionVoz("sí", controlador);

      expect(resultado).toBe(false);
      expect(confirmarSpy).not.toHaveBeenCalled();
    });

    it("frase ambigua 'quizá' no llama a confirmar", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("quizá", controlador);

      expect(resultado).toBe(false);
      expect(confirmarSpy).not.toHaveBeenCalled();
    });

    it("pastilla de pausa (no confirmación) no responde a voz", () => {
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "click 10 10", razon: "pausa: tu entrada gana", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("sí, hazlo", controlador);

      expect(resultado).toBe(false);
      expect(confirmarSpy).not.toHaveBeenCalled();
    });
  });

  describe("procesarTranscripcionVoz - prioridad confirmación sobre parada", () => {
    it("'para' durante confirmación rechaza la pastilla (respuestaSiNo trata 'para' como 'no')", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("para", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });

    it("'stop' durante confirmación rechaza la pastilla", () => {
      const detenerSpy = vi.spyOn(controlador, "detener");
      const confirmarSpy = vi.spyOn(controlador, "confirmar");
      controlador.abrir("orbe");
      controlador["poner"]({
        corriendo: true,
        pendiente: { linea: "borra mi cuenta", razon: "confirmación: acción irreversible", objetivo: null },
      });

      const resultado = procesarTranscripcionVoz("stop", controlador);

      expect(resultado).toBe(true);
      expect(confirmarSpy).toHaveBeenCalledWith(false);
      expect(detenerSpy).not.toHaveBeenCalled();
    });
  });
});