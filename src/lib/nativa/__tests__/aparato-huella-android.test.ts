import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// NEU1128A: la huella de Android ya no depende de un ANDROID_ID sin puente Kotlin. Ahora usa un
// IDENTIFICADOR DE INSTALACIÓN: 32 bytes aleatorios generados la primera vez y guardados en el
// directorio de datos de la app (aparato-id, 0600), escritura atómica (tmp + rename). Sobrevive a
// las actualizaciones y es distinto en cada aparato: dos teléfonos del mismo modelo ya se
// distinguen. El id nunca se imprime ni se envía: solo se usa hasheado (huella_de, SHA-256 + sal).
const RAIZ = join(process.cwd(), "native", "src-tauri");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");

describe("Huella de aparato Android · identificador de instalación (NEU1128A)", () => {
  const rs = leer("src/aparato_huella.rs");
  const logica = leer("src/aparato_huella_logica.rs");
  const lib = leer("src/lib.rs");
  const cargo = leer("Cargo.toml");

  it("la rama android ya no devuelve el Err fijo de ANDROID_ID", () => {
    expect(rs).not.toContain("ANDROID_ID aún sin puente nativo");
    // La rama existe y trabaja: lee o genera el id en el directorio de datos.
    expect(rs).toContain('#[cfg(target_os = "android")]');
    expect(rs).toContain('"aparato-id"');
  });

  it("genera 32 bytes con la fuente aleatoria que ya usa el crate y valida 64 hex", () => {
    expect(rs).toMatch(/OsRng\s*\.\s*fill_bytes\(&mut bytes\)/);
    expect(rs).toContain("aparato_huella_logica::id_valido");
    expect(rs).toContain("aparato_huella_logica::nuevo_id");
  });

  it("guarda el id de forma atómica (tmp + rename) y con permisos 0600", () => {
    expect(rs).toContain("aparato-id.tmp");
    expect(rs).toMatch(/fs::rename\(&tmp, &ruta\)/);
    expect(rs).toContain("0o600");
  });

  it("el id nunca sale por println!/eprintln! (solo se usa hasheado)", () => {
    const lineas = rs.split("\n").filter((l) => /\b[ep]?println!\(/.test(l));
    for (const l of lineas) {
      expect(l, `impresión con el id: ${l.trim()}`).not.toMatch(/aparato-id|ARCHIVO_ID|\bid\b/);
    }
  });

  it("huella_de es la función SHA-256 movida a la lógica pura, no duplicada", () => {
    expect(rs).toContain("aparato_huella_logica::huella_de");
    expect(rs).not.toMatch(/fn calcular_huella\b/);
    expect(logica).toMatch(/pub fn huella_de\(\s*id: &str,\s*sal: &str\)/);
    expect(logica).toContain("Sha256::new()");
  });

  it("la lógica pura tiene id_valido, nuevo_id y sus pruebas (≥6)", () => {
    expect(logica).toMatch(/pub fn id_valido\(\s*texto: &str\)/);
    expect(logica).toMatch(/pub fn nuevo_id\(\s*bytes: &\[u8; 32\]\)/);
    const pruebas = [...logica.matchAll(/^\s{4}#\[test\]/gm)].length;
    expect(pruebas).toBeGreaterThanOrEqual(6);
  });

  it("el módulo está declarado en lib.rs junto a aparato_huella con #[allow(dead_code)]", () => {
    expect(lib).toMatch(
      /mod aparato_huella;\n(?:\/\/[^\n]*\n)*#\[allow\(dead_code\)\]\nmod aparato_huella_logica;/,
    );
  });

  it("sin dependencias nuevas en Cargo.toml", () => {
    expect(cargo).toContain('sha2 = "0.10"');
    expect(cargo).not.toMatch(/^\s*getrandom\s*=/m);
  });
});
