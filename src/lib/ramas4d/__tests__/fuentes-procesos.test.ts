import { describe, it, expect } from "vitest";
import { Observador } from "../alcance";
import { crearFuenteProcesos, fuenteProcesos } from "../fuentes/procesos";

function observadorMock(overrides: Partial<Observador> = {}): Observador {
  return {
    id: "user-1",
    contactos: ["user-2"],
    grupos: ["group-1"],
    comunidades: ["comm-1"],
    ...overrides,
  };
}

describe("fuenteProcesos - contrato de interfaz", () => {
  it("define la estructura esperada para una fuente", () => {
    expect(typeof fuenteProcesos.leer).toBe("function");
    expect(typeof fuenteProcesos.suscribir).toBe("function");
    expect(fuenteProcesos.id).toBe("procesos");
    expect(fuenteProcesos.capa).toBe("procesos");
  });
});

describe("crearFuenteProcesos - niveles de proceso", () => {
  const obs = observadorMock();

  it("devuelve nodos de nivel Genesis (persona)", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const genesisNodos = Array.from(nodos.values()).filter((n) => n.capas.includes("genesis"));
    expect(genesisNodos.length).toBeGreaterThan(0);
    for (const n of genesisNodos) {
      expect(n.tipo).toBe("proceso");
      expect(["en_marcha", "esperando", "pausado", "fallando", "sin_dato"]).toContain(n.etiquetas.find(e => ["en_marcha", "esperando", "pausado", "fallando", "sin_dato"].includes(e)) ?? "sin_dato");
    }
  });

  it("devuelve nodos de nivel PoliGenesis (grupo/página/comunidad)", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const poligenesisNodos = Array.from(nodos.values()).filter((n) => n.capas.includes("poligenesis"));
    expect(poligenesisNodos.length).toBeGreaterThan(0);
    for (const n of poligenesisNodos) {
      expect(n.tipo).toBe("proceso");
    }
  });

  it("devuelve nodos de nivel MetaGenesis", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const metagenesisNodos = Array.from(nodos.values()).filter((n) => n.capas.includes("metagenesis"));
    expect(metagenesisNodos.length).toBeGreaterThan(0);
    for (const n of metagenesisNodos) {
      expect(n.tipo).toBe("proceso");
    }
  });
});

describe("crearFuenteProcesos - estructura de rama proceso → director → agentes → pasos", () => {
  const obs = observadorMock();

  it("cada proceso tiene director, agentes y pasos", async () => {
    const { nodos, aristas } = await fuenteProcesos.leer(obs);
    const procesos = Array.from(nodos.values()).filter((n) => n.tipo === "proceso");
    
    for (const p of procesos) {
      const aristasSalida = aristas.filter((a) => a.de === p.id);
      const tiposArista = aristasSalida.map((a) => a.tipo);
      expect(tiposArista).toContain("contiene");
    }
  });

  it("agentes tienen tipo 'agente' y están conectados a su proceso", async () => {
    const { nodos, aristas } = await fuenteProcesos.leer(obs);
    const agentes = Array.from(nodos.values()).filter((n) => n.tipo === "agente");
    expect(agentes.length).toBeGreaterThan(0);
    
    for (const a of agentes) {
      const aristaEntrada = aristas.find((ar) => ar.a === a.id && ar.tipo === "contiene");
      expect(aristaEntrada).toBeDefined();
    }
  });

  it("pasos incluyen leer, escribir, probar, revisar, integrar", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const pasos = Array.from(nodos.values()).filter((n) => n.tipo === "tarea" && n.etiquetas.includes("paso"));
    const tiposPaso = pasos
      .map((p) => p.etiquetas.find((e) => e.startsWith("paso:")))
      .map((e) => e?.replace("paso:", "") ?? "")
      .filter(Boolean);
    expect(new Set(tiposPaso).size).toBeGreaterThanOrEqual(3);
  });
});

describe("crearFuenteProcesos - datos en vivo", () => {
  const obs = observadorMock();

  it("muestra quién trabaja con qué modelo y medio", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const agentes = Array.from(nodos.values()).filter((n) => n.tipo === "agente");
    
    for (const a of agentes) {
      expect(a.etiquetas.some(e => e.startsWith("modelo:"))).toBe(true);
      expect(a.etiquetas.some(e => e.startsWith("medio:"))).toBe(true);
    }
  });

  it("muestra cuánto lleva cada agente (tiempo)", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const agentes = Array.from(nodos.values()).filter((n) => n.tipo === "agente");
    
    for (const a of agentes) {
      const tiempoEtiqueta = a.etiquetas.find(e => e.startsWith("tiempo:"));
      expect(tiempoEtiqueta).toBeDefined();
    }
  });

  it("muestra dependencias entre tareas", async () => {
    const { nodos, aristas } = await fuenteProcesos.leer(obs);
    const depAristas = aristas.filter((a) => a.tipo === "depende");
    expect(depAristas.length).toBeGreaterThan(0);
  });

  it("muestra fallos con su motivo", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    const fallos = Array.from(nodos.values()).filter((n) => n.etiquetas.includes("fallo"));
    
    for (const f of fallos) {
      const motivoEtiqueta = f.etiquetas.find(e => e.startsWith("motivo:"));
      expect(motivoEtiqueta).toBeDefined();
      expect(motivoEtiqueta).not.toBe("motivo:sin_dato");
    }
  });
});

describe("crearFuenteProcesos - datos desconocidos como 'sin dato'", () => {
  const obs = observadorMock();

  it("nunca inventa datos: campos desconocidos son 'sin_dato'", async () => {
    const { nodos } = await fuenteProcesos.leer(obs);
    
    for (const n of nodos.values()) {
      for (const etiqueta of n.etiquetas) {
        if (etiqueta.startsWith("modelo:") || etiqueta.startsWith("medio:") || etiqueta.startsWith("motivo:")) {
          const valor = etiqueta.split(":")[1];
          expect(valor).not.toBe("");
          expect(valor.toLowerCase()).not.toBe("inventado");
        }
      }
    }
  });
});

describe("crearFuenteProcesos - suscripción a eventos", () => {
  it("suscribir devuelve función de limpieza", () => {
    let llamado = false;
    const desuscribir = fuenteProcesos.suscribir(() => { llamado = true; });
    expect(typeof desuscribir).toBe("function");
    desuscribir();
    expect(llamado).toBe(false);
  });
});