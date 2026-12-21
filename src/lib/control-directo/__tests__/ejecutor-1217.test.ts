import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  ejecutarOrden,
  __setPuertosMock,
  __resetPuertos,
  type OrdenGramatica,
  type ContextoEjecucion,
  type DestinoEjecucion,
  type PuertoMausbot,
  type PuertoNativo,
  type PuertoCanalRemoto,
  ordenAMausbot,
  ordenANativo,
  ordenACanalRemoto,
  esReversible,
  nivelPermite,
} from "../ejecutor";
import type { AccionAgente, NivelBot } from "@/lib/mausbot/cursor-agente";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";
import type { Args, DefAccion } from "@/lib/control-remoto/niveles";

describe("ejecutor · utilidades puras", () => {
  describe("esReversible", () => {
    it("marca click como reversible", () => {
      expect(esReversible({ tipo: "click", objetivo: "#btn" })).toBe(true);
    });
    it("marca scroll como reversible", () => {
      expect(esReversible({ tipo: "scroll", objetivo: "#lista", direccion: "abajo" })).toBe(true);
    });
    it("marca hover como reversible", () => {
      expect(esReversible({ tipo: "hover", objetivo: "#menu" })).toBe(true);
    });
    it("marca open como reversible", () => {
      expect(esReversible({ tipo: "open", url: "/ruta" })).toBe(true);
    });
    it("marca point como reversible", () => {
      expect(esReversible({ tipo: "point", objetivo: "#btn" })).toBe(true);
    });
    it("marca inspect como reversible", () => {
      expect(esReversible({ tipo: "inspect", objetivo: "#btn" })).toBe(true);
    });
    it("marca circle como reversible", () => {
      expect(esReversible({ tipo: "circle", objetivo: "#btn" })).toBe(true);
    });
    it("marca arrow como reversible", () => {
      expect(esReversible({ tipo: "arrow", desde: "#a", hasta: "#b" })).toBe(true);
    });
    it("marca highlight como reversible", () => {
      expect(esReversible({ tipo: "highlight", objetivo: "#btn" })).toBe(true);
    });
    it("marca type como NO reversible", () => {
      expect(esReversible({ tipo: "type", objetivo: "#input", texto: "hola" })).toBe(false);
    });
    it("marca press como NO reversible", () => {
      expect(esReversible({ tipo: "press", tecla: "Enter" })).toBe(false);
    });
    it("marca drag como NO reversible", () => {
      expect(esReversible({ tipo: "drag", desde: "#a", hasta: "#b" })).toBe(false);
    });
    it("marca say como NO reversible", () => {
      expect(esReversible({ tipo: "say", texto: "hola" })).toBe(false);
    });
    it("marca done como NO reversible", () => {
      expect(esReversible({ tipo: "done", nota: "fin" })).toBe(false);
    });
  });

  describe("nivelPermite", () => {
    it("respeta jerarquía ver < controlar < modificar < administrar", () => {
      expect(nivelPermite("ver", "ver")).toBe(true);
      expect(nivelPermite("ver", "controlar")).toBe(false);
      expect(nivelPermite("controlar", "ver")).toBe(true);
      expect(nivelPermite("controlar", "controlar")).toBe(true);
      expect(nivelPermite("controlar", "modificar")).toBe(false);
      expect(nivelPermite("modificar", "controlar")).toBe(true);
      expect(nivelPermite("modificar", "modificar")).toBe(true);
      expect(nivelPermite("modificar", "administrar")).toBe(false);
      expect(nivelPermite("administrar", "modificar")).toBe(true);
      expect(nivelPermite("administrar", "administrar")).toBe(true);
    });
  });

  describe("ordenAMausbot", () => {
    it("mapea click a acción Mausbot", () => {
      const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
      const accion = ordenAMausbot(orden, "device-1", "proponer", true);
      expect(accion).not.toBeNull();
      expect(accion!.tipo).toBe("click");
      expect(accion!.etiqueta).toBe("Click en #btn");
      expect(accion!.deviceId).toBe("device-1");
      expect(accion!.nivel).toBe("proponer");
      expect(accion!.reversible).toBe(true);
    });

    it("mapea type a acción Mausbot", () => {
      const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola" };
      const accion = ordenAMausbot(orden, "device-1", "aplicar", false);
      expect(accion).not.toBeNull();
      expect(accion!.tipo).toBe("type");
      expect(accion!.etiqueta).toBe("Escribe en #input");
    });

    it("mapea scroll a acción Mausbot", () => {
      const orden: OrdenGramatica = { tipo: "scroll", objetivo: "#lista", direccion: "arriba" };
      const accion = ordenAMausbot(orden, "device-1", "aplicar-bajo", true);
      expect(accion).not.toBeNull();
      expect(accion!.tipo).toBe("scroll");
      expect(accion!.etiqueta).toBe("Scroll arriba en #lista");
    });

    it("mapea hover a acción Mausbot", () => {
      const orden: OrdenGramatica = { tipo: "hover", objetivo: "#menu" };
      const accion = ordenAMausbot(orden, "device-1", "proponer", true);
      expect(accion).not.toBeNull();
      expect(accion!.tipo).toBe("hover");
    });

    it("devuelve null para acciones no soportadas (press)", () => {
      const orden: OrdenGramatica = { tipo: "press", tecla: "Enter" };
      expect(ordenAMausbot(orden, "device-1", "proponer", true)).toBeNull();
    });

    it("devuelve null para acciones no soportadas (drag)", () => {
      const orden: OrdenGramatica = { tipo: "drag", desde: "#a", hasta: "#b" };
      expect(ordenAMausbot(orden, "device-1", "proponer", true)).toBeNull();
    });

    it("devuelve null para acciones no soportadas (open)", () => {
      const orden: OrdenGramatica = { tipo: "open", url: "/ruta" };
      expect(ordenAMausbot(orden, "device-1", "proponer", true)).toBeNull();
    });
  });

  describe("ordenANativo", () => {
    it("mapea click a gesto nativo", () => {
      const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
      const res = ordenANativo(orden);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("gesto");
      expect(res!.args.dedos).toBeDefined();
    });

    it("mapea type a texto nativo", () => {
      const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola" };
      const res = ordenANativo(orden);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("texto");
      expect(res!.args.texto).toBe("hola");
    });

    it("mapea press a tecla nativo", () => {
      const orden: OrdenGramatica = { tipo: "press", tecla: "Enter" };
      const res = ordenANativo(orden);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("tecla");
      expect(res!.args.cual).toBe("Enter");
    });

    it("mapea drag a gesto nativo", () => {
      const orden: OrdenGramatica = { tipo: "drag", desde: "#a", hasta: "#b" };
      const res = ordenANativo(orden);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("gesto");
    });

    it("mapea scroll a gesto nativo", () => {
      const orden: OrdenGramatica = { tipo: "scroll", objetivo: "#lista", direccion: "abajo" };
      const res = ordenANativo(orden);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("gesto");
    });

    it("devuelve null para acciones no mapeadas (open)", () => {
      const orden: OrdenGramatica = { tipo: "open", url: "/ruta" };
      expect(ordenANativo(orden)).toBeNull();
    });

    it("devuelve null para acciones no mapeadas (say)", () => {
      const orden: OrdenGramatica = { tipo: "say", texto: "hola" };
      expect(ordenANativo(orden)).toBeNull();
    });
  });

  describe("ordenACanalRemoto", () => {
    const defGesto: DefAccion = {
      nivel: "controlar",
      validar: (a) => (a.dedos ? { dedos: a.dedos, sigue: a.sigue } : null),
      que: "gesto",
    };

    it("valida y mapea orden click a gesto para canal remoto", () => {
      const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
      const res = ordenACanalRemoto(orden, defGesto);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("gesto");
      expect(res!.args.dedos).toBeDefined();
    });

    it("valida y mapea orden type a texto para canal remoto", () => {
      const defTexto: DefAccion = {
        nivel: "controlar",
        validar: (a) => (typeof a.texto === "string" ? { texto: a.texto } : null),
        que: "texto",
      };
      const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola" };
      const res = ordenACanalRemoto(orden, defTexto);
      expect(res).not.toBeNull();
      expect(res!.nombre).toBe("texto");
      expect(res!.args.texto).toBe("hola");
    });

    it("devuelve null si acción no mapeable", () => {
      const orden: OrdenGramatica = { tipo: "open", url: "/ruta" };
      const res = ordenACanalRemoto(orden, defGesto);
      expect(res).toBeNull();
    });

    it("devuelve null si validación falla", () => {
      const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
      const defInvalido: DefAccion = {
        nivel: "controlar",
        validar: () => null,
        que: "gesto",
      };
      const res = ordenACanalRemoto(orden, defInvalido);
      expect(res).toBeNull();
    });
  });
});

describe("ejecutor · destino OS (Mausbot)", () => {
  let mausbotMock: PuertoMausbot;
  let ctxBase: ContextoEjecucion;

  beforeEach(() => {
    mausbotMock = {
      puedeActuar: vi.fn().mockResolvedValue({ ok: true, requiereConfirmacion: false }),
      anunciarAccion: vi.fn(),
    };
    __setPuertosMock({ mausbot: mausbotMock });

    ctxBase = {
      destino: "os",
      dispositivoId: "device-test",
      modo: "conducir",
      nivelDestino: "controlar",
    };
  });

  afterEach(() => {
    __resetPuertos();
    vi.clearAllMocks();
  });

  it("ejecuta click en modo conducir con nivel controlar", async () => {
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(true);
    expect(res.destino).toBe("os");
    expect(mausbotMock.puedeActuar).toHaveBeenCalledWith({
      deviceId: "device-test",
      nivel: "aplicar",
      reversible: true,
    });
    expect(mausbotMock.anunciarAccion).toHaveBeenCalled();
  });

  it("usa nivel 'proponer' en modo ensayo", async () => {
    const ctx = { ...ctxBase, modo: "ensayo" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    // Modo ensayo bloquea en compuerta
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("ensayo");
  });

  it("usa nivel 'aplicar-bajo' en modo fondo", async () => {
    const ctx = { ...ctxBase, modo: "fondo" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(true);
    expect(mausbotMock.puedeActuar).toHaveBeenCalledWith(
      expect.objectContaining({ nivel: "aplicar-bajo" })
    );
  });

  it("bloquea si Mausbot no puede actuar (permiso denegado)", async () => {
    vi.mocked(mausbotMock.puedeActuar).mockResolvedValueOnce({ ok: false, motivo: "Permiso agent desactivado" });
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toBe("Permiso agent desactivado");
  });

  it("pide confirmación si Mausbot lo requiere", async () => {
    vi.mocked(mausbotMock.puedeActuar).mockResolvedValueOnce({ ok: true, requiereConfirmacion: true, motivo: "Acción no reversible" });
    const ctx = { ...ctxBase, modo: "fondo" as const };
    const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toBe("Requiere confirmación");
  });

  it("fallo si puerto Mausbot no está disponible", async () => {
    // Puertos explícitos vacíos: sin ellos se usarían los reales (carga perezosa).
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase, {});

    expect(res.ok).toBe(false);
    expect(res.motivo).toBe("Puerto Mausbot no disponible");
  });

  it("acciones no soportadas en Mausbot devuelven error", async () => {
    // Tab: un Return con el foco desconocido pide confirmación antes de llegar a Mausbot.
    const orden: OrdenGramatica = { tipo: "press", tecla: "Tab" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("no soportada en Mausbot");
  });
});

describe("ejecutor · destino neurona propia (Tauri nativo)", () => {
  let nativoMock: PuertoNativo;
  let ctxBase: ContextoEjecucion;

  beforeEach(() => {
    nativoMock = {
      disponible: vi.fn().mockReturnValue(false), // por defecto no disponible (requiere NAT1217B)
      controlEntrada: vi.fn().mockResolvedValue({ ok: true }),
    };
    __setPuertosMock({ nativo: nativoMock });

    ctxBase = {
      destino: "neurona-propia",
      modo: "conducir",
      nivelDestino: "controlar",
    };
  });

  afterEach(() => {
    __resetPuertos();
    vi.clearAllMocks();
  });

  it("devuelve 'capacidad no disponible' si nativo no está disponible", async () => {
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("Capacidad no disponible");
    expect(res.motivo).toContain("NAT1217B");
  });

  it("prepara comando nativo si está disponible", async () => {
    vi.mocked(nativoMock.disponible).mockReturnValueOnce(true);
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(true);
    expect(res.motivo).toContain("gesto");
    expect(res.detalle).toEqual(expect.objectContaining({ nombre: "gesto" }));
  });

  it("mapea type a comando texto nativo", async () => {
    vi.mocked(nativoMock.disponible).mockReturnValueOnce(true);
    const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola mundo" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.detalle).toEqual(expect.objectContaining({ nombre: "texto", args: { texto: "hola mundo" } }));
  });

  it("mapea press a comando tecla nativo", async () => {
    vi.mocked(nativoMock.disponible).mockReturnValueOnce(true);
    const orden: OrdenGramatica = { tipo: "press", tecla: "atras" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.detalle).toEqual(expect.objectContaining({ nombre: "tecla", args: { cual: "atras" } }));
  });

  it("devuelve error para acción no mapeada a nativo", async () => {
    vi.mocked(nativoMock.disponible).mockReturnValueOnce(true);
    const orden: OrdenGramatica = { tipo: "open", url: "/ruta" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("no mapeada a comando nativo");
  });
});

describe("ejecutor · destino otra neurona (canal remoto)", () => {
  let canalMock: PuertoCanalRemoto;
  let ctxBase: ContextoEjecucion;

  beforeEach(() => {
    canalMock = {
      mandarOrden: vi.fn().mockResolvedValue({ tipo: "respuesta", nonce: "abc", ok: true, motivo: "ok" }),
      abrirSesion: vi.fn().mockResolvedValue({ ok: true, token: "sesion-123" }),
      leerEstado: vi.fn().mockResolvedValue({ tipo: "respuesta", nonce: "abc", ok: true, motivo: "ok" }),
    };
    __setPuertosMock({ canalRemoto: canalMock });

    ctxBase = {
      destino: "otra-neurona",
      neuronaDestino: "neurona-destino-123",
      modo: "conducir",
      nivelDestino: "controlar",
    };
  });

  afterEach(() => {
    __resetPuertos();
    vi.clearAllMocks();
  });

  it("envía orden click a otra neurona (mapeado a gesto)", async () => {
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(true);
    expect(canalMock.mandarOrden).toHaveBeenCalledWith(
      "neurona-destino-123",
      "gesto",
      expect.objectContaining({ dedos: expect.any(Array) }),
      expect.objectContaining({ nivel: "controlar" })
    );
  });

  it("envía orden type a otra neurona (mapeado a texto)", async () => {
    const orden: OrdenGramatica = { tipo: "type", objetivo: "#input", texto: "hola" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(canalMock.mandarOrden).toHaveBeenCalledWith(
      "neurona-destino-123",
      "texto",
      expect.objectContaining({ texto: "hola" }),
      expect.any(Object)
    );
  });

  it("falla si falta neuronaDestino", async () => {
    const ctx = { ...ctxBase, neuronaDestino: undefined };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("Falta neuronaDestino");
  });

  it("falla si acción no existe en vocabulario remoto", async () => {
    const orden: OrdenGramatica = { tipo: "accion-inexistente", objetivo: "#btn" } as unknown as OrdenGramatica;
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("no existe en vocabulario");
  });

  it("hover existe en la gramática pero no en el vocabulario remoto", async () => {
    const orden: OrdenGramatica = { tipo: "hover", objetivo: "#menu" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("no existe en vocabulario");
    expect(canalMock.mandarOrden).not.toHaveBeenCalled();
  });

  it("falla si nivel destino insuficiente para la acción", async () => {
    const ctx = { ...ctxBase, nivelDestino: "ver" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("insuficiente");
  });

  it("propaga error si canal remoto devuelve fallo", async () => {
    vi.mocked(canalMock.mandarOrden).mockResolvedValueOnce({ tipo: "respuesta", nonce: "abc", ok: false, motivo: "sin-sesion" });
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(false);
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toBe("sin-sesion");
  });

  it("falla si canal remoto no está disponible", async () => {
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctxBase, {});

    expect(res.ok).toBe(false);
    expect(res.motivo).toBe("Canal remoto no disponible");
  });
});

describe("ejecutor · compuerta de seguridad integrada", () => {
  let mausbotMock: PuertoMausbot;
  let ctxBase: ContextoEjecucion;

  beforeEach(() => {
    mausbotMock = {
      puedeActuar: vi.fn().mockResolvedValue({ ok: true, requiereConfirmacion: false }),
      anunciarAccion: vi.fn(),
    };
    __setPuertosMock({ mausbot: mausbotMock });

    ctxBase = {
      destino: "os",
      dispositivoId: "device-test",
      modo: "conducir",
      nivelDestino: "controlar",
    };
  });

  afterEach(() => {
    __resetPuertos();
    vi.clearAllMocks();
  });

  it("bloquea en modo ensayo", async () => {
    const ctx = { ...ctxBase, modo: "ensayo" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("ensayo");
  });

  it("bloquea acciones de ejecución en modo guía", async () => {
    const ctx = { ...ctxBase, modo: "guia" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("guía");
  });

  it("permite point en modo guía", async () => {
    const ctx = { ...ctxBase, modo: "guia" as const };
    const orden: OrdenGramatica = { tipo: "point", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(true);
  });

  it("bloquea por doble Esc", async () => {
    const ctx = { ...ctxBase, dobleEscActivo: true };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("Esc");
  });

  it("bloquea por entrada de usuario activa", async () => {
    const ctx = { ...ctxBase, entradaUsuarioActiva: true };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("entrada");
  });

  it("bloquea campos de contraseña", async () => {
    const orden: OrdenGramatica = { tipo: "type", objetivo: 'input[type="password"]', texto: "secreto" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("contraseña");
  });

  it("pide confirmación para riesgo alto en modo conducir", async () => {
    const orden: OrdenGramatica = { tipo: "enviar", objetivo: "#form" };
    const res = await ejecutarOrden(orden, ctxBase);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toBe("Requiere confirmación del usuario");
    expect(res.detalle).toEqual(expect.objectContaining({ requiereConfirmacion: true, riesgo: "alto" }));
  });

  it("no pide confirmación si confirmacionPorDestino es false", async () => {
    const ctx = { ...ctxBase, confirmacionPorDestino: false };
    const orden: OrdenGramatica = { tipo: "borrar", objetivo: "#item" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(true);
    expect(res.ejecutado).toBe(true);
  });

  it("bloquea si nivel destino es 'ver' en modo fondo", async () => {
    const ctx = { ...ctxBase, modo: "fondo" as const, nivelDestino: "ver" as const };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ejecutado).toBe(false);
    expect(res.motivo).toContain("Nivel");
  });
});

describe("ejecutor · validación de entrada", () => {
  it("rechaza modo inválido", async () => {
    const ctx: ContextoEjecucion = {
      destino: "os",
      modo: "inventado" as unknown as ContextoEjecucion["modo"],
      nivelDestino: "controlar",
    };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("inválido");
  });

  it("rechaza nivel destino inválido", async () => {
    const ctx: ContextoEjecucion = {
      destino: "os",
      modo: "conducir",
      nivelDestino: "inventado" as unknown as ContextoEjecucion["nivelDestino"],
    };
    const orden: OrdenGramatica = { tipo: "click", objetivo: "#btn" };
    const res = await ejecutarOrden(orden, ctx);

    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("inválido");
  });
});