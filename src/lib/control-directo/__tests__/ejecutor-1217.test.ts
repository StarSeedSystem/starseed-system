import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AccionAgente, NivelBot } from "@/lib/mausbot/cursor-agente";
import type { DestinoControl, TipoDestino, NivelPermiso, MedioTransporte } from "../destinos";
import type { ModoCompuerta, AccionControl, CompuertaDecision } from "../compuerta";
import { limpiarSesiones } from "../ejecutor";

type EjecutorDeps = {
  mausbot?: {
    anunciarAccion: (accion: Omit<AccionAgente, "ts">) => void;
    puedeActuar: (opts: { deviceId: string; nivel?: NivelBot; reversible?: boolean }) => { ok: boolean; motivo?: string; requiereConfirmacion?: boolean };
  };
  nativo?: {
    controlEntrada: (sesion: string, sobre: string) => Promise<{ ok: boolean; motivo?: string }>;
    controlCapacidades: () => Promise<{ ok: boolean; valor?: string[] }>;
  };
  canal?: {
    mandarOrden: (para: string, nombre: string, args: Record<string, unknown>, opciones?: { nivel?: string; sesion?: string | null }) => Promise<{ tipo: "respuesta"; nonce: string; ok: boolean; motivo: string; resultado?: unknown }>;
    abrirSesion: (para: string, nivel: string) => Promise<{ ok: boolean; sessionId?: string }>;
  };
  compuerta?: {
    pasar: (accion: AccionControl, ctx: { modo: ModoCompuerta; nivelDestino: string; confirmacionPorDestino?: boolean; dobleEscActivo?: boolean; entradaUsuarioActiva?: boolean }) => CompuertaDecision;
  };
};

type Ejecutor = (orden: OrdenFreefall, destino: DestinoControl, deps: EjecutorDeps) => Promise<ResultadoEjecucion>;

interface OrdenFreefall {
  tipo: string;
  objetivo?: string;
  texto?: string;
  tecla?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  direccion?: "arriba" | "abajo" | "izquierda" | "derecha";
  url?: string;
  elemento?: string;
  nota?: string;
  reversible?: boolean;
}

interface ResultadoEjecucion {
  ok: boolean;
  motivo?: string;
  accionEjecutada?: string;
  requiereConfirmacion?: boolean;
}

const ordenesValidas = [
  "click", "type", "press", "drag", "scroll",
  "open", "point", "inspect", "say", "done",
  "circle", "arrow", "highlight"
] as const;

describe("ejecutor · tipos y validación", () => {
  it("define los tipos de orden válidos de Freefall", () => {
    expect(ordenesValidas).toContain("click");
    expect(ordenesValidas).toContain("type");
    expect(ordenesValidas).toContain("press");
    expect(ordenesValidas).toContain("drag");
    expect(ordenesValidas).toContain("scroll");
    expect(ordenesValidas).toContain("open");
    expect(ordenesValidas).toContain("point");
    expect(ordenesValidas).toContain("inspect");
    expect(ordenesValidas).toContain("say");
    expect(ordenesValidas).toContain("done");
    expect(ordenesValidas).toContain("circle");
    expect(ordenesValidas).toContain("arrow");
    expect(ordenesValidas).toContain("highlight");
  });
});

describe("ejecutor · destino: esta-neurona (dentro de StarSeed OS)", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      mausbot: {
        anunciarAccion: vi.fn(),
        puedeActuar: vi.fn().mockReturnValue({ ok: true, requiereConfirmacion: false }),
      },
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("rechaza orden si compuerta bloquea", async () => {
    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: false, 
      modo: "ensayo", 
      requiereConfirmacion: false, 
      motivo: "Modo ensayo: solo planea, no ejecuta" 
    });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("ensayo");
  });

  it("ejecuta click en DOM vía Mausbot", async () => {
    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn-enviar", reversible: false },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.mausbot!.anunciarAccion).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "click",
        etiqueta: "#btn-enviar",
        deviceId: "local",
      })
    );
  });

  it("ejecuta type en campo de texto vía Mausbot", async () => {
    const resultado = await ejecutor(
      { tipo: "type", objetivo: "#buscar", texto: "hola mundo" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.mausbot!.anunciarAccion).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "type",
        etiqueta: "#buscar",
        deviceId: "local",
      })
    );
  });

  it("ejecuta scroll vía Mausbot", async () => {
    const resultado = await ejecutor(
      { tipo: "scroll", objetivo: "#lista", direccion: "abajo" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.mausbot!.anunciarAccion).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "scroll",
        etiqueta: "#lista",
        deviceId: "local",
      })
    );
  });

  it("ejecuta point (señalar) en modo guía vía Mausbot", async () => {
    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: true, 
      modo: "guia", 
      requiereConfirmacion: false 
    });

    const resultado = await ejecutor(
      { tipo: "point", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.mausbot!.anunciarAccion).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "hover",
        etiqueta: "#btn",
        deviceId: "local",
      })
    );
  });

  it("ejecuta tinta (circle, arrow, highlight) en modo guía", async () => {
    deps.compuerta!.pasar.mockReturnValue({ 
      ejecutar: true, 
      modo: "guia", 
      requiereConfirmacion: false 
    });

    for (const tipo of ["circle", "arrow", "highlight"] as const) {
      const resultado = await ejecutor(
        { tipo, objetivo: "#elemento", x: 100, y: 200 },
        { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
        deps
      );
      expect(resultado.ok).toBe(true);
    }
  });

  it("devuelve capacidad no disponible para órdenes nativas (press, drag, open) en esta-neurona", async () => {
    for (const tipo of ["press", "drag", "open"] as const) {
      const resultado = await ejecutor(
        { tipo, objetivo: "#btn", tecla: "Enter" },
        { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
        deps
      );
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toContain("capacidad no disponible");
    }
  });

  it("respeta nivel de Mausbot: proponer requiere confirmación", async () => {
    deps.mausbot!.puedeActuar.mockReturnValueOnce({ ok: true, requiereConfirmacion: true });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn", reversible: false },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(resultado.requiereConfirmacion).toBe(true);
  });

  it("bloquea si Mausbot dice que no puede actuar", async () => {
    deps.mausbot!.puedeActuar.mockReturnValueOnce({ ok: false, motivo: "Permiso agent desactivado" });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("Permiso agent desactivado");
  });
});

describe("ejecutor · destino: esta-neurona (entrada nativa Tauri)", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      nativo: {
        controlEntrada: vi.fn().mockResolvedValue({ ok: true }),
        controlCapacidades: vi.fn().mockResolvedValue({ ok: true, valor: ["control_entrada"] }),
      },
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("ejecuta press (tecla) vía control_entrada nativo", async () => {
    const resultado = await ejecutor(
      { tipo: "press", tecla: "Enter" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.nativo!.controlEntrada).toHaveBeenCalled();
  });

  it("ejecuta drag vía control_entrada nativo", async () => {
    const resultado = await ejecutor(
      { tipo: "drag", x: 100, y: 100, dx: 50, dy: 50 },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.nativo!.controlEntrada).toHaveBeenCalled();
  });

  it("ejecuta open (abrir app) vía control_entrada nativo", async () => {
    const resultado = await ejecutor(
      { tipo: "open", url: "safari://" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.nativo!.controlEntrada).toHaveBeenCalled();
  });

  it("devuelve capacidad no disponible si comando nativo solo acepta sesiones remotas", async () => {
    deps.nativo!.controlCapacidades.mockResolvedValueOnce({ ok: true, valor: [] });

    const resultado = await ejecutor(
      { tipo: "press", tecla: "Enter" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("capacidad no disponible");
    expect(resultado.motivo).toContain("solo admite sesiones remotas");
  });
});

describe("ejecutor · destino: neurona-cuenta / nodo / servidor (control remoto)", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    limpiarSesiones();
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      canal: {
        mandarOrden: vi.fn().mockResolvedValue({ tipo: "respuesta", nonce: "abc", ok: true, motivo: "ok" }),
        abrirSesion: vi.fn().mockResolvedValue({ ok: true, sessionId: "sesion-123" }),
      },
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("abre sesión si no existe y manda orden", async () => {
    const destino: DestinoControl = {
      id: "neurona-123",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      destino,
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.canal!.abrirSesion).toHaveBeenCalledWith("neurona-123", "actuar");
    expect(deps.canal!.mandarOrden).toHaveBeenCalled();
  });

  it("reutiliza sesión existente", async () => {
    deps.canal!.abrirSesion.mockResolvedValueOnce({ ok: true, sessionId: "sesion-existente" });

    const destino: DestinoControl = {
      id: "neurona-123",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };

    await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      destino,
      deps
    );

    await ejecutor(
      { tipo: "type", objetivo: "#input", texto: "hola" },
      destino,
      deps
    );

    expect(deps.canal!.abrirSesion).toHaveBeenCalledTimes(1);
    expect(deps.canal!.mandarOrden).toHaveBeenCalledTimes(2);
  });

  it("traduce órdenes Freefall a acciones de control remoto", async () => {
    const destino: DestinoControl = {
      id: "neurona-123",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };

    await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      destino,
      deps
    );

    expect(deps.canal!.mandarOrden).toHaveBeenCalledWith(
      "neurona-123",
      "gesto",
      expect.objectContaining({ dedos: expect.any(Array) }),
      expect.objectContaining({ nivel: "actuar", sesion: "sesion-123" })
    );
  });

  it("devuelve error si canal falla", async () => {
    deps.canal!.mandarOrden.mockResolvedValueOnce({ 
      tipo: "respuesta", 
      nonce: "abc", 
      ok: false, 
      motivo: "sin-enlace" 
    });

    const destino: DestinoControl = {
      id: "neurona-123",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      destino,
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("sin-enlace");
  });

  it("respeta nivel de permiso del destino", async () => {
    const destino: DestinoControl = {
      id: "nodo-publico-1",
      tipo: "nodo-publico",
      nombre: "Nodo público",
      color: "#10B981",
      nivelPermiso: "ver",
      medioPreferido: "servidor",
      requiereConsentimiento: true,
      soloContenedorAislado: true,
    };

    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: false, 
      modo: "conducir", 
      requiereConfirmacion: false, 
      motivo: "Nivel destino 'ver' insuficiente" 
    });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      destino,
      deps
    );

    expect(resultado.ok).toBe(false);
  });
});

describe("ejecutor · say y done (órdenes de flujo)", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("say devuelve ok sin efecto lateral (es informativo)", async () => {
    const resultado = await ejecutor(
      { tipo: "say", nota: "Acción completada" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(resultado.accionEjecutada).toBe("say");
  });

  it("done devuelve ok y marca fin de plan", async () => {
    const resultado = await ejecutor(
      { tipo: "done" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(resultado.accionEjecutada).toBe("done");
  });
});

describe("ejecutor · inspección y accesibilidad", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      mausbot: {
        anunciarAccion: vi.fn(),
        puedeActuar: vi.fn().mockReturnValue({ ok: true, requiereConfirmacion: false }),
      },
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("inspect en modo conducir devuelve info del elemento", async () => {
    const resultado = await ejecutor(
      { tipo: "inspect", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
  });

  it("press #N (accesibilidad) via nativo", async () => {
    deps.nativo = {
      controlEntrada: vi.fn().mockResolvedValue({ ok: true }),
      controlCapacidades: vi.fn().mockResolvedValue({ ok: true, valor: ["control_entrada"] }),
    };
    deps.mausbot = undefined;

    const resultado = await ejecutor(
      { tipo: "press", elemento: "#3" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(true);
    expect(deps.nativo!.controlEntrada).toHaveBeenCalled();
  });
});

describe("ejecutor · parada de emergencia y seguridad", () => {
  let deps: EjecutorDeps;
  let ejecutor: Ejecutor;

  beforeEach(async () => {
    const mod = await import("../ejecutor");
    ejecutor = mod.ejecutarOrden;
    
    deps = {
      mausbot: {
        anunciarAccion: vi.fn(),
        puedeActuar: vi.fn().mockReturnValue({ ok: true, requiereConfirmacion: false }),
      },
      compuerta: {
        pasar: vi.fn().mockReturnValue({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
      },
    };
  });

  it("bloquea si dobleEscActivo", async () => {
    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: false, 
      modo: "conducir", 
      requiereConfirmacion: false, 
      motivo: "Parada de emergencia: doble Esc activado" 
    });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("Esc");
  });

  it("bloquea si entradaUsuarioActiva", async () => {
    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: false, 
      modo: "conducir", 
      requiereConfirmacion: false, 
      motivo: "Tu entrada gana: pausa por actividad del usuario" 
    });

    const resultado = await ejecutor(
      { tipo: "click", objetivo: "#btn" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("entrada");
  });

  it("bloquea campos de contraseña", async () => {
    deps.compuerta!.pasar.mockReturnValueOnce({ 
      ejecutar: false, 
      modo: "conducir", 
      requiereConfirmacion: false, 
      motivo: "Campo de contraseña o seguro: nunca se lee ni escribe" 
    });

    const resultado = await ejecutor(
      { tipo: "type", objetivo: 'input[type="password"]', texto: "secreto" },
      { id: "local", tipo: "esta-neurona", nombre: "Local", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
      deps
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("contraseña");
  });
});