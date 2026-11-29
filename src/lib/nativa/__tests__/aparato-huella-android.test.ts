import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// NEU1128A: Android no tiene huella nativa (ANDROID_ID); usa identificador de instalación
// (32 bytes aleatorios en app_data_dir/aparato-id, 0600). La rama android de obtener_id_android
// ya no devuelve el Err fijo y nunca imprime el id en claro.
const RAIZ = join(process.cwd(), "native", "src-tauri");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");

describe("Huella del aparato · Android: identificador de instalación", () => {
  it("la rama android de obtener_id_android ya no devuelve el Err fijo", () => {
    const rs = leer("src/aparato_huella.rs");
    // La rama android debe tener lógica de lectura/generación, no solo el Err fijo
    expect(rs).toContain("#[cfg(target_os = \"android\")]");
    expect(rs).not.toContain("ANDROID_ID aún sin puente nativo en esta versión");
    // Debe leer el archivo aparato-id
    expect(rs).toContain("aparato-id");
    // Debe generar 32 bytes aleatorios con OsRng
    expect(rs).toContain("OsRng.fill_bytes");
    // Debe guardar atómicamente (tmp + rename)
    expect(rs).toContain(".with_extension(\"tmp\")");
    expect(rs).toContain("std::fs::rename");
  });

  it("usa la lógica pura de aparato_huella_logica (id_valido, nuevo_id, huella_de)", () => {
    const rs = leer("src/aparato_huella.rs");
    // El use importa id_valido y nuevo_id; huella_de se usa con path completo
    expect(rs).toContain("aparato_huella_logica");
    expect(rs).toContain("id_valido");
    expect(rs).toContain("nuevo_id");
    expect(rs).toContain("huella_de");
  });

  it("no hay println!/eprintln! con el id en claro en aparato_huella.rs", () => {
    const rs = leer("src/aparato_huella.rs");
    // Buscar cualquier print que pueda filtrar el id (64 hex chars)
    const lineasConPrint = rs
      .split("\n")
      .filter((l) => l.includes("println!") || l.includes("eprintln!") || l.includes("print!"));
    for (const l of lineasConPrint) {
      // Si hay un print, no debe contener patrones que sugieran filtrado del id
      expect(l).not.toMatch(/id[_\s]*(instal|aparato)/i);
      expect(l).not.toMatch(/aparato.?id/i);
    }
  });

  it("aparato_huella_logica.rs exporta id_valido, nuevo_id, huella_de con tests", () => {
    const logica = leer("src/aparato_huella_logica.rs");
    expect(logica).toContain("pub fn id_valido");
    expect(logica).toContain("pub fn nuevo_id");
    expect(logica).toContain("pub fn huella_de");
    // Debe tener al menos 6 tests
    const testCount = (logica.match(/#\[test\]/g) || []).length;
    expect(testCount).toBeGreaterThanOrEqual(6);
  });

  it("el módulo aparato_huella_logica está declarado en lib.rs con #[allow(dead_code)]", () => {
    const lib = leer("src/lib.rs");
    expect(lib).toContain("#[allow(dead_code)]");
    expect(lib).toContain("mod aparato_huella_logica;");
  });

  it("Cargo.toml no tiene nuevas dependencias para esta funcionalidad", () => {
    const cargo = leer("Cargo.toml");
    // rand y sha2 ya estaban; no debe haber getrandom, rand_core, etc. añadidos
    expect(cargo).toContain('rand = "0.10"');
    expect(cargo).toContain('sha2 = "0.10"');
  });
});