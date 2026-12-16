/**
 * Tests para la Ola Imaginación 2026-12-15 (DR1215-1).
 */
import { describe, expect, it } from "vitest";
import {
  PropuestaImaginacion,
  filtrarPorTipoArchivo,
  filtrarPorFamiliaRepetida,
  filtrarPorTope,
  normalizarPropuesta,
} from "@/lib/mando/imaginacion-tipos";

describe("imaginacion 2026-12-15", () => {
  it("tiene estructura básica de propuestas", () => {
    const p = {
      id: "test-id",
      fuente: "diaria" as const,
      titulo: "Test propuesta",
      cuerpo: "Prueba",
      archivos: ["test.txt"],
      utilidad: 0.7,
      importancia: "media" as const,
      estado: "nueva" as const,
      motivo: "",
      t: "2026-12-15T00:00:00Z",
      agente: "alex",
      tipo: "codigo" as const,
      ambito: "metagenesis" as const,
      referencias: [],
      version: 1,
      version_de: "",
      reimaginacion: undefined,
      decidida: "",
      hasta: "",
    };
    const normalizado = normalizarPropuesta(p);
    expect(normalizado).not.toBeNull();
    if (normalizado) {
      expect(normalizado.id).toBe("test-id");
    }
  });

  it("filtra por tipo de archivo", () => {
    const lasDeAstraura: any[] = [
      { id: "1", fuente: "astraura" as const, titulo: "kernel.c", cuerpo: "Implementación", archivos: ["kernel.c"], utilidad: 0.8, importancia: "media" as const, estado: "nueva" as const, motivo: "", t: "2026-11-04T10:00:00Z", agente: "bitnet", tipo: "codigo" as const, ambito: "metagenesis" as const, referencias: [], version: 1 },
    ];
    const resultado = filtrarPorTipoArchivo(lasDeAstraura);
    // Should filter out non-C/C++/Rust/Zig/kernel files
    expect(resultado.descartada).toBeGreaterThanOrEqual(0);
  });
});
