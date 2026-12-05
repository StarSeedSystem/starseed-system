import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// CI1128A · la CI debe compilar native/ también en macOS y Windows (lo que antes solo fallaba en native-build.yml).
const ci = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");

/** Texto del job `nombre` hasta el siguiente job de primer nivel; "" si no existe. */
function bloqueDelJob(nombre: string): string {
  const inicio = ci.indexOf(`\n  ${nombre}:\n`);
  if (inicio < 0) return "";
  const resto = ci.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n  [a-z][\w-]*:\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
}

describe("CI · cargo check por sistema", () => {
  const job = bloqueDelJob("cargo-check-sistemas");

  it("existe el job cargo-check-sistemas", () => {
    expect(job).not.toBe("");
  });

  // (2026-12-05) CI1201R fijó el runner a `macos-14`: vale `macos-latest` o una versión fijada (`macos-NN`).
  it("su matriz incluye macOS (latest o versión fijada) y windows-latest", () => {
    expect(job).toMatch(/matrix:[\s\S]*macos-(latest|\d+)/);
    expect(job).toMatch(/matrix:[\s\S]*windows-latest/);
  });

  it("ejecuta cargo check con el manifest de native/src-tauri", () => {
    expect(job).toMatch(/cargo check --manifest-path native\/src-tauri\/Cargo\.toml/);
  });

  it("solo compila si cambia native/ y tiene tope de tiempo", () => {
    expect(job).toContain("native/**");
    expect(job).toMatch(/timeout-minutes:\s*\d+/);
  });
});
