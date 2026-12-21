// DCK1220A · Las funciones rápidas del dock: iconos correctos (antes Atrás, Deshacer y
// Portapapeles caían al icono genérico de rejilla) y ninguna acción que no haga nada.
import { describe, it, expect } from "vitest";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  FUNCIONES_DEFAULTS_VERSION,
  normalizarConfigFunciones,
  estadoFuncionBasica,
  iconoParaDock,
  type AccionBasica,
} from "../funciones-basicas";
import { DOCK_ICON_MAP, DOCK_FALLBACK_ICON } from "@/components/layout/dock-config";

const CTX_TODO = {
  puedeAtras: true,
  puedeAdelante: true,
  deshacer: { posible: true, donde: "Documento" },
  rehacer: { posible: true, donde: "Documento" },
  portapapeles: true,
};

describe("funciones rápidas del dock · iconos (DCK1220A)", () => {
  it("cada icono del catálogo existe en DOCK_ICON_MAP (nada cae al genérico)", () => {
    for (const f of CATALOGO_FUNCIONES_BASICAS) {
      const Icono = DOCK_ICON_MAP[f.icono as keyof typeof DOCK_ICON_MAP];
      expect(Icono, f.id).toBeDefined();
      expect(Icono, f.id).not.toBe(DOCK_FALLBACK_ICON);
    }
  });

  it("los iconos son los propios de cada función", () => {
    const icono = (id: AccionBasica) => CATALOGO_FUNCIONES_BASICAS.find((f) => f.id === id)!.icono;
    expect(icono("atras")).toBe("ArrowLeft");
    expect(icono("adelante")).toBe("ArrowRight");
    expect(icono("deshacer")).toBe("Undo2");
    expect(icono("rehacer")).toBe("Redo2");
    expect(icono("portapapeles")).toBe("ClipboardList");
    expect(icono("editor")).toBe("SlidersHorizontal");
  });

  it("un icono personalizado que no existe vuelve al del catálogo", () => {
    expect(iconoParaDock({ id: "atras", visible: true, zona: "izquierda", orden: 0, iconoPersonalizado: "NoExiste" }, Object.keys(DOCK_ICON_MAP))).toBe("ArrowLeft");
  });
});

describe("funciones rápidas del dock · estado honesto (DCK1220A)", () => {
  it("todas las acciones del catálogo tienen estado (ninguna queda sin resolver)", () => {
    for (const f of CATALOGO_FUNCIONES_BASICAS) {
      const e = estadoFuncionBasica(f.id, CTX_TODO);
      expect(e.titulo.length, f.id).toBeGreaterThan(2);
    }
  });

  it("sin página anterior, Atrás se desactiva diciendo por qué", () => {
    const e = estadoFuncionBasica("atras", { ...CTX_TODO, puedeAtras: false });
    expect(e.habilitada).toBe(false);
    expect(e.titulo).toMatch(/no hay página anterior/i);
  });

  it("Deshacer dice qué va a deshacer, y si no hay nada se desactiva", () => {
    expect(estadoFuncionBasica("deshacer", CTX_TODO).titulo).toMatch(/Documento/);
    const no = estadoFuncionBasica("deshacer", { ...CTX_TODO, deshacer: { posible: false, motivo: "No hay nada que deshacer" } });
    expect(no.habilitada).toBe(false);
    expect(no.titulo).toMatch(/nada que deshacer/i);
  });

  it("Portapapeles abre siempre su historial y avisa si el medio no deja volver a copiar", () => {
    const e = estadoFuncionBasica("portapapeles", { ...CTX_TODO, portapapeles: false });
    expect(e.habilitada).toBe(true);
    expect(e.titulo).toMatch(/no deja volver a copiar/i);
  });

  it("Control directo ya existe (FOR1221A): está habilitado y dice qué hace", () => {
    const e = estadoFuncionBasica("control-directo", CTX_TODO);
    expect(e.habilitada).toBe(true);
    expect(e.titulo).toMatch(/Control directo de Astraura/);
    expect(e.titulo).toMatch(/ensayo/);
  });
});

describe("funciones rápidas del dock · migración (DCK1220A)", () => {
  it("sube la versión para las cuentas existentes y conserva lo que el usuario eligió", () => {
    expect(FUNCIONES_DEFAULTS_VERSION).toBeGreaterThanOrEqual(2);
    const viejo = {
      version: 1,
      funciones: CONFIG_DEFAULTS.map((c) =>
        c.id === "rehacer" ? { ...c, visible: false } : c.id === "deshacer" ? { ...c, iconoPersonalizado: "RotateCcw" } : c,
      ),
    };
    const r = normalizarConfigFunciones(viejo);
    expect(r.changed).toBe(true);
    expect(r.config.find((c) => c.id === "rehacer")!.visible).toBe(false);
    // El icono viejo que fijó la primera versión (y que caía a la rejilla) se suelta.
    expect(r.config.find((c) => c.id === "deshacer")!.iconoPersonalizado).toBeUndefined();
    expect(r.config).toHaveLength(CATALOGO_FUNCIONES_BASICAS.length);
  });
});

describe("funciones rápidas del dock · destinos reales (DCK1220A)", () => {
  it("las que abren una página van a una página que existe", async () => {
    const { existsSync } = await import("node:fs");
    const { RUTAS_FUNCIONES } = await import("../funciones-basicas");
    for (const [id, ruta] of Object.entries(RUTAS_FUNCIONES)) {
      // (CUR1221B) también con ancla: «/cuenta#cursor» es la página /cuenta.
      const base = ruta!.split(/[?#]/)[0];
      const ok = ["(app)", "(main)"].some((g) => existsSync(`src/app/${g}${base}/page.tsx`));
      expect(ok, `${id} → ${ruta}`).toBe(true);
    }
  });
});
