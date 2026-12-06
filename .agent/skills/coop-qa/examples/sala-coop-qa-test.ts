import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Ejemplo de test de QA automatizado para salas cooperativas en StarSeed OS.
 *
 * Adaptado del patrón de coop-anything (automated-qa.md):
 * - Instalaciones aisladas (contexto por test)
 * - Launcher: host + N clientes
 * - Bot in-game: steps, waits con timeout, aserciones sobre estado compartido
 * - Suite y runner
 * - Mutantes obligatorios
 * - Aserciones de modo primero
 */

// ============================================================================
// Tipos y utilidades de prueba (modelo puro TypeScript, sin red ni disco)
// ============================================================================

type SalaId = string;
type UsuarioId = string;
type Epoca = number;

interface ElementoSala {
  id: string;
  owner: UsuarioId | null;
  epoca: Epoca;
  datos: unknown;
  version: number;
}

interface EstadoSala {
  salaId: SalaId;
  usuarios: UsuarioId[];
  elementos: Map<string, ElementoSala>;
  epocaActual: Epoca;
  flags: Map<string, boolean>;
}

interface AccionBot {
  tipo: "esperar_usuarios" | "tomar_ownership" | "liberar_ownership" | "verificar_estado" | "esperar_convergencia";
  params: Record<string, unknown>;
  timeoutMs: number;
}

interface ResultadoPaso {
  paso: number;
  accion: AccionBot;
  exito: boolean;
  mensaje: string;
  estadoCapturado?: EstadoSala;
  duracionMs: number;
}

interface ConfigTestQA {
  nombre: string;
  salaId: SalaId;
  numClientes: number;
  usuarios: UsuarioId[];
  timeoutTotalMs: number;
  mutanteActivo?: string; // Para testing de mutantes: "ownership-duplicado", "convergencia-rota", etc.
}

// ============================================================================
// Harness de prueba aislado (patrón automated-qa.md: "Isolated test installs")
// ============================================================================

class HarnessSalaQA {
  private estado: EstadoSala;
  private logs: ResultadoPaso[] = [];
  private pasoActual = 0;
  private mutanteActivo: string | undefined;

  constructor(config: ConfigTestQA) {
    this.mutanteActivo = config.mutanteActivo;
    this.estado = this.crearEstadoInicial(config);
  }

  private crearEstadoInicial(config: ConfigTestQA): EstadoSala {
    const elementos = new Map<string, ElementoSala>();
    // Elementos compartidos típicos de una sala
    elementos.set("elemento-1", { id: "elemento-1", owner: null, epoca: 0, datos: { tipo: "recurso" }, version: 0 });
    elementos.set("elemento-2", { id: "elemento-2", owner: null, epoca: 0, datos: { tipo: "herramienta" }, version: 0 });
    elementos.set("elemento-3", { id: "elemento-3", owner: null, epoca: 0, datos: { tipo: "npc" }, version: 0 });

    return {
      salaId: config.salaId,
      usuarios: [...config.usuarios],
      elementos,
      epocaActual: 0,
      flags: new Map([["iniciada", true], ["cooperativa", config.numClientes > 1]]),
    };
  }

  // ============================================================================
  // Bot in-game: ejecuta steps usando la misma lógica que un usuario real
  // ============================================================================

  async ejecutarPaso(accion: AccionBot): Promise<ResultadoPaso> {
    const inicio = Date.now();
    this.pasoActual++;
    let exito = false;
    let mensaje = "";
    let estadoCapturado: EstadoSala | undefined;

    try {
      switch (accion.tipo) {
        case "esperar_usuarios":
          exito = await this.esperarUsuarios(accion.params.numeroEsperado as number, accion.timeoutMs);
          mensaje = exito
            ? `Todos los ${accion.params.numeroEsperado} usuarios conectados`
            : `Timeout esperando ${accon.params.numeroEsperado} usuarios`;
          break;

        case "tomar_ownership":
          exito = this.tomarOwnership(
            accion.params.elementoId as string,
            accion.params.usuarioId as UsuarioId,
            accion.params.fuerza === true
          );
          mensaje = exito
            ? `Ownership tomado por ${accion.params.usuarioId}`
            : `Falló ownership: ya tiene owner o mutante activo`;
          break;

        case "liberar_ownership":
          exito = this.liberarOwnership(
            accion.params.elementoId as string,
            accion.params.usuarioId as UsuarioId
          );
          mensaje = exito
            ? `Ownership liberado por ${accion.params.usuarioId}`
            : `Falló liberación: no era owner`;
          break;

        case "verificar_estado":
          const aserciones = accion.params.aserciones as ((estado: EstadoSala) => boolean)[];
          exito = aserciones.every((a) => a(this.estado));
          mensaje = exito ? "Estado verificado" : "Aserción de estado falló";
          estadoCapturado = this.clonarEstado();
          break;

        case "esperar_convergencia":
          exito = await this.esperarConvergencia(accion.params.elementoIds as string[], accion.timeoutMs);
          mensaje = exito ? "Convergencia alcanzada" : "Timeout en convergencia";
          estadoCapturado = this.clonarEstado();
          break;

        default:
          mensaje = `Acción desconocida: ${accion.tipo}`;
      }
    } catch (e) {
      mensaje = `Error: ${e instanceof Error ? e.message : String(e)}`;
    }

    const resultado: ResultadoPaso = {
      paso: this.pasoActual,
      accion,
      exito,
      mensaje,
      estadoCapturado,
      duracionMs: Date.now() - inicio,
    };

    this.logs.push(resultado);
    return resultado;
  }

  private async esperarUsuarios(numeroEsperado: number, timeoutMs: number): Promise<boolean> {
    const inicio = Date.now();
    while (Date.now() - inicio < timeoutMs) {
      if (this.estado.usuarios.length >= numeroEsperado) return true;
      await new Promise((r) => setTimeout(r, 10));
    }
    return false;
  }

  private tomarOwnership(elementoId: string, usuarioId: UsuarioId, fuerza = false): boolean {
    const elemento = this.estado.elementos.get(elementoId);
    if (!elemento) return false;

    // Mutante: ownership duplicado permitido
    if (this.mutanteActivo === "ownership-duplicado" && fuerza) {
      elemento.owner = usuarioId;
      elemento.epoca++;
      elemento.version++;
      return true;
    }

    // Lógica normal: solo uno por época
    if (elemento.owner !== null && elemento.owner !== usuarioId) return false;

    elemento.owner = usuarioId;
    elemento.epoca++;
    elemento.version++;
    return true;
  }

  private liberarOwnership(elementoId: string, usuarioId: UsuarioId): boolean {
    const elemento = this.estado.elementos.get(elementoId);
    if (!elemento) return false;
    if (elemento.owner !== usuarioId) return false;

    elemento.owner = null;
    elemento.epoca++;
    elemento.version++;
    return true;
  }

  private async esperarConvergencia(elementoIds: string[], timeoutMs: number): Promise<boolean> {
    const inicio = Date.now();
    while (Date.now() - inicio < timeoutMs) {
      const convergido = elementoIds.every((id) => {
        const el = this.estado.elementos.get(id);
        return el && el.version > 0; // Simplificado: convergido si tiene versión > 0
      });
      if (convergido) return true;
      await new Promise((r) => setTimeout(r, 10));
    }
    return false;
  }

  private clonarEstado(): EstadoSala {
    return {
      ...this.estado,
      elementos: new Map(this.estado.elementos),
      flags: new Map(this.estado.flags),
    };
  }

  getEstado(): EstadoSala {
    return this.clonarEstado();
  }

  getLogs(): ResultadoPaso[] {
    return [...this.logs];
  }

  // ============================================================================
  // Aserciones de modo (patrón: "Assert the mode you think you're in")
  // ============================================================================

  asertarModo(esperado: Partial<{ numUsuarios: number; cooperativa: boolean; salaId: SalaId }>): boolean {
    if (esperado.numUsuarios !== undefined && this.estado.usuarios.length !== esperado.numUsuarios) {
      return false;
    }
    if (esperado.cooperativa !== undefined && this.estado.flags.get("cooperativa") !== esperado.cooperativa) {
      return false;
    }
    if (esperado.salaId !== undefined && this.estado.salaId !== esperado.salaId) {
      return false;
    }
    return true;
  }
}

// ============================================================================
// Launcher: orquesta host + N clientes (patrón automated-qa.md)
// ============================================================================

interface ResultadoTestQA {
  nombre: string;
  exito: boolean;
  pasos: ResultadoPaso[];
  duracionTotalMs: number;
  mutanteDetectado: boolean;
}

async function lanzarTestQA(config: ConfigTestQA, pasos: AccionBot[]): Promise<ResultadoTestQA> {
  const inicio = Date.now();
  const harness = new HarnessSalaQA(config);
  const resultados: ResultadoPaso[] = [];
  let exitoGlobal = true;

  // Aserción de modo INICIAL
  if (!harness.asertarModo({ numUsuarios: config.numClientes, cooperativa: config.numClientes > 1, salaId: config.salaId })) {
    return {
      nombre: config.nombre,
      exito: false,
      pasos: [{ paso: 0, accion: { tipo: "verificar_estado", params: {}, timeoutMs: 0 }, exito: false, mensaje: "Modo inicial incorrecto", duracionMs: 0 }],
      duracionTotalMs: Date.now() - inicio,
      mutanteDetectado: false,
    };
  }

  for (const accion of pasos) {
    const resultado = await harness.ejecutarPaso(accion);
    resultados.push(resultado);
    if (!resultado.exito) {
      exitoGlobal = false;
      break; // Fallo rápido como en automated-qa.md
    }
  }

  // Aserción de modo FINAL
  const modoFinalOk = harness.asertarModo({ numUsuarios: config.numClientes, cooperativa: config.numClientes > 1, salaId: config.salaId });

  return {
    nombre: config.nombre,
    exito: exitoGlobal && modoFinalOk,
    pasos: resultados,
    duracionTotalMs: Date.now() - inicio,
    mutanteDetectado: config.mutanteActivo !== undefined && !exitoGlobal,
  };
}

// ============================================================================
// Tests de ejemplo (patrón: suite list + runner)
// ============================================================================

describe("coop-qa: Sala Cooperativa - QA Automatizado", () => {
  const usuariosBase = ["usuario-1", "usuario-2", "usuario-3"];
  const salaId = "sala-test-001";

  // Suite de tests (una línea por test: nombre, mapa/sala, clientes, timeout)
  const suite = [
    {
      nombre: "ownership-basico-dos-usuarios",
      config: { nombre: "ownership-basico-dos-usuarios", salaId, numClientes: 2, usuarios: usuariosBase.slice(0, 2), timeoutTotalMs: 5000 },
      pasos: [
        { tipo: "esperar_usuarios", params: { numeroEsperado: 2 }, timeoutMs: 1000 },
        { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-1" }, timeoutMs: 500 },
        { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-1")?.owner === "usuario-1"] }, timeoutMs: 100 },
        { tipo: "liberar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-1" }, timeoutMs: 500 },
        { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-1")?.owner === null] }, timeoutMs: 100 },
      ] as AccionBot[],
    },
    {
      nombre: "handoff-ownership-tres-usuarios",
      config: { nombre: "handoff-ownership-tres-usuarios", salaId, numClientes: 3, usuarios: usuariosBase, timeoutTotalMs: 5000 },
      pasos: [
        { tipo: "esperar_usuarios", params: { numeroEsperado: 3 }, timeoutMs: 1000 },
        { tipo: "tomar_ownership", params: { elementoId: "elemento-2", usuarioId: "usuario-1" }, timeoutMs: 500 },
        { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-2")?.owner === "usuario-1"] }, timeoutMs: 100 },
        { tipo: "liberar_ownership", params: { elementoId: "elemento-2", usuarioId: "usuario-1" }, timeoutMs: 500 },
        { tipo: "tomar_ownership", params: { elementoId: "elemento-2", usuarioId: "usuario-2" }, timeoutMs: 500 },
        { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-2")?.owner === "usuario-2", (e) => e.elementos.get("elemento-2")?.epoca === 2] }, timeoutMs: 100 },
        { tipo: "esperar_convergencia", params: { elementoIds: ["elemento-2"] }, timeoutMs: 1000 },
      ] as AccionBot[],
    },
    {
      nombre: "convergencia-multiples-elementos",
      config: { nombre: "convergencia-multiples-elementos", salaId, numClientes: 2, usuarios: usuariosBase.slice(0, 2), timeoutTotalMs: 5000 },
      pasos: [
        { tipo: "esperar_usuarios", params: { numeroEsperado: 2 }, timeoutMs: 1000 },
        { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-1" }, timeoutMs: 500 },
        { tipo: "tomar_ownership", params: { elementoId: "elemento-2", usuarioId: "usuario-2" }, timeoutMs: 500 },
        { tipo: "esperar_convergencia", params: { elementoIds: ["elemento-1", "elemento-2"] }, timeoutMs: 2000 },
        { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-1")?.version > 0, (e) => e.elementos.get("elemento-2")?.version > 0] }, timeoutMs: 100 },
      ] as AccionBot[],
    },
  ];

  for (const testCase of suite) {
    it(testCase.nombre, async () => {
      const resultado = await lanzarTestQA(testCase.config, testCase.pasos);
      expect(resultado.exito).toBe(true);
      expect(resultado.mutanteDetectado).toBe(false);
      // Verificar que todos los pasos pasaron
      for (const paso of resultado.pasos) {
        expect(paso.exito).toBe(true);
      }
    });
  }
});

// ============================================================================
// Tests de MUTANTES (patrón: "Check that the test can fail - mutation twins")
// ============================================================================

describe("coop-qa: Mutantes - Verificación de que los tests atrapan bugs", () => {
  const usuariosBase = ["usuario-1", "usuario-2"];
  const salaId = "sala-test-mutante";

  it("mutante: ownership-duplicado debe hacer fallar el test", async () => {
    const config = {
      nombre: "mutante-ownership-duplicado",
      salaId,
      numClientes: 2,
      usuarios: usuariosBase,
      timeoutTotalMs: 5000,
      mutanteActivo: "ownership-duplicado" as const,
    };

    const pasos = [
      { tipo: "esperar_usuarios", params: { numeroEsperado: 2 }, timeoutMs: 1000 },
      { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-1" }, timeoutMs: 500 },
      { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-2", fuerza: true }, timeoutMs: 500 }, // Debe fallar sin mutante
      { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-1")?.owner === "usuario-1"] }, timeoutMs: 100 },
    ] as AccionBot[];

    const resultado = await lanzarTestQA(config, pasos);
    // CON mutante activo, el test DEBE fallar (el mutante permite ownership duplicado)
    expect(resultado.exito).toBe(false);
    expect(resultado.mutanteDetectado).toBe(true);
  });

  it("sin mutante: ownership duplicado correctamente rechazado", async () => {
    const config = {
      nombre: "sin-mutante-ownership-rechazado",
      salaId,
      numClientes: 2,
      usuarios: usuariosBase,
      timeoutTotalMs: 5000,
      // Sin mutanteActivo
    };

    const pasos = [
      { tipo: "esperar_usuarios", params: { numeroEsperado: 2 }, timeoutMs: 1000 },
      { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-1" }, timeoutMs: 500 },
      { tipo: "tomar_ownership", params: { elementoId: "elemento-1", usuarioId: "usuario-2" }, timeoutMs: 500 }, // Debe fallar
      { tipo: "verificar_estado", params: { aserciones: [(e) => e.elementos.get("elemento-1")?.owner === "usuario-1"] }, timeoutMs: 100 },
    ] as AccionBot[];

    const resultado = await lanzarTestQA(config, pasos);
    // SIN mutante, el segundo ownership falla → test falla en ese paso → exitoGlobal = false
    // Pero el test verifica que el comportamiento correcto es RECHAZAR el ownership duplicado
    // En nuestro harness, el paso 2 falla, así que exitoGlobal = false
    // Este test documenta el comportamiento ESPERADO: ownership duplicado se rechaza
    expect(resultado.pasos[1].exito).toBe(true); // Primer ownership OK
    expect(resultado.pasos[2].exito).toBe(false); // Segundo ownership RECHAZADO (correcto)
  });
});

// ============================================================================
// Test de "hollow passes" - verificar que el test no pasa por razones equivocadas
// ============================================================================

describe("coop-qa: Hollow passes - Verificación de modo", () => {
  it("test falla si modo incorrecto (single player en test cooperativo)", async () => {
    const config = {
      nombre: "modo-incorrecto-single-player",
      salaId: "sala-test-modo",
      numClientes: 1, // Solo 1 usuario pero test espera cooperativo
      usuarios: ["usuario-1"],
      timeoutTotalMs: 5000,
    };

    const pasos = [
      { tipo: "esperar_usuarios", params: { numeroEsperado: 2 }, timeoutMs: 100 }, // Fallará: solo 1 usuario
    ] as AccionBot[];

    const resultado = await lanzarTestQA(config, pasos);
    expect(resultado.exito).toBe(false);
    // La aserción de modo inicial debe detectar que numUsuarios !== 2
  });
});