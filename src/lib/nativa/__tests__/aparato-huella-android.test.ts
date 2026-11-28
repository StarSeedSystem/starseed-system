import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(process.cwd(), "native", "src-tauri", "src");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");

describe("NEU1128A · Huella Android · ID de instalación", () => {
  const huella = leer("aparato_huella.rs");

  it("la rama Android ya no devuelve el Err fijo 'ANDROID_ID aún sin puente nativo'", () => {
    expect(huella).not.toContain("ANDROID_ID aún sin puente nativo");
  });

  it("usa ID de instalación: lee/escribe aparato-id en app_data_dir", () => {
    expect(huella).toContain("aparato-id");
    expect(huella).toContain("app_data_dir");
    expect(huella).toContain("leer_id");
    expect(huella).toContain("escribir_id");
  });

  it("genera 32 bytes aleatorios con OsRng y los convierte con nuevo_id", () => {
    expect(huella).toContain("OsRng");
    expect(huella).toContain("fill_bytes");
    expect(huella).toContain("[0u8; 32]");
    expect(huella).toContain("nuevo_id");
  });

  it("no imprime el ID en claro (ni println! ni eprintln! con el id)", () => {
    // Buscar cualquier println!/eprintln! que contenga 'id' o 'huella' cerca
    const lineas = huella.split("\n");
    for (const linea of lineas) {
      const l = linea.trim();
      if ((l.startsWith("println!") || l.startsWith("eprintln!")) && (l.includes("id") || l.includes("huella"))) {
        // Permitir logs genéricos que no imprimen el valor
        if (!l.includes("aparato nuevo") && !l.includes("verificar") && !l.includes("Error")) {
          throw new Error(`Log sospechoso con posible ID en claro: ${linea}`);
        }
      }
    }
  });

  it("usa la función huella_de del módulo lógico (SHA-256 + sal)", () => {
    expect(huella).toContain("huella_de");
    expect(huella).not.toContain("calcular_huella");
  });

  it("el módulo lógico aparato_huella_logica.rs existe y exporta las funciones puras", () => {
    const logica = leer("aparato_huella_logica.rs");
    expect(logica).toContain("pub fn id_valido");
    expect(logica).toContain("pub fn nuevo_id");
    expect(logica).toContain("pub fn huella_de");
    expect(logica).toContain("pub fn leer_id");
    expect(logica).toContain("pub fn escribir_id");
    expect(logica).toContain("pub fn ruta_id");
  });

  it("aparato_huella_logica.rs tiene tests unitarios (≥6)", () => {
    const logica = leer("aparato_huella_logica.rs");
    const tests = logica.match(/#\[test\]/g);
    expect(tests).not.toBeNull();
    expect(tests!.length).toBeGreaterThanOrEqual(6);
  });
});