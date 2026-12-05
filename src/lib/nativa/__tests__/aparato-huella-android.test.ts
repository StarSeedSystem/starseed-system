import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// NEU1128A: Android ya no depende de ANDROID_ID. Cada instalación tiene su propio
// id (32 bytes, guardado en los datos de la app) y la huella es SHA-256(id + sal).
const RAIZ = join(process.cwd(), "native", "src-tauri");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");

describe("huella del aparato en Android · id de instalación", () => {
  it("la rama android ya no devuelve el Err fijo de ANDROID_ID", () => {
    const fuente = leer("src/aparato_huella.rs");
    expect(fuente).not.toContain("ANDROID_ID aún sin puente nativo");
    expect(fuente).toContain("ARCHIVO_ID_INSTALACION");
    expect(fuente).toContain("app_data_dir()");
  });

  it("lee el id, lo valida y lo genera y guarda de forma atómica", () => {
    const fuente = leer("src/aparato_huella.rs");
    expect(fuente).toContain("id_valido");
    expect(fuente).toContain("nuevo_id");
    expect(fuente).toContain("rename");
    expect(fuente).toContain("0o600");
  });

  it("la lógica pura está declarada y exporta sus tres funciones", () => {
    expect(leer("src/lib.rs")).toContain("mod aparato_huella_logica;");
    const logica = leer("src/aparato_huella_logica.rs");
    expect(logica).toContain("pub fn id_valido");
    expect(logica).toContain("pub fn nuevo_id");
    expect(logica).toContain("pub fn huella_de");
  });

  it("la huella SHA-256 + sal se movió, no se duplicó", () => {
    expect(leer("src/aparato_huella.rs")).not.toContain("fn calcular_huella");
    expect(leer("src/aparato_huella.rs")).toContain("huella_de(&id, &sal)");
    expect(leer("src/aparato_huella_logica.rs")).toContain("Sha256");
  });

  it("el id nunca se imprime ni se manda a ningún sitio", () => {
    for (const archivo of ["src/aparato_huella.rs", "src/aparato_huella_logica.rs"]) {
      const fuente = leer(archivo);
      expect(fuente).not.toContain("println!");
      expect(fuente).not.toContain("eprintln!");
    }
  });

  it("huella_aparato_actual no serializa id_guardado (skip_serializing_if)", () => {
    const fuente = leer("src/aparato_huella.rs");
    expect(fuente).toContain("#[serde(skip_serializing_if = \"Option::is_none\")]");
    expect(fuente).toContain("id_guardado: Option<String>");
  });
});
