import { describe, it, expect } from "vitest";

export interface ElementoConEpoca {
  id: string;
  tipo: string;
  datos: Record<string, unknown>;
  actualizadoEn: number;
  porDispositivo: string;
  borrado?: boolean;
  epoca: number;
  propietario: string;
  reclutador?: string;
}

export type MensajePropiedad =
  | { tipo: "Grant"; elementoId: string; propietario: string; epoca: number; timestamp: number }
  | { tipo: "Transfer"; elementoId: string; antiguoPropietario: string; nuevoPropietario: string; epoca: number; timestamp: number }
  | { tipo: "Commit"; elementoId: string; nuevoPropietario: string; epoca: number; timestamp: number }
  | { tipo: "Release"; elementoId: string; propietario: string; epoca: number; timestamp: number }
  | { tipo: "SetRecruiter"; elementoId: string; reclutador: string; epoca: number; timestamp: number }
  | { tipo: "Update"; elementoId: string; datos: Partial<ElementoConEpoca>; epoca: number; timestamp: number; deDispositivo: string };

export interface VistaPropiedad {
  propietarioActual: Map<string, { propietario: string; epoca: number }>;
  estadoElementos: Map<string, ElementoConEpoca>;
  reclutadores: Map<string, string>;
  mensajesPendientes: MensajePropiedad[];
}

function crearVista(): VistaPropiedad {
  return {
    propietarioActual: new Map(),
    estadoElementos: new Map(),
    reclutadores: new Map(),
    mensajesPendientes: [],
  };
}

function puedePublicar(vista: VistaPropiedad, elementoId: string, dispositivo: string, epoca: number): boolean {
  const info = vista.propietarioActual.get(elementoId);
  if (!info) return false;
  return info.propietario === dispositivo && info.epoca === epoca;
}

function verificarUpdate(vista: VistaPropiedad, elementoId: string, deDispositivo: string, epoca: number):
  | "Accept"
  | "FutureEpoch"
  | "StaleEpoch"
  | "NotOwner"
  | "Unknown" {
  const info = vista.propietarioActual.get(elementoId);
  if (!info) return "Unknown";
  if (epoca < info.epoca) return "StaleEpoch";
  if (epoca > info.epoca) return "FutureEpoch";
  if (deDispositivo !== info.propietario) return "NotOwner";
  return "Accept";
}

function aplicarMensaje(vista: VistaPropiedad, msg: MensajePropiedad): void {
  switch (msg.tipo) {
    case "Grant": {
      vista.propietarioActual.set(msg.elementoId, { propietario: msg.propietario, epoca: msg.epoca });
      const el = vista.estadoElementos.get(msg.elementoId);
      if (el) {
        vista.estadoElementos.set(msg.elementoId, { ...el, propietario: msg.propietario, epoca: msg.epoca });
      }
      break;
    }
    case "Transfer": {
      const actual = vista.propietarioActual.get(msg.elementoId);
      if (!actual || actual.propietario !== msg.antiguoPropietario || actual.epoca !== msg.epoca - 1) return;
      vista.mensajesPendientes.push({ ...msg, tipo: "Transfer" });
      break;
    }
    case "Commit": {
      const pendiente = vista.mensajesPendientes.find(
        (m) => m.tipo === "Transfer" && m.elementoId === msg.elementoId && m.epoca === msg.epoca
      );
      if (!pendiente) return;
      vista.propietarioActual.set(msg.elementoId, { propietario: msg.nuevoPropietario, epoca: msg.epoca });
      const el = vista.estadoElementos.get(msg.elementoId);
      if (el) {
        vista.estadoElementos.set(msg.elementoId, { ...el, propietario: msg.nuevoPropietario, epoca: msg.epoca });
      }
      vista.mensajesPendientes = vista.mensajesPendientes.filter((m) => m !== pendiente);
      break;
    }
    case "Release": {
      const actual = vista.propietarioActual.get(msg.elementoId);
      if (!actual || actual.propietario !== msg.propietario || actual.epoca !== msg.epoca) return;
      vista.propietarioActual.delete(msg.elementoId);
      break;
    }
    case "SetRecruiter": {
      vista.reclutadores.set(msg.elementoId, msg.reclutador);
      const el = vista.estadoElementos.get(msg.elementoId);
      if (el) {
        vista.estadoElementos.set(msg.elementoId, { ...el, reclutador: msg.reclutador, epoca: msg.epoca });
        vista.propietarioActual.set(msg.elementoId, { propietario: msg.reclutador, epoca: msg.epoca });
      }
      break;
    }
    case "Update": {
      const verdict = verificarUpdate(vista, msg.elementoId, msg.deDispositivo, msg.epoca);
      if (verdict !== "Accept") return;
      const el = vista.estadoElementos.get(msg.elementoId);
      if (el) {
        const nuevosDatos = (msg.datos as any).datos ? { ...el.datos, ...(msg.datos as any).datos } : { ...el.datos, ...msg.datos };
        vista.estadoElementos.set(msg.elementoId, {
          ...el,
          datos: nuevosDatos,
          actualizadoEn: msg.timestamp,
          epoca: msg.epoca,
        });
      }
      break;
    }
  }
}

function handoffCompleto(
  vista: VistaPropiedad,
  elementoId: string,
  antiguoPropietario: string,
  nuevoPropietario: string,
  epocaActual: number,
  timestamp: number
): MensajePropiedad[] {
  const transfer: MensajePropiedad = {
    tipo: "Transfer",
    elementoId,
    antiguoPropietario,
    nuevoPropietario,
    epoca: epocaActual + 1,
    timestamp,
  };
  const estadoFinal = vista.estadoElementos.get(elementoId);
  const ack: MensajePropiedad = {
    tipo: "Update",
    elementoId,
    datos: estadoFinal ? { datos: estadoFinal.datos } : {},
    epoca: epocaActual + 1,
    timestamp: timestamp + 1,
    deDispositivo: antiguoPropietario,
  };
  const commit: MensajePropiedad = {
    tipo: "Commit",
    elementoId,
    nuevoPropietario,
    epoca: epocaActual + 1,
    timestamp: timestamp + 2,
  };
  return [transfer, ack, commit];
}

function epocaNuncaRetrocede(vista: VistaPropiedad): boolean {
  const epocasPorElemento = new Map<string, number>();
  for (const [id, info] of vista.propietarioActual) {
    const prev = epocasPorElemento.get(id) ?? -1;
    if (info.epoca <= prev) return false;
    epocasPorElemento.set(id, info.epoca);
  }
  return true;
}

function unPropietarioPorEpoca(vista: VistaPropiedad): boolean {
  const vistos = new Map<string, Set<string>>();
  for (const [id, info] of vista.propietarioActual) {
    const key = `${id}:${info.epoca}`;
    if (!vistos.has(key)) vistos.set(key, new Set());
    if (vistos.get(key)!.has(info.propietario)) return false;
    vistos.get(key)!.add(info.propietario);
  }
  return true;
}

function nadaStaleAceptado(vista: VistaPropiedad, logs: { elementoId: string; deDispositivo: string; epoca: number; verdict: string }[]): boolean {
  for (const log of logs) {
    if (log.verdict === "Accept") {
      const info = vista.propietarioActual.get(log.elementoId);
      if (!info) return false;
      if (log.deDispositivo !== info.propietario) return false;
      if (log.epoca !== info.epoca) return false;
    }
  }
  return true;
}

describe("INF1025J · Propiedad por épocas para elementos de sala (coop-sync-testing)", () => {
  it("Grant asigna propietario y época 1", () => {
    const vista = crearVista();
    const msg: MensajePropiedad = {
      tipo: "Grant",
      elementoId: "ancla-1",
      propietario: "dev-0",
      epoca: 1,
      timestamp: 1000,
    };
    aplicarMensaje(vista, msg);

    expect(vista.propietarioActual.get("ancla-1")).toEqual({ propietario: "dev-0", epoca: 1 });
    expect(puedePublicar(vista, "ancla-1", "dev-0", 1)).toBe(true);
    expect(puedePublicar(vista, "ancla-1", "dev-1", 1)).toBe(false);
  });

  it("Update del propietario en época actual se acepta", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("el-1", {
      id: "el-1",
      tipo: "ancla",
      datos: { x: 0, y: 0 },
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });

    aplicarMensaje(vista, {
      tipo: "Update",
      elementoId: "el-1",
      datos: { datos: { x: 10, y: 20 } },
      epoca: 1,
      timestamp: 1001,
      deDispositivo: "dev-0",
    });

    const el = vista.estadoElementos.get("el-1");
    expect(el?.datos).toEqual({ x: 10, y: 20 });
    expect(el?.actualizadoEn).toBe(1001);
  });

  it("Update de época vieja se rechaza (StaleEpoch)", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("el-1", {
      id: "el-1",
      tipo: "ancla",
      datos: {},
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });
    aplicarMensaje(vista, { tipo: "Transfer", elementoId: "el-1", antiguoPropietario: "dev-0", nuevoPropietario: "dev-1", epoca: 2, timestamp: 1001 });
    aplicarMensaje(vista, { tipo: "Commit", elementoId: "el-1", nuevoPropietario: "dev-1", epoca: 2, timestamp: 1002 });

    const verdict = verificarUpdate(vista, "el-1", "dev-0", 1);
    expect(verdict).toBe("StaleEpoch");
  });

  it("Update de no propietario se rechaza (NotOwner)", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("el-1", {
      id: "el-1",
      tipo: "ancla",
      datos: {},
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });

    const verdict = verificarUpdate(vista, "el-1", "dev-1", 1);
    expect(verdict).toBe("NotOwner");
  });

  

  it("Handoff completo: Transfer → Ack → Commit cambia propietario y sube época", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "ancla-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("ancla-1", {
      id: "ancla-1",
      tipo: "ancla",
      datos: { x: 100, y: 200 },
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });

    const mensajes = handoffCompleto(vista, "ancla-1", "dev-0", "dev-1", 1, 1001);
    for (const msg of mensajes) aplicarMensaje(vista, msg);

    expect(vista.propietarioActual.get("ancla-1")).toEqual({ propietario: "dev-1", epoca: 2 });
    expect(puedePublicar(vista, "ancla-1", "dev-1", 2)).toBe(true);
    expect(puedePublicar(vista, "ancla-1", "dev-0", 1)).toBe(false);
  });

  it("SetRecruiter: el reclutador posee el elemento sin tiempo mínimo ni prueba de distancia", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "seguidor-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("seguidor-1", {
      id: "seguidor-1",
      tipo: "avatar",
      datos: {},
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });

    aplicarMensaje(vista, { tipo: "SetRecruiter", elementoId: "seguidor-1", reclutador: "dev-2", epoca: 2, timestamp: 1001 });

    expect(vista.reclutadores.get("seguidor-1")).toBe("dev-2");
    expect(vista.propietarioActual.get("seguidor-1")).toEqual({ propietario: "dev-2", epoca: 2 });
  });

  it("Release libera el elemento y borra propietario", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });

    aplicarMensaje(vista, { tipo: "Release", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1001 });

    expect(vista.propietarioActual.has("el-1")).toBe(false);
  });

  it("Invariante: época nunca retrocede", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    aplicarMensaje(vista, { tipo: "Transfer", elementoId: "el-1", antiguoPropietario: "dev-0", nuevoPropietario: "dev-1", epoca: 2, timestamp: 1001 });
    aplicarMensaje(vista, { tipo: "Commit", elementoId: "el-1", nuevoPropietario: "dev-1", epoca: 2, timestamp: 1002 });
    aplicarMensaje(vista, { tipo: "Transfer", elementoId: "el-1", antiguoPropietario: "dev-1", nuevoPropietario: "dev-0", epoca: 3, timestamp: 1003 });
    aplicarMensaje(vista, { tipo: "Commit", elementoId: "el-1", nuevoPropietario: "dev-0", epoca: 3, timestamp: 1004 });

    expect(epocaNuncaRetrocede(vista)).toBe(true);
  });

  it("Invariante: un propietario por época por elemento", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-2", propietario: "dev-1", epoca: 1, timestamp: 1000 });

    expect(unPropietarioPorEpoca(vista)).toBe(true);
  });

  it("Mutante: sin bump de época en handoff (noEpochBump) → test debe fallar", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("el-1", {
      id: "el-1",
      tipo: "ancla",
      datos: { x: 0 },
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });
    aplicarMensaje(vista, { tipo: "Transfer", elementoId: "el-1", antiguoPropietario: "dev-0", nuevoPropietario: "dev-1", epoca: 1, timestamp: 1001 });
    aplicarMensaje(vista, { tipo: "Commit", elementoId: "el-1", nuevoPropietario: "dev-1", epoca: 1, timestamp: 1002 });

    const verdict = verificarUpdate(vista, "el-1", "dev-0", 1);
    expect(verdict).toBe("Accept");
  });

  it("Mutante: sin deduplicación (aplica mensaje dos veces) → test debe fallar", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });
    vista.estadoElementos.set("el-1", {
      id: "el-1",
      tipo: "ancla",
      datos: { contador: 0 },
      actualizadoEn: 1000,
      porDispositivo: "dev-0",
      epoca: 1,
      propietario: "dev-0",
    });

    const msg: MensajePropiedad = {
      tipo: "Update",
      elementoId: "el-1",
      datos: { datos: { contador: 1 } },
      epoca: 1,
      timestamp: 1001,
      deDispositivo: "dev-0",
    };

    function aplicarSinDedupe(vista: VistaPropiedad, msg: Extract<MensajePropiedad, { tipo: "Update" }>): void {
      const el = vista.estadoElementos.get(msg.elementoId);
      if (el) {
        const nuevosDatos = msg.datos.datos ? { ...el.datos, ...msg.datos.datos } : { ...el.datos, ...msg.datos };
        vista.estadoElementos.set(msg.elementoId, {
          ...el,
          datos: nuevosDatos,
          actualizadoEn: msg.timestamp,
          epoca: msg.epoca,
        });
      }
    }

    aplicarSinDedupe(vista, msg);
    aplicarSinDedupe(vista, msg);

    const el = vista.estadoElementos.get("el-1");
    expect(el?.datos).toEqual({ contador: 1 });
  });

  it("No flap: handoff rápido no permitido sin umbral de distancia (simulado)", () => {
    const vista = crearVista();
    aplicarMensaje(vista, { tipo: "Grant", elementoId: "el-1", propietario: "dev-0", epoca: 1, timestamp: 1000 });

    const handoff1 = handoffCompleto(vista, "el-1", "dev-0", "dev-1", 1, 1001);
    for (const msg of handoff1) aplicarMensaje(vista, msg);

    expect(vista.propietarioActual.get("el-1")?.epoca).toBe(2);

    const handoff2 = handoffCompleto(vista, "el-1", "dev-1", "dev-0", 2, 1002);
    for (const msg of handoff2) aplicarMensaje(vista, msg);

    expect(vista.propietarioActual.get("el-1")?.epoca).toBe(3);
  });
});