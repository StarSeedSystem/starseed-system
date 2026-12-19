import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  ejecutarOrden,
  ordenSoportada,
  __setEjecutorMausbot,
  __setEjecutorNativo,
  __setEjecutorRemoto,
  __setPuedeActuarMausbot,
  __resetMocks,
  type AccionAgenteMausbot,
  type ArgsNativo,
  type OrdenRemoto,
  type ResultadoEjecucion,
  type ContextoEjecutor,
} from "../ejecutor";
import type { DestinoControl } from "../destinos";

const destinoEstaNeurona: DestinoControl = {
  id: "local",
  tipo: "esta-neurona",
  nombre: "Esta neurona",
  color: "#00F0FF",
  nivelPermiso: "actuar",
  medioPreferido: "capa",
  requiereConsentimiento: false,
};

const destinoNeuronaCuenta: DestinoControl = {
  id: "neurona-123",
  tipo: "neurona-cuenta",
  nombre: "Neurona del salón",
  color: "#FFBF00",
  nivelPermiso: "actuar",
  medioPreferido: "wifi-direct",
  requiereConsentimiento: true,
};

const destinoNodoPublico: DestinoControl = {
  id: "nodo-publico-1",
  tipo: "nodo-publico",
  nombre: "Nodo comunidad Madrid",
  color: "#10B981",
  nivelPermiso: "ver",
  medioPreferido: "servidor",
  requiereConsentimiento: true,
  soloContenedorAislado: true,
};

const ctxLocal: ContextoEjecutor = { destino: destinoEstaNeurona, deviceId: "local" };
const ctxRemota: ContextoEjecutor = { destino: destinoNeuronaCuenta };
const ctxNodo: ContextoEjecutor = { destino: destinoNodoPublico };

function accionClick(objetivo = "#btn", reversible = true): AccionAgenteMausbot {
  return { tipo: "click", rect: { x: 10, y: 10, width: 100, height: 40 }, etiqueta: objetivo, deviceId: "local", reversible };
}

function accionType(objetivo = "#input", texto = "hola", reversible = true): AccionAgenteMausbot {
  return { tipo: "type", rect: { x: 10, y: 10, width: 200, height: 40 }, etiqueta: objetivo, deviceId: "local", reversible };
}

function accionNativo(sesion = "local", sobre = "sobre-firmado"): ArgsNativo {
  return { sesion, sobre };
}

function ordenRemota(para = "neurona-123", nombre = "click", args = { objetivo: "#btn" }, nivel: "ver" | "controlar" | "modificar" = "controlar"): OrdenRemoto {
  return { para, nombre, args, nivel, sesion: null };
}

beforeEach(() => {
  __resetMocks();
});

afterEach(() => {
  __resetMocks();
});

describe("ejecutor · ordenSoportada", () => {
  it("soporta órdenes DOM para esta-neurona", () => {
    expect(ordenSoportada({ tipo: "click", objetivo: "#btn" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "type", objetivo: "#input" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "scroll", objetivo: "#lista" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "hover", objetivo: "#menu" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "drag", objetivo: "#item" }, "esta-neurona")).toBe(true);
  });

  it("soporta órdenes nativas para esta-neurona", () => {
    expect(ordenSoportada({ tipo: "press", objetivo: "Enter" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "open", objetivo: "app" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "tecla", objetivo: "atras" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "volumen", objetivo: "multimedia" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "brillo", objetivo: "pantalla" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "texto", objetivo: "campo" }, "esta-neurona")).toBe(true);
    expect(ordenSoportada({ tipo: "gesto", objetivo: "pantalla" }, "esta-neurona")).toBe(true);
  });

  it("no soporta órdenes desconocidas para esta-neurona", () => {
    expect(ordenSoportada({ tipo: "inventado", objetivo: "#btn" }, "esta-neurona")).toBe(false);
    expect(ordenSoportada({ tipo: "pantalla-iniciar", objetivo: "" }, "esta-neurona")).toBe(false);
  });

  it("soporta órdenes remotas para neurona-cuenta", () => {
    expect(ordenSoportada({ tipo: "click", objetivo: "#btn" }, "neurona-cuenta")).toBe(true);
    expect(ordenSoportada({ tipo: "type", objetivo: "#input" }, "neurona-cuenta")).toBe(true);
    expect(ordenSoportada({ tipo: "press", objetivo: "Enter" }, "neurona-cuenta")).toBe(true);
    expect(ordenSoportada({ tipo: "pantalla-iniciar", objetivo: "" }, "neurona-cuenta")).toBe(true);
    expect(ordenSoportada({ tipo: "terminal-abrir", objetivo: "" }, "neurona-cuenta")).toBe(true);
  });

  it("soporta órdenes remotas para nodo-publico", () => {
    expect(ordenSoportada({ tipo: "click", objetivo: "#btn" }, "nodo-publico")).toBe(true);
    expect(ordenSoportada({ tipo: "pantalla-cuadro", objetivo: "" }, "nodo-publico")).toBe(true);
  });

  it("soporta órdenes remotas para servidor-privado", () => {
    expect(ordenSoportada({ tipo: "click", objetivo: "#btn" }, "servidor-privado")).toBe(true);
    expect(ordenSoportada({ tipo: "leer-aparato", objetivo: "" }, "servidor-privado")).toBe(true);
  });

  it("no soporta órdenes DOM para destinos remotos", () => {
    expect(ordenSoportada({ tipo: "hover", objetivo: "#menu" }, "neurona-cuenta")).toBe(false);
    expect(ordenSoportada({ tipo: "drag", objetivo: "#item" }, "nodo-publico")).toBe(false);
  });
});

describe("ejecutor · ejecutarOrden - destino esta-neurona (DOM → Mausbot)", () => {
  it("ejecuta click en DOM vía Mausbot", async () => {
    let recibida: AccionAgenteMausbot | null = null;
    __setEjecutorMausbot(async (a: AccionAgenteMausbot) => {
      recibida = a;
      return { ok: true };
    });
    __setPuedeActuarMausbot(async () => ({ ok: true, requiereConfirmacion: true }));

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btnPublicar", reversible: true }, ctxLocal);

    expect(resultado.ok).toBe(true);
    expect(recibida).not.toBeNull();
    expect(recibida?.tipo).toBe("click");
    expect(recibida?.etiqueta).toBe("#btnPublicar");
    expect(recibida?.deviceId).toBe("local");
  });

  it("ejecuta type en DOM vía Mausbot", async () => {
    let recibida: AccionAgenteMausbot | null = null;
    __setEjecutorMausbot(async (a: AccionAgenteMausbot) => {
      recibida = a;
      return { ok: true };
    });
    __setPuedeActuarMausbot(async () => ({ ok: true, requiereConfirmacion: true }));

    const resultado = await ejecutarOrden({ tipo: "type", objetivo: "#buscar", texto: "consulta", reversible: true }, ctxLocal);

    expect(resultado.ok).toBe(true);
    expect(recibida).not.toBeNull();
    expect(recibida?.tipo).toBe("type");
    expect(recibida?.etiqueta).toBe("#buscar");
  });

  it("ejecuta scroll en DOM vía Mausbot", async () => {
    let recibida: AccionAgenteMausbot | null = null;
    __setEjecutorMausbot(async (a: AccionAgenteMausbot) => {
      recibida = a;
      return { ok: true };
    });
    __setPuedeActuarMausbot(async () => ({ ok: true, requiereConfirmacion: true }));

    const resultado = await ejecutarOrden({ tipo: "scroll", objetivo: "#lista", reversible: true }, ctxLocal);

    expect(resultado.ok).toBe(true);
    expect(recibida?.tipo).toBe("scroll");
  });

  it("falla si ejecutor Mausbot no está configurado", async () => {
    __setPuedeActuarMausbot(async () => ({ ok: true }));
    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Ejecutor Mausbot no configurado");
  });

  it("falla si comprobador de permisos Mausbot no está configurado", async () => {
    __setEjecutorMausbot(async () => ({ ok: true }));
    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Comprobador de permisos Mausbot no configurado");
  });

  it("falla si no puede actuar (permisos)", async () => {
    __setEjecutorMausbot(async () => ({ ok: true }));
    __setPuedeActuarMausbot(async () => ({ ok: false, motivo: "Permiso agent desactivado" }));

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Permiso agent desactivado");
  });

  it("falla si requiere confirmación y no reversible", async () => {
    __setEjecutorMausbot(async () => ({ ok: true }));
    __setPuedeActuarMausbot(async () => ({ ok: true, requiereConfirmacion: true, motivo: "Acción no reversible" }));

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn", reversible: false }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Acción no reversible");
  });
});

describe("ejecutor · ejecutarOrden - destino esta-neurona (nativo)", () => {
  it("ejecuta press vía comando nativo control_entrada", async () => {
    let recibida: ArgsNativo | null = null;
    __setEjecutorNativo(async (_cmd: string, args: ArgsNativo) => {
      recibida = args;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "press", objetivo: "sobre-firmado-123" }, ctxLocal);

    expect(resultado.ok).toBe(true);
    expect(recibida).not.toBeNull();
    expect(recibida?.sesion).toBe("local");
    expect(recibida?.sobre).toBe("sobre-firmado-123");
  });

  it("devuelve 'capacidad no disponible' para órdenes nativas no soportadas localmente", async () => {
    __setEjecutorNativo(async () => ({ ok: true }));

    const resultado = await ejecutarOrden({ tipo: "open", objetivo: "app" }, ctxLocal);

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("capacidad no disponible");
    expect(resultado.motivo).toContain("solo admite sesiones remotas");
  });

  it("devuelve 'capacidad no disponible' para tecla", async () => {
    __setEjecutorNativo(async () => ({ ok: true }));

    const resultado = await ejecutarOrden({ tipo: "tecla", objetivo: "atras" }, ctxLocal);

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("capacidad no disponible");
  });

  it("devuelve 'capacidad no disponible' para volumen", async () => {
    __setEjecutorNativo(async () => ({ ok: true }));

    const resultado = await ejecutarOrden({ tipo: "volumen", objetivo: "multimedia" }, ctxLocal);

    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("capacidad no disponible");
  });

  it("falla si ejecutor nativo no está configurado", async () => {
    const resultado = await ejecutarOrden({ tipo: "press", objetivo: "sobre" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Ejecutor nativo no configurado");
  });
});

describe("ejecutor · ejecutarOrden - destino esta-neurona (orden no soportada)", () => {
  it("falla para orden inventada", async () => {
    const resultado = await ejecutarOrden({ tipo: "inventado", objetivo: "#btn" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("no soportada");
  });
});

describe("ejecutor · ejecutarOrden - destino neurona-cuenta (remoto)", () => {
  it("ejecuta click remoto vía canal", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btnRemoto" }, ctxRemota);

    expect(resultado.ok).toBe(true);
    expect(recibida).not.toBeNull();
    expect(recibida?.para).toBe("neurona-123");
    expect(recibida?.nombre).toBe("click");
    expect(recibida?.args.objetivo).toBe("#btnRemoto");
    expect(recibida?.nivel).toBe("controlar");
  });

  it("ejecuta type remoto con texto", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "type", objetivo: "#inputRemoto", texto: "mensaje" }, ctxRemota);

    expect(resultado.ok).toBe(true);
    expect(recibida?.args.texto).toBe("mensaje");
  });

  it("ejecuta pantalla-iniciar remoto con nivel ver", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "pantalla-iniciar", objetivo: "" }, ctxRemota);

    expect(resultado.ok).toBe(true);
    expect(recibida?.nombre).toBe("pantalla-iniciar");
    expect(recibida?.nivel).toBe("ver");
  });

  it("ejecuta terminal-abrir remoto con nivel modificar", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "terminal-abrir", objetivo: "" }, ctxRemota);

    expect(resultado.ok).toBe(true);
    expect(recibida?.nombre).toBe("terminal-abrir");
    expect(recibida?.nivel).toBe("modificar");
  });

  it("falla si ejecutor remoto no está configurado", async () => {
    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxRemota);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Ejecutor remoto no configurado");
  });
});

describe("ejecutor · ejecutarOrden - destino nodo-publico (remoto)", () => {
  it("ejecuta click en nodo público", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btnNodo" }, ctxNodo);

    expect(resultado.ok).toBe(true);
    expect(recibida?.para).toBe("nodo-publico-1");
  });

  it("ejecuta pantalla-cuadro en nodo público", async () => {
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "pantalla-cuadro", objetivo: "" }, ctxNodo);

    expect(resultado.ok).toBe(true);
    expect(recibida?.nombre).toBe("pantalla-cuadro");
    expect(recibida?.nivel).toBe("ver");
  });
});

describe("ejecutor · ejecutarOrden - destino servidor-privado (remoto)", () => {
  it("ejecuta leer-aparato en servidor privado", async () => {
    const ctxServidor: ContextoEjecutor = {
      destino: {
        id: "servidor-1",
        tipo: "servidor-privado",
        nombre: "Mi servidor",
        color: "#DC143C",
        nivelPermiso: "terminal",
        medioPreferido: "red-local",
        requiereConsentimiento: false,
      },
    };
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "leer-aparato", objetivo: "" }, ctxServidor);

    expect(resultado.ok).toBe(true);
    expect(recibida?.nombre).toBe("leer-aparato");
    expect(recibida?.nivel).toBe("ver");
  });

  it("ejecuta terminal-ejecutar en servidor privado con nivel modificar", async () => {
    const ctxServidor: ContextoEjecutor = {
      destino: {
        id: "servidor-1",
        tipo: "servidor-privado",
        nombre: "Mi servidor",
        color: "#DC143C",
        nivelPermiso: "terminal",
        medioPreferido: "red-local",
        requiereConsentimiento: false,
      },
    };
    let recibida: OrdenRemoto | null = null;
    __setEjecutorRemoto(async (o: OrdenRemoto) => {
      recibida = o;
      return { ok: true };
    });

    const resultado = await ejecutarOrden({ tipo: "terminal-ejecutar", objetivo: "ls" }, ctxServidor);

    expect(resultado.ok).toBe(true);
    expect(recibida?.nombre).toBe("terminal-ejecutar");
    expect(recibida?.nivel).toBe("modificar");
  });
});

describe("ejecutor · ejecutarOrden - destino desconocido", () => {
  it("falla para tipo de destino inventado", async () => {
    const ctxInvalido: ContextoEjecutor = {
      destino: { ...destinoEstaNeurona, tipo: "inventado" as any },
    };
    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxInvalido);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("desconocido");
  });
});

describe("ejecutor · tiempos de ejecución", () => {
  it("incluye tiempos en resultado exitoso", async () => {
    __setEjecutorMausbot(async (_a: AccionAgenteMausbot) => ({ ok: true }));
    __setPuedeActuarMausbot(async () => ({ ok: true }));

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxLocal);

    expect(resultado.ok).toBe(true);
    expect(resultado.tiempos).toBeDefined();
    expect(resultado.tiempos?.transporte).toBeGreaterThanOrEqual(0);
  });
});

describe("ejecutor · reset de mocks", () => {
  it("limpia todos los mocks tras cada test", async () => {
    __setEjecutorMausbot(async (_a: AccionAgenteMausbot) => ({ ok: true }));
    __setPuedeActuarMausbot(async () => ({ ok: true }));
    __resetMocks();

    const resultado = await ejecutarOrden({ tipo: "click", objetivo: "#btn" }, ctxLocal);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("Ejecutor Mausbot no configurado");
  });
});
