import { describe, expect, it } from "vitest";
import {
  argumentosDeRearranque,
  construirEntradaDesktop,
  decidirVentanaTrasReinicio,
  rutaDesktop,
  rutasDeIcono,
} from "../escritorio-linux";

const EJECUTABLE = "/home/maggasukha/StarSeed/StarSeed-OS.AppImage";

describe("construirEntradaDesktop · sin .desktop previo", () => {
  it("escribe nombre, icono, clase WM, Exec real y categorías", () => {
    const texto = construirEntradaDesktop({ exec: EJECUTABLE, execVigente: true, iconoInstalado: true });
    expect(texto).toContain("[Desktop Entry]");
    expect(texto).toContain("Type=Application");
    expect(texto).toContain("Name=StarSeed OS");
    expect(texto).toContain("Icon=starseed-os");
    expect(texto).toContain("StartupWMClass=starseed-os");
    expect(texto).toContain(`Exec=${EJECUTABLE} %U`);
    expect(texto).toContain("Categories=Network;Utility;");
    expect(texto).toContain("StartupNotify=true");
  });
});

describe("construirEntradaDesktop · respeta lo editado por la persona", () => {
  const editado = [
    "[Desktop Entry]",
    "Type=Application",
    "Name=Mi StarSeed",
    "Icon=/home/maggasukha/iconos/mio.png",
    "Exec=/home/maggasukha/StarSeed/StarSeed-OS.AppImage --segundo-plano %U",
    "Categories=Utility;",
    "X-Mis-Cosas=no tocar",
    "",
  ].join("\n");

  it("conserva Name, Icon, Exec vigente, Categories y claves ajenas", () => {
    const texto = construirEntradaDesktop({ existente: editado, exec: EJECUTABLE, execVigente: true, iconoInstalado: true });
    expect(texto).toContain("Name=Mi StarSeed");
    expect(texto).toContain("Icon=/home/maggasukha/iconos/mio.png");
    expect(texto).toContain("Exec=/home/maggasukha/StarSeed/StarSeed-OS.AppImage --segundo-plano %U");
    expect(texto).toContain("Categories=Utility;");
    expect(texto).toContain("X-Mis-Cosas=no tocar");
  });

  it("solo añade lo que falta (StartupWMClass y StartupNotify)", () => {
    const texto = construirEntradaDesktop({ existente: editado, exec: EJECUTABLE, execVigente: true, iconoInstalado: true });
    expect(texto).toContain("StartupWMClass=starseed-os");
    expect(texto).toContain("StartupNotify=true");
    expect(texto.match(/^StartupWMClass=/gm)).toHaveLength(1);
  });

  it("corrige el Exec solo cuando su ruta ya no existe", () => {
    const texto = construirEntradaDesktop({ existente: editado, exec: EJECUTABLE, execVigente: false, iconoInstalado: true });
    expect(texto).toContain(`Exec=${EJECUTABLE} %U`);
    expect(texto).not.toContain("--segundo-plano %U");
  });

  it("es idempotente: lo que ya escribió la app no cambia al repetir", () => {
    const primera = construirEntradaDesktop({ exec: EJECUTABLE, execVigente: true, iconoInstalado: true });
    const segunda = construirEntradaDesktop({ existente: primera, exec: EJECUTABLE, execVigente: true, iconoInstalado: true });
    expect(segunda).toBe(primera);
  });
});

describe("decidirVentanaTrasReinicio", () => {
  const base = { ventanaVisible: false, pidioLaPersona: false, arranqueAutomatico: true, segundoPlanoActivo: true };

  it("si la persona lo pidió, abre la ventana", () => {
    expect(decidirVentanaTrasReinicio({ ...base, pidioLaPersona: true }, "0.5.70")).toMatchObject({ mostrarVentana: true });
  });

  it("si había ventana visible, vuelve con ventana", () => {
    expect(decidirVentanaTrasReinicio({ ...base, ventanaVisible: true }, "0.5.70")).toMatchObject({ mostrarVentana: true });
  });

  it("en segundo plano por el arranque automático sigue oculta, con aviso que dice la versión", () => {
    const d = decidirVentanaTrasReinicio(base, "0.5.70");
    expect(d.mostrarVentana).toBe(false);
    expect(d.dejarBandeja).toBe(true);
    expect(d.aviso).toContain("0.5.70");
  });

  it("lanzada a mano (sin arranque automático) abre la ventana aunque no estuviera visible", () => {
    expect(decidirVentanaTrasReinicio({ ...base, arranqueAutomatico: false }, "0.5.70").mostrarVentana).toBe(true);
  });
});

describe("argumentosDeRearranque · no hereda --segundo-plano a ciegas", () => {
  it("quita --segundo-plano cuando toca abrir ventana", () => {
    expect(argumentosDeRearranque(["/app", "--segundo-plano"], { mostrarVentana: true, dejarBandeja: true })).toEqual(["/app"]);
  });

  it("lo conserva cuando debe seguir en segundo plano", () => {
    expect(argumentosDeRearranque(["/app", "--segundo-plano"], { mostrarVentana: false, dejarBandeja: true })).toEqual(["/app", "--segundo-plano"]);
  });
});

describe("rutas", () => {
  it("instala los iconos en hicolor por tamaño y el .desktop en applications", () => {
    const rutas = rutasDeIcono("/home/maggasukha");
    expect(rutas).toContainEqual({ tamano: 128, ruta: "/home/maggasukha/.local/share/icons/hicolor/128x128/apps/starseed-os.png" });
    expect(rutaDesktop("/home/maggasukha")).toBe("/home/maggasukha/.local/share/applications/starseed-os.desktop");
  });
});
