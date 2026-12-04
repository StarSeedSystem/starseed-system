import { describe, it, expect } from "vitest";
import {
  ACCIONES,
  ACCIONES_SENSIBLES,
  ACCIONES_SOLO_PROPIAS,
  RELACIONES,
  preferenciasPorDefecto,
  porDefectoRelacion,
  sanear,
  resolver,
  esIgnorada,
  esRecordada,
  relacionEfectiva,
  establecerRelacion,
  establecerExcepcion,
  quitarExcepcion,
  ignorar,
  dejarDeIgnorar,
  recordar,
  olvidar,
  type PreferenciasNfc,
  type Relacion,
  type Accion,
} from "../preferencias";

const h = (c: string, n: number) => c.repeat(n);

describe("ACCIONES y RELACIONES", () => {
  it("expone el catálogo de 16 acciones", () => {
    expect(ACCIONES).toHaveLength(16);
    expect(ACCIONES).toContain("anadir_contacto");
    expect(ACCIONES).toContain("mandar_mensaje");
    expect(ACCIONES).toContain("enviar_archivo");
    expect(ACCIONES).toContain("enviar_cerebro");
    expect(ACCIONES).toContain("crear_grupo");
    expect(ACCIONES).toContain("invitar_grupo");
    expect(ACCIONES).toContain("compartir_capacidades");
    expect(ACCIONES).toContain("compartir_almacenamiento");
    expect(ACCIONES).toContain("compartir_senales");
    expect(ACCIONES).toContain("compartir_internet");
    expect(ACCIONES).toContain("vincular_capa");
    expect(ACCIONES).toContain("control_remoto");
    expect(ACCIONES).toContain("acceso_cerebros");
    expect(ACCIONES).toContain("registrar_entrada_evento");
    expect(ACCIONES).toContain("abrir_oferta_nodo");
    expect(ACCIONES).toContain("registrar_ubicacion");
  });

  it("expone las 6 relaciones", () => {
    expect([...RELACIONES]).toEqual(["misma_cuenta", "cuenta_reconocida", "cuenta_nueva", "nodo_propio", "nodo_publico", "etiqueta"]);
  });

  it("identifica las acciones sensibles", () => {
    expect(ACCIONES_SENSIBLES).toContain("enviar_archivo");
    expect(ACCIONES_SENSIBLES).toContain("enviar_cerebro");
    expect(ACCIONES_SENSIBLES).toContain("control_remoto");
    expect(ACCIONES_SENSIBLES).toContain("acceso_cerebros");
    expect(ACCIONES_SENSIBLES).not.toContain("anadir_contacto");
  });

  it("identifica las acciones que solo pueden ser automáticas con propias", () => {
    expect(ACCIONES_SOLO_PROPIAS).toContain("control_remoto");
    expect(ACCIONES_SOLO_PROPIAS).toContain("acceso_cerebros");
    expect(ACCIONES_SOLO_PROPIAS).not.toContain("mandar_mensaje");
  });
});

describe("porDefectoRelacion", () => {
  it("misma_cuenta: perfil visible, sugerencias, sin automático por defecto", () => {
    const p = porDefectoRelacion("misma_cuenta");
    expect(p.perfil).toBe("mostrar");
    expect(p.sugerenciasAstraura).toBe(true);
    expect(p.automaticas).toEqual([]);
    expect(p.ofrecidas).toContain("enviar_cerebro");
    expect(p.ofrecidas).toContain("control_remoto");
  });

  it("nodo_propio: perfil visible, sin sugerencias", () => {
    const p = porDefectoRelacion("nodo_propio");
    expect(p.perfil).toBe("mostrar");
    expect(p.sugerenciasAstraura).toBe(false);
    expect(p.ofrecidas).toContain("abrir_oferta_nodo");
    expect(p.ofrecidas).toContain("compartir_capacidades");
  });

  it("cuenta_reconocida: perfil visible, contacto y mensaje", () => {
    const p = porDefectoRelacion("cuenta_reconocida");
    expect(p.perfil).toBe("mostrar");
    expect(p.ofrecidas).toContain("anadir_contacto");
    expect(p.ofrecidas).toContain("mandar_mensaje");
    expect(p.ofrecidas).toContain("enviar_archivo");
    expect(p.automaticas).toEqual([]);
  });

  it("cuenta_nueva: perfil pedir, contacto y mensaje", () => {
    const p = porDefectoRelacion("cuenta_nueva");
    expect(p.perfil).toBe("pedir");
    expect(p.ofrecidas).toContain("anadir_contacto");
    expect(p.ofrecidas).toContain("mandar_mensaje");
    expect(p.automaticas).toEqual([]);
  });

  it("nodo_publico: oferta, evento, ubicación", () => {
    const p = porDefectoRelacion("nodo_publico");
    expect(p.perfil).toBe("pedir");
    expect(p.ofrecidas).toContain("abrir_oferta_nodo");
    expect(p.ofrecidas).toContain("registrar_entrada_evento");
    expect(p.ofrecidas).toContain("registrar_ubicacion");
  });

  it("etiqueta: solo neurona y abrir oferta", () => {
    const p = porDefectoRelacion("etiqueta");
    expect(p.perfil).toBe("ocultar");
    expect(p.ofrecidas).toEqual(["abrir_oferta_nodo"]);
  });
});

describe("preferenciasPorDefecto", () => {
  it("crea preferencias con versión 1", () => {
    const p = preferenciasPorDefecto();
    expect(p.version).toBe(1);
  });

  it("tiene valores por defecto para las 6 relaciones", () => {
    const p = preferenciasPorDefecto();
    for (const r of RELACIONES) {
      expect(p.porRelacion[r]).toBeDefined();
      expect(p.porRelacion[r].perfil).toBeDefined();
    }
  });

  it("empieza sin excepciones ni ignoradas ni recordadas", () => {
    const p = preferenciasPorDefecto();
    expect(p.porNeurona).toEqual({});
    expect(p.ignoradas).toEqual([]);
    expect(p.recordadas).toEqual([]);
  });
});

describe("sanear", () => {
  it("quita acciones sensibles de relaciones ajenas", () => {
    const p = sanear("cuenta_reconocida", {
      perfil: "mostrar",
      automaticas: ["anadir_contacto", "enviar_archivo"],
      ofrecidas: ["anadir_contacto", "enviar_archivo"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    });
    expect(p.ofrecidas).toContain("enviar_archivo");
    expect(p.ofrecidas).toContain("anadir_contacto");
    expect(p.automaticas).toEqual(["anadir_contacto"]);
  });

  it("quita control_remoto y acceso_cerebros de relaciones no propias (ACCIONES_SOLO_PROPIAS)", () => {
    const p = sanear("cuenta_nueva", {
      perfil: "mostrar",
      automaticas: ["control_remoto"],
      ofrecidas: ["control_remoto", "mandar_mensaje"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    });
    expect(p.ofrecidas).not.toContain("control_remoto");
    expect(p.automaticas).toEqual([]);
  });

  it("mantiene acciones sensibles con misma_cuenta y nodo_propio", () => {
    const p1 = sanear("misma_cuenta", {
      perfil: "mostrar",
      automaticas: ["enviar_cerebro"],
      ofrecidas: ["enviar_cerebro"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    });
    expect(p1.ofrecidas).toContain("enviar_cerebro");

    const p2 = sanear("nodo_propio", {
      perfil: "mostrar",
      automaticas: [],
      ofrecidas: ["control_remoto"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: false,
    });
    expect(p2.ofrecidas).toContain("control_remoto");
  });

  it("nunca automático con cuentas nuevas, nodos públicos o etiquetas", () => {
    for (const r of ["cuenta_nueva", "nodo_publico", "etiqueta"] as const) {
      const p = sanear(r, {
        perfil: "mostrar",
        automaticas: ["anadir_contacto", "mandar_mensaje"],
        ofrecidas: ["anadir_contacto", "mandar_mensaje"],
        aviso: "notificar",
        ubicacion: "no",
        sugerenciasAstraura: false,
      });
      expect(p.automaticas).toEqual([]);
    }
  });

  it("desactiva sugerencias Astraura con cuentas ajenas", () => {
    const p = sanear("cuenta_reconocida", {
      perfil: "mostrar",
      automaticas: [],
      ofrecidas: ["anadir_contacto"],
      aviso: "notificar",
      ubicacion: "no",
      sugerenciasAstraura: true,
    });
    expect(p.sugerenciasAstraura).toBe(false);
  });
});

describe("resolver", () => {
  it("usa valores por defecto si no hay preferencias en una relación", () => {
    const p = preferenciasPorDefecto();
    const r = resolver(p, "cuenta_nueva");
    expect(r.perfil).toBe("pedir");
    expect(r.ofrecidas).toContain("anadir_contacto");
  });

  it("aplica excepciones por neurona específica", () => {
    const p = establecerExcepcion(preferenciasPorDefecto(), "neurona-xyz", { ofrecidas: ["enviar_cerebro"] });
    const r = resolver(p, "misma_cuenta", "neurona-xyz");
    expect(r.ofrecidas).toContain("enviar_cerebro");
  });

  it("las excepciones saneadas", () => {
    const p = establecerExcepcion(preferenciasPorDefecto(), "neurona-z", { ofrecidas: ["control_remoto"] });
    const r = resolver(p, "cuenta_reconocida", "neurona-z");
    expect(r.ofrecidas).not.toContain("control_remoto");
  });
});

describe("esIgnorada y esRecordada", () => {
  it("detecta neuronas ignoradas", () => {
    const p = preferenciasPorDefecto();
    expect(esIgnorada(p, "neurona-1")).toBe(false);
    const p2 = ignorar(p, "neurona-1");
    expect(esIgnorada(p2, "neurona-1")).toBe(true);
  });

  it("dejarDeIgnorar quita de la lista de ignoradas", () => {
    const p = ignorar(preferenciasPorDefecto(), "neurona-1");
    const p2 = dejarDeIgnorar(p, "neurona-1");
    expect(esIgnorada(p2, "neurona-1")).toBe(false);
  });

  it("detecta neuronas recordadas", () => {
    const p = preferenciasPorDefecto();
    expect(esRecordada(p, "neurona-1")).toBe(false);
    const p2 = recordar(p, "neurona-1");
    expect(esRecordada(p2, "neurona-1")).toBe(true);
  });

  it("recordar elimina de ignoradas", () => {
    const p = recordar(ignorar(preferenciasPorDefecto(), "neurona-1"), "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(false);
    expect(esRecordada(p, "neurona-1")).toBe(true);
  });
});

describe("relacionEfectiva", () => {
  it("cuenta_nueva con neurona recordada pasa a cuenta_reconocida", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-1");
    expect(relacionEfectiva(p, "cuenta_nueva", "neurona-1")).toBe("cuenta_reconocida");
  });

  it("cuenta_nueva sin recordar se mantiene", () => {
    const p = preferenciasPorDefecto();
    expect(relacionEfectiva(p, "cuenta_nueva", "neurona-otra")).toBe("cuenta_nueva");
  });

  it("otras relaciones no cambian", () => {
    const p = preferenciasPorDefecto();
    expect(relacionEfectiva(p, "misma_cuenta", "x")).toBe("misma_cuenta");
    expect(relacionEfectiva(p, "nodo_publico", "x")).toBe("nodo_publico");
  });
});

describe("establecerRelacion", () => {
  it("actualiza preferencias por relación sin mutar", () => {
    const p = preferenciasPorDefecto();
    const p2 = establecerRelacion(p, "cuenta_nueva", { perfil: "ocultar" });
    expect(p.porRelacion["cuenta_nueva"].perfil).toBe("pedir");
    expect(p2.porRelacion["cuenta_nueva"].perfil).toBe("ocultar");
  });
});

describe("establecerExcepcion y quitarExcepcion", () => {
  it("añade excepción para neurona específica", () => {
    const p = preferenciasPorDefecto();
    const p2 = establecerExcepcion(p, "neurona-123", { ofrecidas: ["enviar_archivo"] });
    expect(p2.porNeurona["neurona-123"].ofrecidas).toContain("enviar_archivo");
  });

  it("quitarExcepcion elimina la excepción", () => {
    const p = establecerExcepcion(preferenciasPorDefecto(), "neurona-123", { ofrecidas: ["enviar_archivo"] });
    const p2 = quitarExcepcion(p, "neurona-123");
    expect(p2.porNeurona["neurona-123"]).toBeUndefined();
  });
});

describe("olvidar", () => {
  it("añade a recordadas y quita de ignoradas", () => {
    let p = preferenciasPorDefecto();
    p = ignorar(p, "neurona-new");
    expect(esIgnorada(p, "neurona-new")).toBe(true);
    p = recordar(p, "neurona-new");
    expect(esIgnorada(p, "neurona-new")).toBe(false);
    expect(esRecordada(p, "neurona-new")).toBe(true);
  });

  it("no cambia relación de nodo público", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-node");
    expect(relacionEfectiva(p, "nodo_publico", "neurona-node")).toBe("nodo_publico");
  });
});

describe("no muta preferencias", () => {
  it("todas las funciones devuelven nuevos objetos", () => {
    const p = preferenciasPorDefecto();
    const p2 = establecerRelacion(p, "cuenta_nueva", { perfil: "ocultar" });
    const p3 = establecerExcepcion(p, "neurona-1", { perfil: "ocultar" });
    const p4 = ignorar(p, "neurona-x");
    const p5 = recordar(p, "neurona-y");
    const p6 = relacionEfectiva(p, "cuenta_nueva", "neurona-z");
    const p7 = esIgnorada(p, "neurona-a");
    const p8 = esRecordada(p, "neurona-b");
    expect(p.porRelacion["cuenta_nueva"].perfil).toBe("pedir");
    expect(p.porNeurona).toEqual({});
    expect(p.ignoradas).toEqual([]);
    expect(p.recordadas).toEqual([]);
    expect(p2.porRelacion["cuenta_nueva"].perfil).toBe("ocultar");
    expect(p3.porNeurona["neurona-1"].perfil).toBe("ocultar");
    expect(p4.ignoradas).toContain("neurona-x");
    expect(p5.recordadas).toContain("neurona-y");
    expect(typeof p6).toBe("string");
    expect(p7).toBe(false);
    expect(p8).toBe(false);
  });
});