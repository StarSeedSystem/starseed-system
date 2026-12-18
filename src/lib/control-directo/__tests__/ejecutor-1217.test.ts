import { describe, it, expect, beforeEach, vi } from "vitest";
import type { OrdenFreefall, DestinoEjecucion, ResultadoEjecucion } from "../ejecutor";

describe("ejecutor · control directo", () => {
  let ejecutor: ReturnType<typeof import("../ejecutor").crearEjecutor>;
  let mockMausbot: { anunciarAccion: ReturnType<typeof vi.fn>; puedeActuar: ReturnType<typeof vi.fn> };
  let mockNativo: { control_entrada: ReturnType<typeof vi.fn>; disponible: ReturnType<typeof vi.fn> };
  let mockCanal: { mandarOrden: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockMausbot = {
      anunciarAccion: vi.fn(),
      puedeActuar: vi.fn().mockReturnValue({ ok: true, requiereConfirmacion: false }),
    };
    mockNativo = {
      control_entrada: vi.fn().mockResolvedValue({ ok: true }),
      disponible: vi.fn().mockReturnValue(true),
    };
    mockCanal = {
      mandarOrden: vi.fn().mockResolvedValue({ tipo: "respuesta", nonce: "test", ok: true, motivo: "ok" }),
    };

    const { crearEjecutor } = await import("../ejecutor");
    ejecutor = crearEjecutor({
      mausbot: mockMausbot,
      nativo: mockNativo,
      canal: mockCanal,
    });
  });

  describe("órdenes de ratón/teclado (dentro del OS → Mausbot)", () => {
    it("click → anuncia acción en Mausbot con rect y etiqueta", async () => {
      const orden: OrdenFreefall = { tipo: "click", x: 100, y: 200, etiqueta: "Botón Publicar" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "click", etiqueta: "Botón Publicar" })
      );
    });

    it("type → anuncia acción type en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "type", texto: "hola", etiqueta: "Campo búsqueda" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "type", etiqueta: "Campo búsqueda" })
      );
    });

    it("scroll → anuncia acción scroll en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "scroll", x: 0, y: -300, etiqueta: "Lista resultados" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "scroll", etiqueta: "Lista resultados" })
      );
    });

    it("drag → anuncia acción drag en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "drag", desdeX: 100, desdeY: 200, hastaX: 300, hastaY: 400, etiqueta: "Arrastrar archivo" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "click", etiqueta: "Arrastrar archivo" })
      );
    });

    it("press → anuncia acción press (tecla) en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "press", tecla: "Enter", etiqueta: "Confirmar" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "click", etiqueta: "Confirmar" })
      );
    });

    it("press #N (accesibilidad) → anuncia acción con etiqueta de accesibilidad", async () => {
      const orden: OrdenFreefall = { tipo: "press", accesibilidad: 3, etiqueta: "Botón accesible #3" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ etiqueta: "Botón accesible #3" })
      );
    });
  });

  describe("órdenes de tinta/modo guía (dentro del OS → Mausbot)", () => {
    it("circle → anuncia acción hover (señalar) en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "circle", x: 150, y: 250, radio: 50, etiqueta: "Señalar área" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "hover", etiqueta: "Señalar área" })
      );
    });

    it("arrow → anuncia acción hover (flecha) en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "arrow", desdeX: 100, desdeY: 100, hastaX: 300, hastaY: 300, etiqueta: "Flecha guía" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "hover", etiqueta: "Flecha guía" })
      );
    });

    it("highlight → anuncia acción hover (resaltar) en Mausbot", async () => {
      const orden: OrdenFreefall = { tipo: "highlight", x: 100, y: 100, ancho: 200, alto: 100, etiqueta: "Resaltar zona" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(mockMausbot.anunciarAccion).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: "hover", etiqueta: "Resaltar zona" })
      );
    });
  });

  describe("órdenes nativas (esta neurona → Tauri)", () => {
    it("open → llama a control_entrada nativo con acción open", async () => {
      const orden: OrdenFreefall = { tipo: "open", objetivo: "Safari", etiqueta: "Abrir Safari" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "nativo" });
      expect(resultado.ok).toBe(true);
      expect(mockNativo.control_entrada).toHaveBeenCalledWith(
        expect.objectContaining({ accion: "open", objetivo: "Safari" })
      );
    });

    it("say → llama a control_entrada nativo con acción say", async () => {
      const orden: OrdenFreefall = { tipo: "say", texto: "Hola mundo", etiqueta: "Decir hola" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "nativo" });
      expect(resultado.ok).toBe(true);
      expect(mockNativo.control_entrada).toHaveBeenCalledWith(
        expect.objectContaining({ accion: "say", texto: "Hola mundo" })
      );
    });

    it("inspect → llama a control_entrada nativo con acción inspect", async () => {
      const orden: OrdenFreefall = { tipo: "inspect", objetivo: "pantalla", etiqueta: "Inspeccionar pantalla" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "nativo" });
      expect(resultado.ok).toBe(true);
      expect(mockNativo.control_entrada).toHaveBeenCalledWith(
        expect.objectContaining({ accion: "inspect", objetivo: "pantalla" })
      );
    });

    it("done → llama a control_entrada nativo con acción done", async () => {
      const orden: OrdenFreefall = { tipo: "done", etiqueta: "Terminar tarea" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "nativo" });
      expect(resultado.ok).toBe(true);
      expect(mockNativo.control_entrada).toHaveBeenCalledWith(
        expect.objectContaining({ accion: "done" })
      );
    });

    it("devuelve 'capacidad no disponible' si el comando nativo solo acepta sesiones remotas", async () => {
      mockNativo.disponible.mockReturnValue(false);
      const orden: OrdenFreefall = { tipo: "open", objetivo: "Safari", etiqueta: "Abrir Safari" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "nativo" });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("capacidad no disponible");
      expect(resultado.detalle).toContain("solo admite sesiones remotas");
    });
  });

  describe("órdenes hacia otra neurona (canal control remoto)", () => {
    it("click → manda orden 'gesto' por el canal", async () => {
      const orden: OrdenFreefall = { tipo: "click", x: 100, y: 200, etiqueta: "Click en otra neurona" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "neurona", neuronaId: "neurona-2" });
      expect(resultado.ok).toBe(true);
      expect(mockCanal.mandarOrden).toHaveBeenCalledWith(
        "neurona-2",
        "gesto",
        expect.objectContaining({ dedos: expect.any(Array) }),
        expect.any(Object)
      );
    });

    it("type → manda orden 'texto' por el canal", async () => {
      const orden: OrdenFreefall = { tipo: "type", texto: "hola", etiqueta: "Escribir en otra neurona" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "neurona", neuronaId: "neurona-2" });
      expect(resultado.ok).toBe(true);
      expect(mockCanal.mandarOrden).toHaveBeenCalledWith(
        "neurona-2",
        "texto",
        expect.objectContaining({ texto: "hola" }),
        expect.any(Object)
      );
    });

    it("scroll → manda orden 'gesto' (deslizar) por el canal", async () => {
      const orden: OrdenFreefall = { tipo: "scroll", x: 0, y: -300, etiqueta: "Scroll en otra neurona" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "neurona", neuronaId: "neurona-2" });
      expect(resultado.ok).toBe(true);
      expect(mockCanal.mandarOrden).toHaveBeenCalledWith(
        "neurona-2",
        "gesto",
        expect.objectContaining({ dedos: expect.any(Array), sigue: false }),
        expect.any(Object)
      );
    });

    it("press → manda orden 'tecla' por el canal", async () => {
      const orden: OrdenFreefall = { tipo: "press", tecla: "Enter", etiqueta: "Tecla en otra neurona" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "neurona", neuronaId: "neurona-2" });
      expect(resultado.ok).toBe(true);
      expect(mockCanal.mandarOrden).toHaveBeenCalledWith(
        "neurona-2",
        "tecla",
        expect.objectContaining({ cual: "Enter" }),
        expect.any(Object)
      );
    });
  });

  describe("permisos y confirmaciones (Mausbot)", () => {
    it("si Mausbot dice 'requiereConfirmacion', el resultado lo refleja", async () => {
      mockMausbot.puedeActuar.mockReturnValue({ ok: true, requiereConfirmacion: true, motivo: "Nivel proponer" });
      const orden: OrdenFreefall = { tipo: "click", x: 100, y: 200, etiqueta: "Click" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(true);
      expect(resultado.requiereConfirmacion).toBe(true);
    });

    it("si Mausbot dice 'no ok', el resultado falla con motivo", async () => {
      mockMausbot.puedeActuar.mockReturnValue({ ok: false, motivo: "Permiso agent desactivado" });
      const orden: OrdenFreefall = { tipo: "click", x: 100, y: 200, etiqueta: "Click" };
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("Permiso agent desactivado");
    });
  });

  describe("orden desconocida", () => {
    it("devuelve error para tipo no reconocido", async () => {
      const orden = { tipo: "desconocido" } as OrdenFreefall;
      const resultado = await ejecutor.ejecutar(orden, { destino: "os", deviceId: "neurona-1" });
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toContain("desconocido");
    });
  });
});