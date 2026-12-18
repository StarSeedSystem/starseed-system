// src/lib/control-directo/__tests__/capas-modelos-1217.test.ts

import { describe, it, expect } from "vitest";
import {
  CapaModelo,
  tipoCapa,
  CapaReflejo,
  CapaDecisor,
  CapaAnclaje,
  CapaPlanificador,
  CapaEnjambre,
  configurarCapa,
  obtenerModeloParaCapa,
  repartirEnjambre,
  tipoPrivacidadCapa,
  type ConfiguracionCapaBase,
  type ModeloCapa,
  type TareaEnjambre,
  type AgenteDisponible,
  type ResultadoReparto,
} from "../capas-modelos";

describe("capas-modelos: tipos de capa", () => {
  it("define los cinco tipos de capa correctamente", () => {
    expect(tipoCapa.Reflejo).toBe("reflejo");
    expect(tipoCapa.Decisor).toBe("decisor");
    expect(tipoCapa.Anclaje).toBe("anclaje");
    expect(tipoCapa.Planificador).toBe("planificador");
    expect(tipoCapa.Enjambre).toBe("enjambre");
  });
});

describe("capas-modelos: CapaReflejo", () => {
  it("no usa modelo y tiene objetivo < 5ms", () => {
    const capa: CapaReflejo = {
      tipo: "reflejo",
      modelo: null,
      objetivoMs: 5,
      ordenesInstantaneas: ["click", "type", "press", "drag", "scroll", "open", "point", "inspect", "say", "done"],
    };
    expect(capa.modelo).toBeNull();
    expect(capa.objetivoMs).toBe(5);
    expect(capa.ordenesInstantaneas).toContain("click");
  });
});

describe("capas-modelos: CapaDecisor", () => {
  it("usa Cactus Needle o BitNet 1.58 local con objetivo < 100ms", () => {
    const capa: CapaDecisor = {
      tipo: "decisor",
      modelo: "cactus-needle",
      objetivoMs: 100,
      preguntas: ["esParaMi", "yaHecho", "esRiesgoso", "planViejo"],
    };
    expect(["cactus-needle", "bitnet-1.58"]).toContain(capa.modelo);
    expect(capa.objetivoMs).toBe(100);
    expect(capa.preguntas).toContain("esParaMi");
  });
});

describe("capas-modelos: CapaAnclaje", () => {
  it("usa árbol de accesibilidad o DOM; OmniParser como respaldo con objetivo < 300ms", () => {
    const capa: CapaAnclaje = {
      tipo: "anclaje",
      modelo: "arbol-accesibilidad",
      objetivoMs: 300,
      estrategias: ["arbol-accesibilidad", "dom", "omniparser"],
    };
    expect(capa.estrategias[0]).toBe("arbol-accesibilidad");
    expect(capa.estrategias).toContain("omniparser");
    expect(capa.objetivoMs).toBe(300);
  });
});

describe("capas-modelos: CapaPlanificador", () => {
  it("usa Laya/Jev/Bonsai local → servidores StarSeed → proveedores externos gratis primero", () => {
    const capa: CapaPlanificador = {
      tipo: "planificador",
      modelo: "laya-local",
      objetivoMs: 1000,
      cadena: [
        { fuente: "local", modelos: ["laya", "jev", "bonsai"] },
        { fuente: "starseed-publico", modelos: ["astraura-158-nube"] },
        { fuente: "starseed-privado", modelos: ["astraura-158-nube"] },
        { fuente: "externo-gratis", modelos: ["openrouter-free", "groq-free", "nvidia-nim"] },
      ],
    };
    expect(capa.cadena[0].fuente).toBe("local");
    expect(capa.cadena[0].modelos).toContain("laya");
    expect(capa.cadena[capa.cadena.length - 1].fuente).toBe("externo-gratis");
    expect(capa.objetivoMs).toBe(1000);
  });
});

describe("capas-modelos: CapaEnjambre", () => {
  it("reparte tarea grande en subtareas con agentes rápidos en paralelo", () => {
    const capa: CapaEnjambre = {
      tipo: "enjambre",
      modelo: "enjambre",
      objetivoMs: 0,
      maxAgentesParalelos: 5,
      permiteAgentesPrestados: true,
      soloEquipo: false,
    };
    expect(capa.maxAgentesParalelos).toBe(5);
    expect(capa.permiteAgentesPrestados).toBe(true);
    expect(capa.soloEquipo).toBe(false);
  });

  it("respeta la opción 'nada sale del equipo' con soloEquipo: true", () => {
    const capa: CapaEnjambre = {
      tipo: "enjambre",
      modelo: "enjambre",
      objetivoMs: 0,
      maxAgentesParalelos: 3,
      permiteAgentesPrestados: false,
      soloEquipo: true,
    };
    expect(capa.soloEquipo).toBe(true);
    expect(capa.permiteAgentesPrestados).toBe(false);
  });
});

describe("capas-modelos: configurarCapa", () => {
  it("crea configuración válida para cada capa", () => {
    const reflejo = configurarCapa("reflejo", {});
    expect(reflejo.tipo).toBe("reflejo");
    expect(reflejo.modelo).toBeNull();

    const decisor = configurarCapa("decisor", { modelo: "bitnet-1.58" });
    expect(decisor.tipo).toBe("decisor");
    expect(decisor.modelo).toBe("bitnet-1.58");

    const anclaje = configurarCapa("anclaje", { modelo: "dom" });
    expect(anclaje.tipo).toBe("anclaje");
    expect(anclaje.modelo).toBe("dom");

    const planificador = configurarCapa("planificador", { modelo: "jev-local" });
    expect(planificador.tipo).toBe("planificador");
    expect(planificador.modelo).toBe("jev-local");

    const enjambre = configurarCapa("enjambre", { maxAgentesParalelos: 4, soloEquipo: true }) as CapaEnjambre;
    expect(enjambre.tipo).toBe("enjambre");
    expect(enjambre.maxAgentesParalelos).toBe(4);
    expect(enjambre.soloEquipo).toBe(true);
  });
});

describe("capas-modelos: obtenerModeloParaCapa", () => {
  it("devuelve el modelo configurado para cada capa", () => {
    const cfgReflejo = configurarCapa("reflejo", {});
    expect(obtenerModeloParaCapa(cfgReflejo)).toBeNull();

    const cfgDecisor = configurarCapa("decisor", { modelo: "cactus-needle" });
    expect(obtenerModeloParaCapa(cfgDecisor)).toBe("cactus-needle");

    const cfgPlanificador = configurarCapa("planificador", { modelo: "laya-local" });
    expect(obtenerModeloParaCapa(cfgPlanificador)).toBe("laya-local");
  });
});

describe("capas-modelos: tipoPrivacidadCapa", () => {
  it("clasifica la privacidad de cada capa", () => {
    expect(tipoPrivacidadCapa("reflejo")).toBe("local");
    expect(tipoPrivacidadCapa("decisor")).toBe("local");
    expect(tipoPrivacidadCapa("anclaje")).toBe("local");
    expect(tipoPrivacidadCapa("planificador")).toBe("configurable");
    expect(tipoPrivacidadCapa("enjambre")).toBe("configurable");
  });
});

describe("capas-modelos: repartirEnjambre", () => {
  const agentesBase: AgenteDisponible[] = [
    { id: "agente-1", capacidad: "rapido", modelo: "cactus-needle", privacidad: "local", libre: true },
    { id: "agente-2", capacidad: "deliberador", modelo: "bitnet-1.58", privacidad: "local", libre: true },
    { id: "agente-3", capacidad: "planificador", modelo: "laya-local", privacidad: "local", libre: true },
    { id: "agente-4", capacidad: "rapido", modelo: "cactus-needle", privacidad: "cuenta", libre: true },
    { id: "agente-5", capacidad: "deliberador", modelo: "bitnet-1.58", privacidad: "publico", libre: false },
  ];

  it("asigna subtareas a agentes por capacidad", () => {
    const tarea: TareaEnjambre = {
      id: "tarea-1",
      subtareas: [
        { id: "sub-1", tipo: "reflejo", prioridad: "alta" },
        { id: "sub-2", tipo: "decisor", prioridad: "alta" },
        { id: "sub-3", tipo: "planificador", prioridad: "media" },
      ],
      privacidad: "privada",
    };

    const resultado = repartirEnjambre(tarea, agentesBase, { soloEquipo: false });
    expect(resultado.asignaciones.length).toBe(3);
    expect(resultado.asignaciones[0].agenteId).toBe("agente-1"); // reflejo -> rapido
    expect(resultado.asignaciones[1].agenteId).toBe("agente-2"); // decisor -> deliberador
    expect(resultado.asignaciones[2].agenteId).toBe("agente-3"); // planificador -> planificador
  });

  it("filtra por privacidad: tarea privada solo usa agentes propios o de la cuenta", () => {
    const tarea: TareaEnjambre = {
      id: "tarea-privada",
      subtareas: [{ id: "sub-1", tipo: "reflejo", prioridad: "alta" }],
      privacidad: "privada",
    };

    const resultado = repartirEnjambre(tarea, agentesBase, { soloEquipo: false });
    // agente-5 es público y no libre, agente-4 es de la cuenta
    expect(resultado.asignaciones[0].agenteId).not.toBe("agente-5");
  });

  it("respeta soloEquipo: true - no usa agentes prestados de la cuenta", () => {
    const tarea: TareaEnjambre = {
      id: "tarea-equipo",
      subtareas: [{ id: "sub-1", tipo: "reflejo", prioridad: "alta" }],
      privacidad: "privada",
    };

    const resultado = repartirEnjambre(tarea, agentesBase, { soloEquipo: true });
    // Solo agentes con privacidad "local" (propios)
    expect(resultado.asignaciones[0].agenteId).toBe("agente-1");
    expect(resultado.asignaciones.every(a => a.agenteId !== "agente-4")).toBe(true);
  });

  it("respeta agentes no libres (libre: false)", () => {
    const tarea: TareaEnjambre = {
      id: "tarea-ocupada",
      subtareas: [
        { id: "sub-1", tipo: "reflejo", prioridad: "alta" },
        { id: "sub-2", tipo: "reflejo", prioridad: "alta" },
        { id: "sub-3", tipo: "reflejo", prioridad: "alta" },
      ],
      privacidad: "publica",
    };

    const agentesOcupados: AgenteDisponible[] = [
      { id: "a1", capacidad: "rapido", modelo: "cactus-needle", privacidad: "local", libre: true },
      { id: "a2", capacidad: "rapido", modelo: "cactus-needle", privacidad: "local", libre: false },
      { id: "a3", capacidad: "rapido", modelo: "cactus-needle", privacidad: "local", libre: true },
    ];

    const resultado = repartirEnjambre(tarea, agentesOcupados, { soloEquipo: false });
    expect(resultado.asignaciones.length).toBe(2); // solo 2 agentes libres
    expect(resultado.asignaciones.every(a => a.agenteId !== "a2")).toBe(true);
  });

  it("devuelve subtareas sin asignar si no hay agentes disponibles", () => {
    const tarea: TareaEnjambre = {
      id: "tarea-imposible",
      subtareas: [{ id: "sub-1", tipo: "planificador", prioridad: "alta" }],
      privacidad: "privada",
    };

    const agentesSinPlanificador: AgenteDisponible[] = [
      { id: "a1", capacidad: "rapido", modelo: "cactus-needle", privacidad: "local", libre: true },
    ];

    const resultado = repartirEnjambre(tarea, agentesSinPlanificador, { soloEquipo: false });
    expect(resultado.sinAsignar.length).toBe(1);
    expect(resultado.sinAsignar[0].id).toBe("sub-1");
  });
});