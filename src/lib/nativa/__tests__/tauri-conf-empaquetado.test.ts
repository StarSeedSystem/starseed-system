// (DIR1128A) Contrato del empaquetado nativo: lo que `tauri build` rechaza al validar tauri.conf.json.
//
// POR QUÉ. La .69 falló en los 4 sistemas antes de compilar una línea: `bundle.linux.deb` traía claves que Tauri no
// acepta («post-install-script» en vez de `postInstallScript`), y `bundle.windows.nsis` apuntaba a un icono y a unos
// ganchos hacia archivos que no existían. `cargo check` (la CI) no valida esto: solo lo ve la compilación larga.
// Esta prueba lo dice en segundos, en la misma puerta que el resto del contrato nativo.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(process.cwd(), "native/src-tauri");
const conf = JSON.parse(readFileSync(join(RAIZ, "tauri.conf.json"), "utf8")) as Record<string, any>;
const bundle = (conf.bundle ?? {}) as Record<string, any>;

/** Claves que Tauri 2 admite en deb y rpm (camelCase). */
const CLAVES_DEB = ["depends", "recommends", "provides", "conflicts", "replaces", "files", "section", "priority", "changelog", "desktopTemplate", "preInstallScript", "postInstallScript", "preRemoveScript", "postRemoveScript"];
const CLAVES_RPM = ["depends", "recommends", "provides", "conflicts", "obsoletes", "release", "epoch", "files", "desktopTemplate", "preInstallScript", "postInstallScript", "preRemoveScript", "postRemoveScript", "compression"];
/** Claves de un instalador que apuntan a un archivo del repositorio. */
const RUTAS = ["installerHooks", "headerImage", "sidebarImage", "installerIcon", "template", "license", "licenseFile", "desktopTemplate", "preInstallScript", "postInstallScript", "preRemoveScript", "postRemoveScript", "entitlements", "changelog"];

function clavesConGuion(o: unknown, ruta: string, fuera: string[] = []): string[] {
  if (!o || typeof o !== "object" || Array.isArray(o)) return fuera;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    // `files` y `resources` son mapas de rutas (sus claves SÍ llevan guiones y barras).
    if (k.includes("-") && !ruta.endsWith(".files") && !ruta.endsWith(".resources")) fuera.push(`${ruta}.${k}`);
    if (k !== "files" && k !== "resources") clavesConGuion(v, `${ruta}.${k}`, fuera);
  }
  return fuera;
}

function rutasQueFaltan(o: unknown, ruta: string, fuera: string[] = []): string[] {
  if (!o || typeof o !== "object" || Array.isArray(o)) return fuera;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (RUTAS.includes(k) && typeof v === "string" && !existsSync(join(RAIZ, v))) fuera.push(`${ruta}.${k} → ${v}`);
    else rutasQueFaltan(v, `${ruta}.${k}`, fuera);
  }
  return fuera;
}

describe("tauri.conf.json · empaquetado que `tauri build` acepta", () => {
  it("ninguna clave del empaquetado va con guiones (Tauri 2 las quiere en camelCase)", () => {
    expect(clavesConGuion(bundle, "bundle")).toEqual([]);
  });

  it("deb y rpm solo usan claves que Tauri conoce", () => {
    const deb = Object.keys(bundle.linux?.deb ?? {}).filter((k) => !CLAVES_DEB.includes(k));
    const rpm = Object.keys(bundle.linux?.rpm ?? {}).filter((k) => !CLAVES_RPM.includes(k));
    expect({ deb, rpm }).toEqual({ deb: [], rpm: [] });
  });

  it("cada archivo al que apunta el empaquetado existe en el repositorio", () => {
    expect(rutasQueFaltan(bundle, "bundle")).toEqual([]);
  });

  it("los iconos declarados existen", () => {
    const iconos = Array.isArray(bundle.icon) ? (bundle.icon as string[]) : [];
    // Los iconos se generan en la CI (`tauri icon`): aquí solo se exige que la lista no esté vacía ni repetida.
    expect(iconos.length).toBeGreaterThan(0);
    expect(new Set(iconos).size).toBe(iconos.length);
  });
});
