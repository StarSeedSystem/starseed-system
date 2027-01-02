// @vitest-environment node
/** CMP1223A · Programas de otros sistemas: qué se ofrece en cada aparato, la terminal y las piezas que viajan. */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MAX_INTEGRADO, clasePrograma, planificarFormas } from "../formas";
import { leerAvisos, nombreInterno } from "../motor-linux";
import { COMANDOS_COMPAT, EVENTO_COMPAT_SALIDA, sistemaDelAparato } from "../nativo";
import { MAX_LINEAS, PANTALLA_VACIA, escribirEnPantalla } from "../pantalla";
import type { SistemaCompat } from "../tipos";

const SISTEMAS: SistemaCompat[] = ["macos", "windows", "linux", "android", "ios", "web"];
const resumen = (nombre: string, sistema: SistemaCompat, instalados: string[] = []) =>
  planificarFormas({ nombre, sistema, capacidades: { instalados } }).map((f) => `${f.motor}:${f.estado}`);

describe("formas de abrir", () => {
  it("un guion se abre en todos los sistemas sin instalar nada", () => {
    for (const s of SISTEMAS) {
      expect(resumen("hola.py", s)).toEqual(["linux-integrado:listo"]);
      expect(resumen("hola.sh", s)).toEqual(["linux-integrado:listo"]);
    }
  });

  it("un programa de Windows: Wine en Mac y Linux, Winlator en Android, y un no claro en iPhone y en la web", () => {
    expect(resumen("a.exe", "macos", ["wine"])).toEqual(["wine:listo"]);
    expect(resumen("a.exe", "linux")).toEqual(["wine:instalable"]);
    expect(resumen("a.exe", "android")).toEqual(["winlator:instalable"]);
    expect(resumen("a.exe", "ios")).toEqual(["ninguno:no-posible"]);
    expect(resumen("a.exe", "web")).toEqual(["ninguno:no-posible"]);
    expect(resumen("a.exe", "windows")).toEqual([]);
  });

  it("BoxCraft: instala desde una .iso y recibe máquinas exportadas; los discos sueltos son de QEMU", () => {
    expect(resumen("alpine.iso", "windows", ["boxcraft"])).toEqual(["boxcraft:listo", "qemu:instalable"]);
    expect(resumen("alpine.iso", "windows", ["boxcraft", "qemu"])).toEqual(["qemu:listo", "boxcraft:listo"]);
    expect(resumen("maquina.OVA", "linux", ["qemu"])).toEqual(["boxcraft:instalable"]);
    expect(resumen("maquina.ovf", "macos", ["boxcraft"])).toEqual(["boxcraft:listo"]);
    expect(resumen("disco.vdi", "macos", ["qemu", "boxcraft"])).toEqual(["qemu:listo"]);
    expect(resumen("maquina.ova", "ios")).toEqual(["ninguno:no-posible"]);
    expect(resumen("maquina.ova", "web")).toEqual(["ninguno:no-posible"]);
  });

  it("un sistema entero: QEMU en ordenadores, UTM en iPhone, y un no claro en Android y en la web", () => {
    expect(resumen("alpine.iso", "linux", ["qemu"])).toEqual(["qemu:listo", "boxcraft:instalable"]);
    expect(resumen("disco.qcow2", "windows")).toEqual(["qemu:instalable"]);
    expect(resumen("alpine.iso", "macos")).toEqual(["qemu:instalable", "utm:instalable", "boxcraft:instalable"]);
    expect(resumen("alpine.iso", "ios")).toEqual(["utm:instalable"]);
    expect(resumen("alpine.iso", "android")).toEqual(["ninguno:no-posible"]);
    expect(resumen("alpine.iso", "web")).toEqual(["ninguno:no-posible"]);
  });

  it("recomienda la app aparte que sirve en cada sistema, después de lo integrado", () => {
    expect(resumen("a.elf", "android")).toEqual(["linux-integrado:listo", "termux:instalable"]);
    expect(resumen("a.elf", "ios")).toEqual(["linux-integrado:listo", "ish:instalable"]);
    expect(resumen("a.pkg", "linux")).toEqual(["darling:instalable"]);
    expect(resumen("a.pkg", "windows")).toEqual(["ninguno:no-posible"]);
  });

  it("lo que ya funciona va antes que lo que hay que instalar", () => {
    expect(resumen("a.elf", "macos")).toEqual(["linux-integrado:listo", "contenedor-apple:instalable"]);
    expect(resumen("a.elf", "macos", ["contenedor-apple"])).toEqual(["contenedor-apple:listo", "linux-integrado:listo"]);
    expect(resumen("a.apk", "linux", ["waydroid"])).toEqual(["waydroid:listo"]);
  });

  it("ofrece otra neurona encendida con el sistema del programa", () => {
    const capacidades = { neuronas: [{ nombre: "Portátil", sistema: "windows" as const }, { nombre: "Teléfono", sistema: "ios" as const }] };
    expect(planificarFormas({ nombre: "a.exe", sistema: "ios", capacidades })[0]).toMatchObject({ motor: "otra-neurona", titulo: "En Portátil" });
    expect(planificarFormas({ nombre: "a.ipa", sistema: "macos", capacidades }).map((f) => f.motor)).toEqual(["xtool"]);
  });

  it("una app de iPhone (.ipa): xtool en un ordenador; en lo demás, el ordenador propio encendido o una explicación", () => {
    for (const s of ["macos", "windows", "linux"] as const) {
      expect(resumen("a.ipa", s)).toEqual(["xtool:instalable"]);
      // La app aún no sabe lanzarlo: aunque lo encontrara, no se promete «listo».
      expect(resumen("a.ipa", s, ["xtool"])).toEqual(["xtool:instalable"]);
      expect(planificarFormas({ nombre: "a.ipa", sistema: s })[0].orden).toBeTruthy();
    }
    const neuronas = [{ nombre: "Tableta", sistema: "android" as const }, { nombre: "Taller", sistema: "linux" as const }];
    for (const s of ["android", "ios", "web"] as const) {
      expect(resumen("a.ipa", s)).toEqual(["ninguno:no-posible"]);
      const conOrdenador = planificarFormas({ nombre: "a.ipa", sistema: s, capacidades: { neuronas } });
      expect(conOrdenador).toHaveLength(1);
      expect(conOrdenador[0]).toMatchObject({ motor: "otra-neurona", titulo: "En Taller", estado: "en-otra-neurona" });
      expect(planificarFormas({ nombre: "a.ipa", sistema: s, capacidades: { neuronas: neuronas.slice(0, 1) } })[0].motor).toBe("ninguno");
    }
  });

  it("un proyecto de iPhone (xtool.yml) se crea en un ordenador; su ficha suelta nunca se envía a otro aparato", () => {
    expect(clasePrograma("Hola/XTOOL.yml")).toBe("proyecto-ios");
    expect(clasePrograma("otro.yml")).toBeNull();
    const [enLinux] = planificarFormas({ nombre: "xtool.yml", sistema: "linux" });
    expect(enLinux).toMatchObject({ motor: "xtool", estado: "instalable" });
    expect(enLinux.motivo).toContain("xtool dev build --ipa");
    const [enIphone] = planificarFormas({ nombre: "xtool.yml", sistema: "ios", capacidades: { neuronas: [{ nombre: "Taller", sistema: "linux" }] } });
    expect(enIphone).toMatchObject({ motor: "ninguno", estado: "no-posible" });
    expect(enIphone.motivo).toContain("Taller");
  });

  it("toda forma explica su motivo, y toda instalable enlaza a su página oficial", () => {
    for (const s of SISTEMAS) for (const e of ["py", "elf", "appimage", "deb", "exe", "msi", "apk", "dmg", "ipa", "iso", "qcow2"]) {
      for (const f of planificarFormas({ nombre: `x.${e}`, sistema: s })) {
        expect(f.motivo.length).toBeGreaterThan(10);
        if (f.estado === "instalable") expect(f.enlace).toMatch(/^https:\/\//);
      }
    }
  });

  it("no promete el Linux integrado sin WebAssembly ni con archivos enormes", () => {
    expect(planificarFormas({ nombre: "a.py", sistema: "web", capacidades: { wasm: false } })[0].estado).toBe("no-posible");
    expect(planificarFormas({ nombre: "a.py", sistema: "web", tamano: MAX_INTEGRADO + 1 })[0].estado).toBe("no-posible");
  });

  it("reconoce la clase por extensión y por tipo, y calla con lo demás", () => {
    expect(clasePrograma("C:\\cosas\\Juego.EXE")).toBe("programa-windows");
    expect(clasePrograma("sin-extension", "text/x-python; charset=utf-8")).toBe("guion-python");
    expect(clasePrograma("foto.png")).toBeNull();
    expect(clasePrograma(".py")).toBeNull();
  });
});

describe("Linux integrado", () => {
  it("el nombre que entra en la terminal no puede colar órdenes", () => {
    expect(nombreInterno("mi guión.py")).toBe("mi_guion.py");
    expect(nombreInterno("$(rm -rf x); a\n.sh")).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(nombreInterno("--help")).toBe("help");
    expect(nombreInterno("../../etc/passwd")).toBe("passwd");
    expect(nombreInterno("日本")).not.toBe("");
    expect(nombreInterno(`${"a".repeat(200)}.py`)).toMatch(/^a+\.py$/);
  });

  it("lee los avisos y guarda lo que llega a medias", () => {
    const visto: string[] = [];
    const cb = { listo: () => visto.push("listo"), archivo: (n: string) => visto.push(n), fin: (c: number) => visto.push(`fin ${c}`) };
    const resto = leerAvisos("@listo\r\n@archivo a b.txt\n@fin 3\n@arch", cb);
    expect(visto).toEqual(["listo", "a b.txt", "fin 3"]);
    expect(resto).toBe("@arch");
  });

  it("las piezas publicadas son las del manifiesto, y van con sus licencias", () => {
    const m = JSON.parse(readFileSync("public/otros-sistemas/manifiesto.json", "utf8")) as { archivos: Record<string, { bytes: number; sha256: string }> };
    const licencias = readFileSync("public/otros-sistemas/LICENCIAS.txt", "utf8");
    expect(Object.keys(m.archivos)).toHaveLength(7);
    for (const [n, a] of Object.entries(m.archivos)) {
      const ruta = `public/otros-sistemas/${n}`;
      expect(statSync(ruta).size).toBe(a.bytes);
      expect(createHash("sha256").update(readFileSync(ruta)).digest("hex")).toBe(a.sha256);
      expect(licencias).toContain(n);
    }
  });
});

describe("pantalla", () => {
  const escribe = (...t: string[]) => t.reduce(escribirEnPantalla, PANTALLA_VACIA);

  it("retroceso, retorno de carro, borrar y colores", () => {
    expect(escribe("hola\b\b\x1b[J").lineas).toEqual(["ho"]);
    expect(escribe("50 %\r100 %").lineas).toEqual(["100 %"]);
    expect(escribe("\x1b[1;31mrojo\x1b[0m\r\nfin").lineas).toEqual(["rojo", "fin"]);
    expect(escribe("viejo\n\x1b[2Jnuevo").lineas).toEqual(["nuevo"]);
  });

  it("una orden partida en dos trozos no se cuela como texto, y la memoria tiene tope", () => {
    expect(escribe("a\x1b[3", "1mb").lineas).toEqual(["ab"]);
    expect(escribe("x\n".repeat(MAX_LINEAS + 50)).lineas).toHaveLength(MAX_LINEAS);
  });
});

describe("app nativa", () => {
  it("TypeScript y Rust hablan los mismos comandos, permisos y evento", () => {
    const lib = readFileSync("native/src-tauri/src/lib.rs", "utf8");
    const build = readFileSync("native/src-tauri/build.rs", "utf8");
    const permisos = readFileSync("native/src-tauri/capabilities/acceso-equipo.json", "utf8");
    for (const c of Object.values(COMANDOS_COMPAT)) {
      expect(lib).toContain(`compat::${c}`);
      expect(build).toContain(`"${c}"`);
      expect(permisos).toContain(`allow-${c.replace(/_/g, "-")}`);
    }
    expect(readFileSync("native/src-tauri/src/compat.rs", "utf8")).toContain(EVENTO_COMPAT_SALIDA);
  });

  it("los motores de las formas nativas existen en Rust", () => {
    const rust = readFileSync("native/src-tauri/src/compat_logica.rs", "utf8");
    for (const id of ["contenedor-apple", "contenedor-windows", "podman", "docker", "wine", "waydroid", "qemu", "boxcraft"]) expect(rust).toContain(`"${id}"`);
  });

  it("distingue los sistemas, también un iPad que se presenta como Mac", () => {
    const s = (userAgent: string, maxTouchPoints = 0) => sistemaDelAparato({ userAgent, maxTouchPoints });
    expect(s("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macos");
    expect(s("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(s("Mozilla/5.0 (Linux; Android 15)")).toBe("android");
    expect(s("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(s("Mozilla/5.0 (Windows NT 10.0)")).toBe("windows");
  });
});
