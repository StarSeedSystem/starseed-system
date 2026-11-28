import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("aparato-huella-android test", () => {
  it("lee el archivo aparato_huella.rs y verifica que la rama android no devuelva el Err fijo y que no tenga prints", () => {
    const rutaRs = path.resolve(process.cwd(), "native/src-tauri/src/aparato_huella.rs");
    const contenido = fs.readFileSync(rutaRs, "utf-8");

    // Verificar que ya no contiene el error fijo antiguo
    expect(contenido).not.toContain("ANDROID_ID aún sin puente nativo");

    // Verificar que no hay println! o eprintln! con el id o huella en aparato_huella.rs
    expect(contenido).not.toContain("println!");
    expect(contenido).not.toContain("eprintln!");

    // Verificar que usa archivo aparato-id y lógica atómica / validación
    expect(contenido).toContain("ARCHIVO_APARATO_ID");
    expect(contenido).toContain("tmp");
  });

  it("verifica que aparato_huella_logica.rs existe y contiene id_valido", () => {
    const rutaLogica = path.resolve(process.cwd(), "native/src-tauri/src/aparato_huella_logica.rs");
    const contenidoLogica = fs.readFileSync(rutaLogica, "utf-8");

    expect(contenidoLogica).toContain("pub fn id_valido");
    expect(contenidoLogica).toContain("pub fn nuevo_id");
    expect(contenidoLogica).toContain("pub fn huella_de");
  });
});
