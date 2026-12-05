/**
 * Tests para el filtro de entrada de Astraura (Ola 1102A)
 */
import { describe, expect, it } from "vitest";
import {
  PropuestaImaginacion,
  etiquetaFiltradasAstraura,
  type FiltroAstraura,
  filtroAstraura,
  familiaAstraura,
  filtrarPorTipoArchivo,
  filtrarPorFamiliaRepetida,
  filtrarPorTope,
  tieneAutorizacionInventada,
  etiquetaMedidorAstraura,
} from "@/lib/mando/imaginacion-tipos";

const hoy = new Date().toISOString().split("T")[0];

const lasDeAstraura: PropuestaImaginacion[] = [
  {
    id: "1",
    fuente: "astraura" as const,
    titulo: "Optimización ARM NEON para kernel",
    cuerpo: "Implementación del kernel",
    archivos: ["kernel.c", "README.md"],
    utilidad: 0.8,
    importancia: "media" as const,
    estado: "nueva" as const,
    motivo: "",
    t: hoy + "T10:00:00Z",
    agente: "bitnet",
    tipo: "codigo" as const,
    ambito: "metagenesis" as const,
    referencias: [],
    version: 1,
    version_de: "",
    reimaginacion: undefined,
    decidida: "",
    hasta: "",
  },
  {
    id: "2",
    fuente: "astraura" as const,
    titulo: "⚡ [AUTORIZADO] Optimización ARM NEON para kernel",
    cuerpo: "Implementación",
    archivos: ["kernel.rs"],
    utilidad: 0.7,
    importancia: "alta" as const,
    estado: "nueva" as const,
    motivo: "",
    t: hoy + "T11:00:00Z",
    agente: "bitnet",
    tipo: "codigo" as const,
    ambito: "metagenesis" as const,
    referencias: [],
    version: 1,
    version_de: "",
    reimaginacion: undefined,
    decidida: "",
    hasta: "",
  },
  {
    id: "3",
    fuente: "astraura" as const,
    titulo: "Esquema de Agente Mutado: Hephaestus-NEON",
    cuerpo: "Nuevo esquema",
    archivos: ["schema.rs"],
    utilidad: 0.9,
    importancia: "media" as const,
    estado: "nueva" as const,
    motivo: "",
    t: hoy + "T12:00:00Z",
    agente: "bitnet",
    tipo: "diseno" as const,
    ambito: "metagenesis" as const,
    referencias: [],
    version: 1,
    version_de: "",
    reimaginacion: undefined,
    decidida: "",
    hasta: "",
  },
  {
    id: "4",
    fuente: "astraura" as const,
    titulo: "Otro kernel NEON: kernel",
    cuerpo: "Mismo kernel",
    archivos: ["kernel.c"],
    utilidad: 0.6,
    importancia: "baja" as const,
    estado: "nueva" as const,
    motivo: "",
    t: hoy + "T13:00:00Z",
    agente: "bitnet",
    tipo: "codigo" as const,
    ambito: "metagenesis" as const,
    referencias: [],
    version: 1,
    version_de: "",
    reimaginacion: undefined,
    decidida: "",
    hasta: "",
  },
];

describe("filtroAstraura (Ola 1102A)", () => {
  it("filtra por tipo de archivo (solo C, C++, Rust, Zig, kernel)", () => {
    const todosLosArchivos = lasDeAstraura.flatMap((p) => p.archivos || []);
    const resultados = filtrarPorTipoArchivo(todosLosArchivos);
    expect(resultados.entrada).toBe(4);
    expect(resultados.descartada).toBe(1);
  });

  it("extrae familia de título sin autorización ni símbolos", () => {
    expect(familiaAstraura("Optimización ARM NEON para kernel")).toBe("optimizacion arm neon");
    expect(familiaAstraura("⚡ [AUTORIZADO] Optimización ARM NEON para kernel")).toBe("optimizacion arm neon");
    expect(familiaAstraura("Esquema de Agente Mutado: Hephaestus-NEON")).toBe("esquema de agente");
    expect(familiaAstraura("kernel.c: corregir bug")).toBe("kernelc corregir bug");
  });

  it("detecta autorización inventada en título o cuerpo", () => {
    const conAuth = lasDeAstraura[1];
    expect(tieneAutorizacionInventada(conAuth)).toBe(true);
    const sinAuth = lasDeAstraura[0];
    expect(tieneAutorizacionInventada(sinAuth)).toBe(false);
  });

  it("muestra la etiqueta correcta del medidor", () => {
    const f: any = {
      fecha: hoy,
      vistas: lasDeAstraura.length,
      entran: 3,
      filtradas: {
        tipoArchivo: { entrada: 3, descartada: 1 },
        familiaRepetida: { entrada: 3, descartada: 0 },
        tope: { entrada: 3, descartada: 0 },
      },
      autorizacionInventada: true,
    };
    expect(etiquetaMedidorAstraura(f)).toBe("Filtradas de Astraura hoy: 3 (familia 0 · tipo 1 · tope 3)");
  });
});

const filtroBase: FiltroAstraura = {
  fecha: "2026-11-04",
  tope_dia: 3,
  ventana_dias: 7,
  vistas: 15,
  entran: 0,
  filtradas: { "familia repetida": 5, "tipo de archivo": 10, tope: 0, credenciales: 2 },
  autorizacion_inventada: 1,
};

describe("etiquetaFiltradasAstraura (IMG1102Db)", () => {
  it("pinta la línea compacta con el total y el desglose por motivo", () => {
    expect(etiquetaFiltradasAstraura(filtroBase, "2026-11-04")).toBe(
      "Filtradas de Astraura hoy: 15 (familia 5 · tipo 10 · tope 0) · 2 por credenciales · 1 con autorización inventada",
    );
  });

  it("el total son las descartadas (vistas − entran), no una suma que se infla", () => {
    const f: FiltroAstraura = { ...filtroBase, vistas: 690, entran: 8, autorizacion_inventada: 0, filtradas: { "familia repetida": 303, "tipo de archivo": 320, tope: 59 } };
    expect(etiquetaFiltradasAstraura(f, "2026-11-04")).toBe("Filtradas de Astraura hoy: 682 (familia 303 · tipo 320 · tope 59)");
  });

  it("un día distinto se dice con su fecha, y sin credenciales ni inventadas no añade coletilla", () => {
    const ayer: FiltroAstraura = { ...filtroBase, fecha: "2026-11-03", autorizacion_inventada: 0, filtradas: { "familia repetida": 1, "tipo de archivo": 2, tope: 3 } };
    expect(etiquetaFiltradasAstraura(ayer, "2026-11-04")).toBe("Filtradas de Astraura el 2026-11-03: 15 (familia 1 · tipo 2 · tope 3)");
  });

  it("sin resumen → null (el panel no inventa una línea)", () => {
    expect(etiquetaFiltradasAstraura(null, "2026-11-04")).toBeNull();
    expect(etiquetaFiltradasAstraura(undefined, "2026-11-04")).toBeNull();
  });

  it("cifras ausentes o inválidas cuentan 0 y el total nunca es negativo", () => {
    const raro = { fecha: "", vistas: 3, entran: 9 } as unknown as FiltroAstraura;
    expect(etiquetaFiltradasAstraura(raro, "2026-11-04")).toBe("Filtradas de Astraura el último ciclo: 0 (familia 0 · tipo 0 · tope 0)");
    const sinFiltradas = { ...filtroBase, filtradas: undefined } as unknown as FiltroAstraura;
    expect(etiquetaFiltradasAstraura(sinFiltradas, "2026-11-04")).toContain("15 (familia 0 · tipo 0 · tope 0)");
  });
});
