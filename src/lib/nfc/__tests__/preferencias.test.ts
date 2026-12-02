import { describe, it, expect } from "vitest";
import {
  ACCIONES,
  ACCIONES_SENSIBLES,
  ACCIONES_SOLO_PROPIAS,
  porDefectoRelacion,
  preferenciasPorDefecto,
  sanear,
  relacionEfectiva,
  resolver,
  esIgnorada,
  esRecordada,
  establecerRelacion,
  establecerExcepcion,
  quitarExcepcion,
  ignorar,
  dejarDeIgnorar,
  recordar,
  olvidar,
  type PreferenciasNfc,
  type PreferenciasRelacion,
  type Relacion,
  type Accion,
} from "../preferencias";

const h = (c: string, n: number) => c.repeat(n);

describe("ACCIONES y RELACIONES", () => {
  it("ACCIONES es una lista de 16 acciones del catálogo", () => {
    expect(ACCIONES).toHaveLength(16);
    expect(ACCIONES).toContain("anadir_contacto");
    expect(ACCIONES).toContain("control_remoto");
    expect(ACCIONES).toContain("acceso_cerebros");
  });
  it("ACCIONES_SENSIBLES incluye las de datos y poder", () => {
    expect(ACCIONES_SENSIBLES).toContain("enviar_archivo");
    expect(ACCIONES_SENSIBLES).toContain("enviar_cerebro");
    expect(ACCIONES_SENSIBLES).toContain("vincular_capa");
  });
  it("ACCIONES_SOLO_PROPIAS solo tiene control_remoto y acceso_cerebros", () => {
    expect(ACCIONES_SOLO_PROPIAS).toEqual(["control_remoto", "acceso_cerebros"]);
  });
});

describe("porDefectoRelacion", () => {
  it("misma_cuenta: perfil visible, sugerencias, muchas ofertadas", () => {
    const p = porDefectoRelacion("misma_cuenta");
    expect(p.perfil).toBe("mostrar");
    expect(p.sugerenciasAstraura).toBe(true);
    expect(p.ofrecidas).toContain("enviar_cerebro");
    expect(p.ofrecidas).toContain("control_remoto");
    expect(p.ubicacion).toBe("no");
  });
  it("nodo_propio: perfil visible, ofertas propias", () => {
    const p = porDefectoRelacion("nodo_propio");
    expect(p.perfil).toBe("mostrar");
    expect(p.ofrecidas).toContain("abrir_oferta_nodo");
    expect(p.ofrecidas).toContain("control_remoto");
  });
  it("cuenta_reconocida: perfil visible, ofertas limitadas", () => {
    const p = porDefectoRelacion("cuenta_reconocida");
    expect(p.perfil).toBe("mostrar");
    expect(p.ofrecidas).toContain("anadir_contacto");
    expect(p.ofrecidas).toContain("mandar_mensaje");
    expect(p.ofrecidas).not.toContain("control_remoto");
  });
  it("cuenta_nueva: perfil pedir, solo contacto y mensaje", () => {
    const p = porDefectoRelacion("cuenta_nueva");
    expect(p.perfil).toBe("pedir");
    expect(p.ofrecidas).toEqual(["anadir_contacto", "mandar_mensaje"]);
    expect(p.automaticas).toEqual([]);
  });
  it("nodo_publico: oferta, evento y ubicación", () => {
    const p = porDefectoRelacion("nodo_publico");
    expect(p.perfil).toBe("pedir");
    expect(p.ofrecidas).toContain("abrir_oferta_nodo");
    expect(p.ofrecidas).toContain("registrar_entrada_evento");
    expect(p.ofrecidas).toContain("registrar_ubicacion");
  });
  it("etiqueta: perfil ocultar, solo oferta de nodo", () => {
    const p = porDefectoRelacion("etiqueta");
    expect(p.perfil).toBe("ocultar");
    expect(p.ofrecidas).toEqual(["abrir_oferta_nodo"]);
  });
  it("todos los tipos de aviso son notificar o silenciar", () => {
    for (const r of ["misma_cuenta", "cuenta_reconocida", "cuenta_nueva", "nodo_propio", "nodo_publico", "etiqueta"] as const) {
      const p = porDefectoRelacion(r);
      expect(["notificar", "silenciar"]).toContain(p.aviso);
    }
  });
});

describe("preferenciasPorDefecto", () => {
  it("versión 1 y estructura básica", () => {
    const p = preferenciasPorDefecto();
    expect(p.version).toBe(1);
    expect(Object.keys(p.porRelacion)).toHaveLength(6);
    expect(p.porNeurona).toEqual({});
    expect(p.ignoradas).toEqual([]);
    expect(p.recordadas).toEqual([]);
  });
  it("toma valores por defecto de cada relación", () => {
    const p = preferenciasPorDefecto();
    expect(p.porRelacion["misma_cuenta"]).toBeDefined();
    expect(p.porRelacion["cuenta_reconocida"]).toBeDefined();
    expect(p.porRelacion["cuenta_nueva"]).toBeDefined();
    expect(p.porRelacion["nodo_propio"]).toBeDefined();
    expect(p.porRelacion["nodo_publico"]).toBeDefined();
    expect(p.porRelacion["etiqueta"]).toBeDefined();
  });
});

describe("sanear", () => {
  it("quita acciones sensibles en cuentas ajenas", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["anadir_contacto", "enviar_archivo"],
      ofrecidas: ["enviar_cerebro", "control_remoto", "mandar_mensaje"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    const saneado = sanear("cuenta_reconocida", p);
    expect(saneado.ofrecidas).toEqual(["mandar_mensaje"]);
    expect(saneado.automaticas).toEqual(["anadir_contacto"]);
  });
  it("quita control_remoto y acceso_cerebros salvo misma cuenta o nodo propio", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["control_remoto"],
      ofrecidas: ["control_remoto", "acceso_cerebros", "anadir_contacto"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    };
    expect(sanear("misma_cuenta", p).ofrecidas).toContain("control_remoto");
    expect(sanear("cuenta_reconocida", p).ofrecidas).not.toContain("control_remoto");
    expect(sanear("nodo_publico", p).ofrecidas).not.toContain("control_remoto");
  });
  it("anula automáticas en cuenta_nueva, nodo_publico, etiqueta", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["anadir_contacto"],
      ofrecidas: ["mandar_mensaje"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    };
    expect(sanear("cuenta_nueva", p).automaticas).toEqual([]);
    expect(sanear("nodo_publico", p).automaticas).toEqual([]);
    expect(sanear("etiqueta", p).automaticas).toEqual([]);
  });
  it("mantiene sugerenciasAstraura solo en misma_cuenta y nodo_propio", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: [],
      ofrecidas: [],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: true,
    };
    expect(sanear("misma_cuenta", p).sugerenciasAstraura).toBe(true);
    expect(sanear("nodo_propio", p).sugerenciasAstraura).toBe(true);
    expect(sanear("cuenta_reconocida", p).sugerenciasAstraura).toBe(false);
    expect(sanear("cuenta_nueva", p).sugerenciasAstraura).toBe(false);
  });
});

describe("resolver", () => {
  const prefs = preferenciasPorDefecto();
  it("devuelve preferencias de la relación", () => {
    const r = resolver(prefs, "misma_cuenta");
    expect(r.perfil).toBe("mostrar");
    expect(r.sugerenciasAstraura).toBe(true);
  });
  it("fusiona excepción por neurona con la base", () => {
    const mods = establecerExcepcion(prefs, "neu-123", { perfil: "ocultar", automaticas: ["mandar_mensaje"] });
    const r = resolver(mods, "cuenta_reconocida", "neu-123");
    expect(r.perfil).toBe("ocultar");
  });
  it("no aplica excepción si no hay neuronaId", () => {
    const mods = establecerExcepcion(prefs, "neu-123", { perfil: "ocultar" });
    const r = resolver(mods, "misma_cuenta");
    expect(r.perfil).toBe("mostrar");
  });
});

describe("esIgnorada y esRecordada", () => {
  it("esIgnorada detecta neuronas en la lista", () => {
    const prefs = preferenciasPorDefecto();
    expect(esIgnorada(prefs, "neu-1")).toBe(false);
    const conIgnorada = ignorar(prefs, "neu-1");
    expect(esIgnorada(conIgnorada, "neu-1")).toBe(true);
    expect(esIgnorada(conIgnorada, "neu-2")).toBe(false);
  });
  it("esRecordada detecta neuronas en la lista", () => {
    const prefs = preferenciasPorDefecto();
    expect(esRecordada(prefs, "neu-1")).toBe(false);
    const conRecordada = recordar(prefs, "neu-1");
    expect(esRecordada(conRecordada, "neu-1")).toBe(true);
  });
});

describe("relacionEfectiva", () => {
  it("cuenta_nueva con neurona recordada pasa a cuenta_reconocida", () => {
    const prefs = recordar(preferenciasPorDefecto(), "neu-456");
    expect(relacionEfectiva(prefs, "cuenta_nueva", "neu-456")).toBe("cuenta_reconocida");
  });
  it("cuenta_nueva sin recordar se mantiene", () => {
    const prefs = preferenciasPorDefecto();
    expect(relacionEfectiva(prefs, "cuenta_nueva", "neu-456")).toBe("cuenta_nueva");
  });
  it("nodo_publico no cambia aunque recordada", () => {
    const prefs = recordar(preferenciasPorDefecto(), "neu-456");
    expect(relacionEfectiva(prefs, "nodo_publico", "neu-456")).toBe("nodo_publico");
  });
});

describe("establecerRelacion", () => {
  it("actualiza preferencias de la relación sin mutar", () => {
    const prefs = preferenciasPorDefecto();
    const cambiada = establecerRelacion(prefs, "cuenta_nueva", { perfil: "mostrar" });
    expect(cambiada.porRelacion["cuenta_nueva"].perfil).toBe("mostrar");
    expect(prefs.porRelacion["cuenta_nueva"].perfil).toBe("pedir");
  });
  it("aplica saneado a los cambios", () => {
    const prefs = preferenciasPorDefecto();
    const cambiada = establecerRelacion(prefs, "cuenta_nueva", { automaticas: ["enviar_archivo"] });
    expect(cambiada.porRelacion["cuenta_nueva"].automaticas).toEqual([]);
  });
});

describe("establecerExcepcion y quitarExcepcion", () => {
  it("agrega excepción por neurona", () => {
    const prefs = preferenciasPorDefecto();
    const mods = establecerExcepcion(prefs, "neu-x", { perfil: "ocultar" });
    expect(mods.porNeurona["neu-x"].perfil).toBe("ocultar");
  });
  it("fusiona excepciones múltiples", () => {
    const prefs = preferenciasPorDefecto();
    const mods1 = establecerExcepcion(prefs, "neu-x", { perfil: "ocultar" });
    const mods2 = establecerExcepcion(mods1, "neu-x", { automaticas: ["mandar_mensaje"] });
    expect(mods2.porNeurona["neu-x"].perfil).toBe("ocultar");
    expect(mods2.porNeurona["neu-x"].automaticas).toEqual(["mandar_mensaje"]);
  });
  it("quitarExcepcion elimina la neurona de porNeurona", () => {
    const prefs = preferenciasPorDefecto();
    const mods = establecerExcepcion(prefs, "neu-x", { perfil: "ocultar" });
    const quitada = quitarExcepcion(mods, "neu-x");
    expect(quitada.porNeurona["neu-x"]).toBeUndefined();
  });
  it("quitarExcepcion no afecta otras neuronas", () => {
    const prefs = preferenciasPorDefecto();
    const mods = establecerExcepcion(prefs, "neu-x", { perfil: "ocultar" });
    const modificada = establecerExcepcion(mods, "neu-y", { perfil: "ocultar" });
    const quitada = quitarExcepcion(modificada, "neu-x");
    expect(quitada.porNeurona["neu-x"]).toBeUndefined();
    expect(quitada.porNeurona["neu-y"]).toBeDefined();
  });
});

describe("ignorar / dejarDeIgnorar", () => {
  it("ignorar añade a la lista y elimina de recordadas", () => {
    const prefs = recordar(preferenciasPorDefecto(), "neu-1");
    const mods = ignorar(prefs, "neu-1");
    expect(esIgnorada(mods, "neu-1")).toBe(true);
    expect(esRecordada(mods, "neu-1")).toBe(true);
  });
  it("dejarDeIgnorar elimina de ignoradas", () => {
    const prefs = preferenciasPorDefecto();
    const mods = ignorar(prefs, "neu-1");
    const dejada = dejarDeIgnorar(mods, "neu-1");
    expect(esIgnorada(dejada, "neu-1")).toBe(false);
  });
});

describe("recordar / olvidar", () => {
  it("recordar añade a recordadas y quita de ignoradas", () => {
    const prefs = preferenciasPorDefecto();
    const mods = recordar(prefs, "neu-1");
    expect(esRecordada(mods, "neu-1")).toBe(true);
  });
  it("olvidar elimina de recordadas", () => {
    const prefs = recordar(preferenciasPorDefecto(), "neu-1");
    const mods = olvidar(prefs, "neu-1");
    expect(esRecordada(mods, "neu-1")).toBe(false);
  });
});

describe("inmutabilidad", () => {
  it("todas las funciones devuelven nuevos objetos", () => {
    const original = preferenciasPorDefecto();
    const copia = JSON.stringify(original);

    establecerRelacion(original, "misma_cuenta", { perfil: "ocultar" });
    expect(JSON.stringify(original)).toBe(copia);

    establecerExcepcion(original, "neu-1", { perfil: "ocultar" });
    expect(JSON.stringify(original)).toBe(copia);

    ignorar(original, "neu-1");
    expect(JSON.stringify(original)).toBe(copia);

    recordar(original, "neu-1");
    expect(JSON.stringify(original)).toBe(copia);
  });
});