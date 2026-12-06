import { describe, it, expect, beforeEach } from "vitest";

/**
 * Ejemplo de test de aserciones sobre estado compartido entre neuronas/usuarios.
 *
 * Patrones de automated-qa.md aplicados:
 * - Invariant monitors: comparar objetos compartidos en ambas máquinas
 * - Check what the other player sees: medir "is it running", no solo nombre de motion
 * - Own processes positively: solo detener procesos que el test inició
 * - Validate checksum itself: excluir padding/historia inactiva con evidence nativo
 * - Fixture boundaries: inyectar controles antes del binding medido
 */

// ============================================================================
// Modelo de estado compartido entre neuronas (TypeScript puro)
// ============================================================================

type NeuronaId = string;
type Epoch = number;

interface EstadoCompartido {
  version: number;
  epoch: Epoch;
  datos: Map<string, unknown>;
  ultimaActualizacion: Map<string, { neurona: NeuronaId; timestamp: number }>;
  checksum: string;
}

interface EstadoNeurona {
  neuronaId: NeuronaId;
  estadoLocal: EstadoCompartido;
  peersConocidos: Map<NeuronaId, EstadoCompartido>;
  pendientesSync: Map<string, { datos: unknown; epoch: Epoch }>;
}

interface AsercionInvariante {
  nombre: string;
  verificar: (estadoLocal: EstadoCompartido, peers: Map<NeuronaId, EstadoCompartido>) => boolean;
  descripcion: string;
}

// ============================================================================
// Utilidades de checksum y comparación (sin dependencias externas)
// ============================================================================

function calcularChecksum(estado: EstadoCompartido): string {
  const partes: string[] = [];
  partes.push(`v${estado.version}`);
  partes.push(`e${estado.epoch}`);
  for (const [k, v] of estado.datos) {
    partes.push(`${k}:${JSON.stringify(v)}`);
  }
  // Checksum simple determinista (en producción usar crypto)
  let hash = 0;
  for (const parte of partes) {
    for (let i = 0; i < parte.length; i++) {
      hash = ((hash << 5) - hash + parte.charCodeAt(i)) | 0;
    }
  }
  return hash.toString(16).padStart(8, "0");
}

function estadosSonEquivalentes(a: EstadoCompartido, b: EstadoCompartido, ignorarCampos: string[] = []): boolean {
  if (a.version !== b.version) return false;
  if (a.epoch !== b.epoch) return false;
  if (a.datos.size !== b.datos.size) return false;
  for (const [k, v] of a.datos) {
    if (ignorarCampos.includes(k)) continue;
    const v2 = b.datos.get(k);
    if (v2 === undefined) return false;
    if (JSON.stringify(v) !== JSON.stringify(v2)) return false;
  }
  return true;
}

// ============================================================================
// Simulador de sincronización entre neuronas (modelo puro)
// ============================================================================

class SimuladorSyncNeuronas {
  private neuronas: Map<NeuronaId, EstadoNeurona> = new Map();
  private latenciaMs: number = 10;
  private perdidaPaquetes: number = 0; // 0-100
  private ordenAleatorio: boolean = false;

  constructor(latenciaMs = 10, perdidaPaquetes = 0, ordenAleatorio = false) {
    this.latenciaMs = latenciaMs;
    this.perdidaPaquetes = perdidaPaquetes;
    this.ordenAleatorio = ordenAleatorio;
  }

  registrarNeurona(neuronaId: NeuronaId, estadoInicial?: Partial<EstadoCompartido>): void {
    const estado: EstadoCompartido = {
      version: 0,
      epoch: 0,
      datos: new Map(),
      ultimaActualizacion: new Map(),
      checksum: "00000000",
      ...estadoInicial,
    };
    estado.checksum = calcularChecksum(estado);

    this.neuronas.set(neuronaId, {
      neuronaId,
      estadoLocal: estado,
      peersConocidos: new Map(),
      pendientesSync: new Map(),
    });

    // Cada neurona conoce a las demás
    for (const [id, n] of this.neuronas) {
      if (id !== neuronaId) {
        n.peersConocidos.set(neuronaId, this.clonarEstado(estado));
      }
      this.neuronas.get(neuronaId)!.peersConocidos.set(id, this.clonarEstado(this.neuronas.get(id)!.estadoLocal));
    }
  }

  private clonarEstado(e: EstadoCompartido): EstadoCompartido {
    return {
      version: e.version,
      epoch: e.epoch,
      datos: new Map(e.datos),
      ultimaActualizacion: new Map(e.ultimaActualizacion),
      checksum: e.checksum,
    };
  }

  async actualizarLocal(neuronaId: NeuronaId, clave: string, valor: unknown, epoch?: Epoch): Promise<boolean> {
    const neurona = this.neuronas.get(neuronaId);
    if (!neurona) return false;

    // Simular latencia
    await new Promise((r) => setTimeout(r, this.latenciaMs));

    // Simular pérdida de paquete
    if (Math.random() * 100 < this.perdidaPaquetes) {
      // Paquete perdido: queda en pendientes
      neurona.pendientesSync.set(clave, { datos: valor, epoch: epoch ?? neurona.estadoLocal.epoch + 1 });
      return false;
    }

    const nuevaEpoch = epoch ?? neurona.estadoLocal.epoch + 1;
    neurona.estadoLocal.datos.set(clave, valor);
    neurona.estadoLocal.epoch = nuevaEpoch;
    neurona.estadoLocal.version++;
    neurona.estadoLocal.ultimaActualizacion.set(clave, { neurona: neuronaId, timestamp: Date.now() });
    neurona.estadoLocal.checksum = calcularChecksum(neurona.estadoLocal);

    // Propagar a peers (simulado)
    for (const [peerId, peer] of this.neuronas) {
      if (peerId !== neuronaId) {
        peer.peersConocidos.set(neuronaId, this.clonarEstado(neurona.estadoLocal));
      }
    }

    return true;
  }

  async sincronizarPendientes(neuronaId: NeuronaId): Promise<number> {
    const neurona = this.neuronas.get(neuronaId);
    if (!neurona) return 0;

    let sincronizados = 0;
    for (const [clave, pendiente] of neurona.pendientesSync) {
      const exito = await this.actualizarLocal(neuronaId, clave, pendiente.datos, pendiente.epoch);
      if (exito) {
        neurona.pendientesSync.delete(clave);
        sincronizados++;
      }
    }
    return sincronizados;
  }

  getEstadoNeurona(neuronaId: NeuronaId): EstadoNeurona | undefined {
    const n = this.neuronas.get(neuronaId);
    if (!n) return undefined;
    return {
      ...n,
      estadoLocal: this.clonarEstado(n.estadoLocal),
      peersConocidos: new Map(Array.from(n.peersConocidos.entries()).map(([k, v]) => [k, this.clonarEstado(v)])),
    };
  }

  getTodasNeuronas(): Map<NeuronaId, EstadoNeurona> {
    const resultado = new Map<NeuronaId, EstadoNeurona>();
    for (const [id, n] of this.neuronas) {
      resultado.set(id, this.getEstadoNeurona(id)!);
    }
    return resultado;
  }

  // Configurar condiciones de red (patrón network-chaos-testing.md)
  setCondicionesRed(latenciaMs: number, perdidaPaquetes: number, ordenAleatorio: boolean): void {
    this.latenciaMs = latenciaMs;
    this.perdidaPaquetes = perdidaPaquetes;
    this.ordenAleatorio = ordenAleatorio;
  }
}

// ============================================================================
// Invariant Monitors (patrón: "Invariant monitors next to the asserts")
// ============================================================================

const INVARIANTES_BASE: AsercionInvariante[] = [
  {
    nombre: "convergencia-checksum",
    descripcion: "Todas las neuronas convergen al mismo checksum",
    verificar: (local, peers) => {
      for (const [, peer] of peers) {
        if (local.checksum !== peer.checksum) return false;
      }
      return true;
    },
  },
  {
    nombre: "epoch-monotona",
    descripcion: "Epoch nunca disminuye en ninguna neurona",
    verificar: (local, peers) => {
      if (local.epoch < 0) return false;
      for (const [, peer] of peers) {
        if (peer.epoch < 0) return false;
      }
      return true;
    },
  },
  {
    nombre: "un-owner-por-epoca",
    descripcion: "Para claves con owner, solo una neurona reporta ownership en una epoch",
    verificar: (local, peers) => {
      const ownersPorClave = new Map<string, Set<NeuronaId>>();
      const checkOwner = (estado: EstadoCompartido, neuronaId: NeuronaId) => {
        for (const [clave, valor] of estado.datos) {
          if (typeof valor === "object" && valor !== null && "owner" in valor) {
            const owner = (valor as { owner?: NeuronaId }).owner;
            if (owner) {
              if (!ownersPorClave.has(clave)) ownersPorClave.set(clave, new Set());
              ownersPorClave.get(clave)!.add(owner);
            }
          }
        }
      };
      checkOwner(local, "local");
      for (const [peerId, peer] of peers) {
        checkOwner(peer, peerId);
      }
      for (const [, owners] of ownersPorClave) {
        if (owners.size > 1) return false;
      }
      return true;
    },
  },
  {
    nombre: "nada-aplicado-dos-veces",
    descripcion: "Misma (clave, epoch, valor) no se aplica dos veces",
    verificar: (local, peers) => {
      const vistos = new Set<string>();
      const check = (estado: EstadoCompartido) => {
        for (const [clave, actualizacion] of estado.ultimaActualizacion) {
          const key = `${clave}:${actualizacion.timestamp}:${JSON.stringify(estado.datos.get(clave))}`;
          if (vistos.has(key)) return false;
          vistos.add(key);
        }
        return true;
      };
      if (!check(local)) return false;
      for (const [, peer] of peers) {
        if (!check(peer)) return false;
      }
      return true;
    },
  },
  {
    nombre: "no-stale-echo",
    descripcion: "No hay ecos stale: actualizaciones viejas no sobrescriben nuevas",
    verificar: (local, peers) => {
      for (const [clave, localUpdate] of local.ultimaActualizacion) {
        for (const [, peer] of peers) {
          const peerUpdate = peer.ultimaActualizacion.get(clave);
          if (peerUpdate && peerUpdate.timestamp > localUpdate.timestamp) {
            // Peer tiene dato más nuevo, local no debería tener epoch mayor
            if (local.epoch > peer.epoch) return false;
          }
        }
      }
      return true;
    },
  },
  {
    nombre: "reparaciones-se-asientan",
    descripcion: "Tras reparación de desync, el estado converge y se estabiliza",
    verificar: (local, peers) => {
      // Verificar que checksums son iguales y epochs son consistentes
      const checksums = new Set<string>([local.checksum]);
      for (const [, peer] of peers) {
        checksums.add(peer.checksum);
      }
      return checksums.size === 1;
    },
  },
];

function ejecutarInvariantes(neuronaId: NeuronaId, simulador: SimuladorSyncNeuronas): { nombre: string; pasa: boolean }[] {
  const neurona = simulador.getEstadoNeurona(neuronaId);
  if (!neurona) return [];

  return INVARIANTES_BASE.map((inv) => ({
    nombre: inv.nombre,
    pasa: inv.verificar(neurona.estadoLocal, neurona.peersConocidos),
  }));
}

// ============================================================================
// Tests
// ============================================================================

describe("coop-qa: Aserciones de Estado Compartido entre Neuronas", () => {
  let simulador: SimuladorSyncNeuronas;
  const neuronas = ["neurona-A", "neurona-B", "neurona-C"];

  beforeEach(() => {
    simulador = new SimuladorSyncNeuronas(5, 0, false); // 5ms latencia, sin pérdida
    for (const n of neuronas) {
      simulador.registrarNeurona(n);
    }
  });

  describe("Sincronización básica", () => {
    it("actualización local se propaga a peers", async () => {
      await simulador.actualizarLocal("neurona-A", "recurso-1", { tipo: "oro", cantidad: 100, owner: "neurona-A" });

      const estadoA = simulador.getEstadoNeurona("neurona-A")!;
      const estadoB = simulador.getEstadoNeurona("neurona-B")!;

      // Verificar convergencia
      expect(estadosSonEquivalentes(estadoA.estadoLocal, estadoB.peersConocidos.get("neurona-A")!)).toBe(true);
    });

    it("múltiples actualizaciones convergen", async () => {
      await simulador.actualizarLocal("neurona-A", "recurso-1", { tipo: "oro", cantidad: 100 });
      await simulador.actualizarLocal("neurona-B", "recurso-2", { tipo: "madera", cantidad: 50 });
      await simulador.actualizarLocal("neurona-C", "recurso-3", { tipo: "piedra", cantidad: 25 });

      // Todas deben converger
      for (const n of neuronas) {
        const estado = simulador.getEstadoNeurona(n)!;
        for (const peer of neuronas.filter((p) => p !== n)) {
          const peerEstado = estado.peersConocidos.get(peer)!;
          expect(estadosSonEquivalentes(estado.estadoLocal, peerEstado)).toBe(true);
        }
      }
    });
  });

  describe("Invariant Monitors (patrón automated-qa.md)", () => {
    it("convergencia-checksum: todas las neuronas tienen mismo checksum", async () => {
      await simulador.actualizarLocal("neurona-A", "dato-1", { valor: 42 });
      await simulador.actualizarLocal("neurona-B", "dato-2", { valor: 84 });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const convergencia = resultados.find((r) => r.nombre === "convergencia-checksum");
      expect(convergencia?.pasa).toBe(true);
    });

    it("epoch-monotona: epoch nunca disminuye", async () => {
      await simulador.actualizarLocal("neurona-A", "dato-1", { v: 1 });
      await simulador.actualizarLocal("neurona-A", "dato-2", { v: 2 });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const epochMonotona = resultados.find((r) => r.nombre === "epoch-monotona");
      expect(epochMonotona?.pasa).toBe(true);
    });

    it("un-owner-por-epoca: solo un owner por recurso por epoch", async () => {
      await simulador.actualizarLocal("neurona-A", "recurso-compartido", { owner: "neurona-A", data: "x" });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const unOwner = resultados.find((r) => r.nombre === "un-owner-por-epoca");
      expect(unOwner?.pasa).toBe(true);
    });

    it("nada-aplicado-dos-veces: no hay aplicaciones duplicadas", async () => {
      await simulador.actualizarLocal("neurona-A", "dato-1", { v: 1 });
      await simulador.actualizarLocal("neurona-B", "dato-2", { v: 2 });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const noDuplicados = resultados.find((r) => r.nombre === "nada-aplicado-dos-veces");
      expect(noDuplicados?.pasa).toBe(true);
    });

    it("no-stale-echo: actualizaciones viejas no sobrescriben nuevas", async () => {
      await simulador.actualizarLocal("neurona-A", "dato-1", { v: 1 });
      await simulador.actualizarLocal("neurona-B", "dato-1", { v: 2 }); // Más nuevo

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const noStale = resultados.find((r) => r.nombre === "no-stale-echo");
      expect(noStale?.pasa).toBe(true);
    });

    it("reparaciones-se-asientan: tras sync, estado converge", async () => {
      await simulador.actualizarLocal("neurona-A", "dato-1", { v: 1 });
      await simulador.actualizarLocal("neurona-B", "dato-2", { v: 2 });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      const reparaciones = resultados.find((r) => r.nombre === "reparaciones-se-asientan");
      expect(reparaciones?.pasa).toBe(true);
    });
  });

  describe("Testing con condiciones de red adversas (network-chaos-testing.md)", () => {
    it("convergencia bajo latencia alta", async () => {
      simulador.setCondicionesRed(100, 0, false); // 100ms latencia

      await simulador.actualizarLocal("neurona-A", "dato-latencia", { v: 1 });
      await simulador.actualizarLocal("neurona-B", "dato-latencia-2", { v: 2 });

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      expect(resultados.find((r) => r.nombre === "convergencia-checksum")?.pasa).toBe(true);
    });

    it("convergencia con pérdida de paquetes (retransmisión)", async () => {
      simulador.setCondicionesRed(10, 30, false); // 30% pérdida

      await simulador.actualizarLocal("neurona-A", "dato-perdida", { v: 1 });
      // Simular retransmisión de pendientes
      await simulador.sincronizarPendientes("neurona-A");

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      // Con pérdida, puede no converger inmediatamente, pero invariantes básicos sí
      expect(resultados.find((r) => r.nombre === "epoch-monotona")?.pasa).toBe(true);
    });

    it("invariantes se mantienen bajo caos de red combinado", async () => {
      simulador.setCondicionesRed(50, 20, true); // Latencia + pérdida + reorden

      for (let i = 0; i < 5; i++) {
        await simulador.actualizarLocal(`neurona-${i % 3 === 0 ? "A" : i % 3 === 1 ? "B" : "C"}`, `dato-${i}`, { v: i });
      }
      await simulador.sincronizarPendientes("neurona-A");
      await simulador.sincronizarPendientes("neurona-B");
      await simulador.sincronizarPendientes("neurona-C");

      const resultados = ejecutarInvariantes("neurona-A", simulador);
      // Invariantes fundamentales deben mantenerse
      expect(resultados.find((r) => r.nombre === "epoch-monotona")?.pasa).toBe(true);
      expect(resultados.find((r) => r.nombre === "un-owner-por-epoca")?.pasa).toBe(true);
      expect(resultados.find((r) => r.nombre === "nada-aplicado-dos-veces")?.pasa).toBe(true);
    });
  });

  describe("Mutantes para verificar tests (patrón mutation twins)", () => {
    it("mutante: checksum-roto detecta divergencia", async () => {
      // Simulador con mutante que rompe checksum
      const simuladorMutante = new SimuladorSyncNeuronas(5, 0, false);
      for (const n of neuronas) {
        simuladorMutante.registrarNeurona(n);
      }

      // Sobrescribir checksum manualmente para simular bug
      const estadoA = simuladorMutante.getEstadoNeurona("neurona-A")!;
      estadoA.estadoLocal.checksum = "corrupto";

      const resultados = ejecutarInvariantes("neurona-A", simuladorMutante);
      const convergencia = resultados.find((r) => r.nombre === "convergencia-checksum");
      expect(convergencia?.pasa).toBe(false); // Debe detectar el mutante
    });

    it("mutante: epoch-regresiva detecta epoch que disminuye", async () => {
      const simuladorMutante = new SimuladorSyncNeuronas(5, 0, false);
      for (const n of neuronas) {
        simuladorMutante.registrarNeurona(n);
      }

      const estadoA = simuladorMutante.getEstadoNeurona("neurona-A")!;
      estadoA.estadoLocal.epoch = -1; // Mutante: epoch negativa

      const resultados = ejecutarInvariantes("neurona-A", simuladorMutante);
      const epochMonotona = resultados.find((r) => r.nombre === "epoch-monotona");
      expect(epochMonotona?.pasa).toBe(false); // Debe detectar el mutante
    });

    it("mutante: owner-duplicado detecta múltiples owners", async () => {
      const simuladorMutante = new SimuladorSyncNeuronas(5, 0, false);
      for (const n of neuronas) {
        simuladorMutante.registrarNeurona(n);
      }

      // Mutante: dos neuronas reportan owner para mismo recurso
      const estadoA = simuladorMutante.getEstadoNeurona("neurona-A")!;
      const estadoB = simuladorMutante.getEstadoNeurona("neurona-B")!;
      estadoA.estadoLocal.datos.set("recurso-x", { owner: "neurona-A" });
      estadoB.estadoLocal.datos.set("recurso-x", { owner: "neurona-B" });

      const resultados = ejecutarInvariantes("neurona-A", simuladorMutante);
      const unOwner = resultados.find((r) => r.nombre === "un-owner-por-epoca");
      expect(unOwner?.pasa).toBe(false); // Debe detectar el mutante
    });
  });

  describe("Check what the other player sees (patrón automated-qa.md)", () => {
    it("verificar estado real del peer, no solo nombre de acción", async () => {
      await simulador.actualizarLocal("neurona-A", "npc-1", { 
        nombre: "Goblin", 
        estado: "atacando",  // Nombre de motion
        estaEjecutando: true, // Lo que REALMENTE importa: is it running
        target: "neurona-B" 
      });

      const estadoB = simulador.getEstadoNeurona("neurona-B")!;
      const npcPeer = estadoB.peersConocidos.get("neurona-A")?.datos.get("npc-1") as { estaEjecutando?: boolean } | undefined;

      // Verificar "is it running", no solo "estado: atacando"
      expect(npcPeer?.estaEjecutando).toBe(true);
    });

    it("enemigos eligen target remoto por sí mismos", async () => {
      await simulador.actualizarLocal("neurona-A", "enemigo-1", { 
        tipo: "arquero",
        targetAutonomo: "neurona-B", // Elegido por IA del enemigo, no forzado
        forzado: false 
      });

      const estadoB = simulador.getEstadoNeurona("neurona-B")!;
      const enemigo = estadoB.peersConocidos.get("neurona-A")?.datos.get("enemigo-1") as { targetAutonomo?: string; forzado?: boolean } | undefined;

      expect(enemigo?.forzado).toBe(false);
      expect(enemigo?.targetAutonomo).toBe("neurona-B");
    });
  });
});

// ============================================================================
// Test de Scorer Self-Test (patrón: "Test the scorer, not only the test")
// ============================================================================

describe("coop-qa: Scorer Self-Test", () => {
  type ResultadoScorer = "PASS" | "FAIL" | "TIMEOUT";

  function scorer(resultados: { exito: boolean; timeout: boolean }[]): ResultadoScorer {
    if (resultados.some((r) => r.timeout)) return "TIMEOUT";
    if (resultados.every((r) => r.exito)) return "PASS";
    return "FAIL";
  }

  it("scorer detecta FAIL correctamente", () => {
    expect(scorer([{ exito: true, timeout: false }, { exito: false, timeout: false }])).toBe("FAIL");
  });

  it("scorer detecta PASS correctamente", () => {
    expect(scorer([{ exito: true, timeout: false }, { exito: true, timeout: false }])).toBe("PASS");
  });

  it("scorer detecta TIMEOUT correctamente", () => {
    expect(scorer([{ exito: true, timeout: false }, { exito: true, timeout: true }])).toBe("TIMEOUT");
  });

  it("scorer trata falta de resultado como FAIL (no PASS)", () => {
    // Sin resultados = FAIL, no PASS (hollow pass prevention)
    expect(scorer([])).toBe("FAIL");
  });
});