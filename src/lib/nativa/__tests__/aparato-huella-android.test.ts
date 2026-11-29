/*
 * NEU1128A · Guardia del identificador de instalación de Android.
 * La huella nativa de Android ya no puede rendirse con un Err fijo: lee (o genera una vez)
 * `aparato-id` en el directorio de datos de la app. Y ese id NUNCA se imprime ni se envía:
 * solo se usa hasheado. La lógica pura vive en `aparato_huella_logica.rs`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(process.cwd(), "native/src-tauri/src");
const rust = (archivo: string) => readFileSync(join(RAIZ, archivo), "utf8");

function ramaAndroid(fuente: string): string {
  const inicio = fuente.indexOf('#[cfg(target_os = "android")]');
  expect(inicio, "falta la rama #[cfg(target_os = \"android\")]").toBeGreaterThan(-1);
  const fin = fuente.indexOf('#[cfg(not(target_os = "android"))]', inicio);
  expect(fin, "falta la rama #[cfg(not(target_os = \"android\"))]").toBeGreaterThan(inicio);
  return fuente.slice(inicio, fin);
}

function lineasQueImprimen(fuente: string, patron: RegExp): string[] {
  return fuente
    .split("\n")
    .filter((linea) => /(?:println|eprintln)!\s*\(/.test(linea) && patron.test(linea));
}

describe("NEU1128A · huella de Android por identificador de instalación", () => {
  const huella = rust("aparato_huella.rs");
  const logica = rust("aparato_huella_logica.rs");

  it("la rama android ya no devuelve el Err fijo de «sin puente nativo»", () => {
    const android = ramaAndroid(huella);
    expect(android).not.toContain("ANDROID_ID aún sin puente nativo");
    expect(android).toMatch(/aparato_huella_logica::/);
  });

  it("la rama android lee o genera `aparato-id` y lo guarda de forma atómica", () => {
    const android = ramaAndroid(huella);
    expect(android).toContain("aparato-id");
    expect(android).toMatch(/rename/);
    expect(android).toMatch(/create_dir_all/);
  });

  it("el id de instalación nunca se imprime ni se registra", () => {
    expect(lineasQueImprimen(huella, /\bid\b|aparato-id|huella/)).toEqual([]);
    expect(lineasQueImprimen(logica, /\bid\b|aparato-id|huella/)).toEqual([]);
    expect(ramaAndroid(huella)).not.toMatch(/(?:println|eprintln)!/);
  });

  it("la huella se calcula con la misma SHA-256 + sal, sin duplicarla en aparato_huella.rs", () => {
    expect(huella).not.toMatch(/fn calcular_huella\s*\(/);
    expect(logica).toMatch(/Sha256::new\(\)/);
    expect(logica).toMatch(/fn huella_de\s*\(\s*id: &str,\s*sal: &str\s*\)/);
  });

  it("la lógica pura expone id_valido, nuevo_id y huella_de, y tiene sus pruebas", () => {
    expect(logica).toMatch(/pub fn id_valido\s*\(\s*texto: &str\s*\)\s*->\s*bool/);
    expect(logica).toMatch(/pub fn nuevo_id\s*\(\s*bytes: &\[u8; 32\]\s*\)\s*->\s*String/);
    expect(logica).toMatch(/pub fn huella_de\s*\(/);
    expect(logica).toMatch(/#\[cfg\(test\)\]/);
  });

  it("la lógica pura no toca disco, red ni procesos", () => {
    expect(logica).not.toMatch(/std::fs|std::process|std::net/);
    expect(logica).not.toMatch(/(?:println|eprintln)!/);
  });

  it("lib.rs declara el módulo puro junto a aparato_huella", () => {
    const lib = rust("lib.rs");
    expect(lib).toMatch(/#\[allow\(dead_code\)\]\s*\nmod aparato_huella_logica;/);
    expect(lib).toMatch(/\nmod aparato_huella;/);
  });
});
