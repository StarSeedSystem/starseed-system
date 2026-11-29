import { describe, it, expect } from "vitest";
import {
  VERSION_PORTATIL, rutaSegura, archivosDePartes, exportarCerebroPortatil,
  importarCerebroPortatil, fusionarSinPisar, esDueño, borrarConConfirmacion,
  type ArchivoCerebro,
} from "../cerebro-portatil";
import type { ClaveCifrado } from "../fragmentos";
import { hashRapido } from "../bloques";

const enc = (s: string) => new TextEncoder().encode(s);
const archivo = (ruta: string, texto: string): ArchivoCerebro => {
  const contenido = enc(texto);
  return { ruta, contenido, hash: hashRapido(contenido) };
};
const clave = (): ClaveCifrado => crypto.getRandomValues(new Uint8Array(32));
const base = (texto = "hola") => [archivo("soul.md", texto)];
const opciones = (k: ClaveCifrado, archivos = base()) => ({
  cerebroId: "c1", dueño: "cuenta-1", modalidad: "cerebro-completo" as const, archivos, clave: k,
});

describe("cerebro portátil", () => {
  it("solo acepta rutas relativas y portables", () => {
    expect(rutaSegura("cerebros/soul.md")).toBe(true);
    expect(rutaSegura("/etc/passwd")).toBe(false);
    expect(rutaSegura("C:/Windows")).toBe(false);
    expect(rutaSegura("~/secreto")).toBe(false);
    expect(rutaSegura("../fuera")).toBe(false);
    expect(rutaSegura("")).toBe(false);
  });

  it("una parte solo lleva las carpetas elegidas", () => {
    const archivos = [archivo("privado/a.md", "a"), archivo("publico/b.md", "b")];
    expect(archivosDePartes(archivos, [{ ruta: "privado" }]).map((a) => a.ruta)).toEqual(["privado/a.md"]);
  });

  it("exporta cifrado con manifiesto sin secretos", async () => {
    const bundle = await exportarCerebroPortatil({ ...opciones(clave()), fecha: "2026-11-29T00:00:00Z" });
    expect(bundle.manifiesto.versionFormato).toBe(VERSION_PORTATIL);
    expect(bundle.manifiesto.cifrado).toBe(true);
    expect(bundle.manifiesto.fechaCreacion).toBe("2026-11-29T00:00:00Z");
    expect(bundle.entradas[0].cifrado).not.toEqual(enc("hola"));
    expect(bundle.manifiesto).not.toHaveProperty("clave");
    expect(bundle.manifiesto.archivos[0].ruta).toBe("soul.md");
  });

  it("sin llave se abre en solo lectura y no entrega contenido", async () => {
    const bundle = await exportarCerebroPortatil(opciones(clave()));
    const r = await importarCerebroPortatil({ bundle, cuentaId: "cuenta-1" });
    expect(r.modo).toBe("solo_lectura");
    expect(r.archivos).toEqual([]);
    expect(r.puedeEscribir).toBe(false);
    expect(r.manifiesto.cerebroId).toBe("c1");
  });

  it("el dueño con su llave recupera el contenido y puede escribir", async () => {
    const k = clave();
    const bundle = await exportarCerebroPortatil(opciones(k, base("alma viva")));
    const r = await importarCerebroPortatil({ bundle, cuentaId: "cuenta-1", clave: k });
    expect(r.modo).toBe("desbloqueado");
    expect(r.puedeEscribir).toBe(true);
    expect(new TextDecoder().decode(r.archivos[0].contenido)).toBe("alma viva");
  });

  it("una llave que no abre el cerebro deja solo lectura", async () => {
    const bundle = await exportarCerebroPortatil(opciones(clave()));
    const r = await importarCerebroPortatil({ bundle, cuentaId: "cuenta-1", clave: clave() });
    expect(r.modo).toBe("solo_lectura");
    expect(r.archivos).toEqual([]);
    expect(r.motivo).toContain("solo lectura");
  });

  it("un invitado con llave no puede escribir", async () => {
    const k = clave();
    const bundle = await exportarCerebroPortatil(opciones(k));
    const r = await importarCerebroPortatil({ bundle, cuentaId: "cuenta-2", clave: k });
    expect(r.modo).toBe("desbloqueado");
    expect(r.puedeEscribir).toBe(false);
    expect(esDueño(bundle.manifiesto, "cuenta-2")).toBe(false);
  });

  it("fusiona sin pisar: mismo hash se salta y distinto va a variación", () => {
    const local = archivo("soul.md", "vieja");
    const r1 = fusionarSinPisar([local], [archivo("soul.md", "vieja")], "usb");
    expect(r1.archivos).toHaveLength(1);
    expect(r1.conflictos).toEqual([]);
    const r2 = fusionarSinPisar([local], [archivo("soul.md", "nueva")], "usb");
    expect(r2.archivos).toHaveLength(2);
    expect(r2.archivos[0]).toBe(local);
    expect(r2.conflictos).toHaveLength(1);
    expect(r2.archivos[1].ruta).toBe(r2.conflictos[0].guardadaComo);
    expect(r2.archivos[1].ruta).not.toBe("soul.md");
  });

  it("no borra nada sin la confirmación local exacta", () => {
    expect(() => borrarConConfirmacion(base(), "soul.md", "otra")).toThrow();
    expect(borrarConConfirmacion(base(), "soul.md", "soul.md")).toEqual([]);
  });
});
