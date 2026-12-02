import { describe, it, expect } from "vitest";
import {
  ACCIONES,
  ACCIONES_SENSIBLES,
  ACCIONES_SOLO_PROPIAS,
  RELACIONES,
  esIgnorada,
  esRecordada,
  establecerExcepcion,
  quitarExcepcion,
  establecerRelacion,
  ignorar,
  dejarDeIgnorar,
  recordar,
  olvidar,
  porDefectoRelacion,
  preferenciasPorDefecto,
  relacionEfectiva,
  resolver,
  sanear,
  type Relacion,
  type PreferenciasNfc,
  type PreferenciasRelacion,
} from "../preferencias";

describe("ACCIONES y RELACIONES", () => {
  it("expone el catálogo de 16 acciones", () => {
    expect(ACCIONES).toHaveLength(16);
    expect(ACCIONES).toContain("anadir_contacto");
    expect(ACCIONES).toContain("enviar_archivo");
    expect(ACCIONES).toContain("control_remoto");
    expect(ACCIONES).toContain("acceso_cerebros");
  });

  it("expone las 6 relaciones", () => {
    expect([...RELACIONES]).toEqual(["misma_cuenta", "cuenta_reconocida", "cuenta_nueva", "nodo_propio", "nodo_publico", "etiqueta"]);
  });

  it("ACCIONES_SENSIBLES incluye movimientos de datos y poder", () => {
    expect(ACCIONES_SENSIBLES).toContain("enviar_archivo");
    expect(ACCIONES_SENSIBLES).toContain("enviar_cerebro");
    expect(ACCIONES_SENSIBLES).toContain("control_remoto");
    expect(ACCIONES_SENSIBLES).toContain("acceso_cerebros");
  });

  it("ACCIONES_SOLO_PROPIAS son exclusivas de la misma cuenta", () => {
    expect(ACCIONES_SOLO_PROPIAS).toContain("control_remoto");
    expect(ACCIONES_SOLO_PROPIAS).toContain("acceso_cerebros");
  });

  it("AUTO_AJENAS_SEGURAS son acciones seguras que se pueden automatizar con cuentas reconocidas", () => {
    expect(ACCIONES_SENSIBLES).not.toContain("anadir_contacto");
  });
});

describe("porDefectoRelacion", () => {
  it("misma_cuenta: perfil visible, sugerencias, y muchas opciones ofrecidas", () => {
    const p = porDefectoRelacion("misma_cuenta");
    expect(p.perfil).toBe("mostrar");
    expect(p.sugerenciasAstraura).toBe(true);
    expect(p.ofrecidas).toContain("enviar_cerebro");
    expect(p.ofrecidas).toContain("control_remoto");
    expect(p.automaticas).toEqual([]);
  });

  it("nodo_propio: perfil visible y acciones de nodo", () => {
    const p = porDefectoRelacion("nodo_propio");
    expect(p.perfil).toBe("mostrar");
    expect(p.ofrecidas).toContain("abrir_oferta_nodo");
    expect(p.ofrecidas).toContain("compartir_capacidades");
    expect(p.ofrecidas).toContain("control_remoto");
  });

  it("cuenta_reconocida: perfil visible, solo contacto y mensaje", () => {
    const p = porDefectoRelacion("cuenta_reconocida");
    expect(p.perfil).toBe("mostrar");
    expect(p.ofrecidas).toContain("anadir_contacto");
    expect(p.ofrecidas).toContain("mandar_mensaje");
    expect(p.ofrecidas).not.toContain("enviar_cerebro");
  });

  it("cuenta_nueva: perfil pedir, solo contacto y mensaje por defecto", () => {
    const p = porDefectoRelacion("cuenta_nueva");
    expect(p.perfil).toBe("pedir");
    expect(p.ofrecidas).toEqual(["anadir_contacto", "mandar_mensaje"]);
    expect(p.automaticas).toEqual([]);
  });

  it("nodo_publico: oferta, entrada a evento y ubicación", () => {
    const p = porDefectoRelacion("nodo_publico");
    expect(p.ofrecidas.sort()).toEqual(["abrir_oferta_nodo", "registrar_entrada_evento", "registrar_ubicacion"]);
  });

  it("etiqueta: solo neurona y abrir la oferta", () => {
    const p = porDefectoRelacion("etiqueta");
    expect(p.perfil).toBe("ocultar");
    expect(p.ofrecidas).toEqual(["abrir_oferta_nodo"]);
  });
});

describe("preferenciasPorDefecto", () => {
  it("crea preferencias con versión 1 y todos los defaults por relación", () => {
    const p = preferenciasPorDefecto();
    expect(p.version).toBe(1);
    expect(Object.keys(p.porRelacion)).toHaveLength(6);
    expect(p.porNeurona).toEqual({});
    expect(p.ignoradas).toEqual([]);
    expect(p.recordadas).toEqual([]);
  });
});

describe("sanear", () => {
  it("quita control_remoto y acceso_cerebros con relaciones ajenas", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: [],
      ofrecidas: ["control_remoto", "acceso_cerebros", "anadir_contacto"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    const saneado = sanear("cuenta_nueva", p);
    expect(saneado.ofrecidas).not.toContain("control_remoto");
    expect(saneado.ofrecidas).not.toContain("acceso_cerebros");
    expect(saneado.ofrecidas).toContain("anadir_contacto");
  });

  it("no quita control_remoto ni acceso_cerebros con la misma cuenta", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["control_remoto"],
      ofrecidas: ["control_remoto", "anadir_contacto"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    const saneado = sanear("misma_cuenta", p);
    expect(saneado.ofrecidas).toContain("control_remoto");
    expect(saneado.automaticas).toContain("control_remoto");
  });

  it("cuenta_nueva y nodo_publico nunca automatizan, ni siquiera lo seguro", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["anadir_contacto"],
      ofrecidas: ["anadir_contacto", "mandar_mensaje"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    expect(sanear("cuenta_nueva", p).automaticas).toEqual([]);
    expect(sanear("nodo_publico", p).automaticas).toEqual([]);
  });

  it("etiqueta no automatiza", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: ["anadir_contacto"],
      ofrecidas: ["anadir_contacto"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    expect(sanear("etiqueta", p).automaticas).toEqual([]);
  });

  it("perfil no se cambia por sanear", () => {
    const p: PreferenciasRelacion = {
      perfil: "mostrar",
      automaticas: [],
      ofrecidas: ["abrir_oferta_nodo"],
      aviso: "notificar",
      ubicacion: "privada",
      sugerenciasAstraura: false,
    };
    expect(sanear("etiqueta", p).perfil).toBe("mostrar");
  });
});

describe("resolver", () => {
  it("devuelve preferencias por relación con defaults si no existen", () => {
    const p = preferenciasPorDefecto();
    const r = resolver(p, "cuenta_nueva");
    expect(r.perfil).toBe("pedir");
    expect(r.ofrecidas).toEqual(["anadir_contacto", "mandar_mensaje"]);
  });

  it("usa excepciones por neurona si se da", () => {
    const p: PreferenciasNfc = {
      version: 1,
      porRelacion: {
        misma_cuenta: porDefectoRelacion("misma_cuenta"),
        cuenta_reconocida: porDefectoRelacion("cuenta_reconocida"),
        cuenta_nueva: porDefectoRelacion("cuenta_nueva"),
        nodo_propio: porDefectoRelacion("nodo_propio"),
        nodo_publico: porDefectoRelacion("nodo_publico"),
        etiqueta: porDefectoRelacion("etiqueta"),
      },
      porNeurona: {
        ...{ "neurona-test": { ...porDefectoRelacion("cuenta_nueva"), ofrecidas: ["enviar_mensaje", "invitar_grupo"] } },
      },
      ignoradas: [],
      recordadas: [],
    };
    const r = resolver(p, "cuenta_nueva", "neurona-test");
    expect(r.ofrecidas).toContain("invitar_grupo");
    expect(r.ofrecidas).not.toContain("anadir_contacto");
  });

  it("sanea las excepciones", () => {
    const p: PreferenciasNfc = {
      version: 1,
      porRelacion: {
        misma_cuenta: porDefectoRelacion("misma_cuenta"),
        cuenta_reconocida: porDefectoRelacion("cuenta_reconocida"),
        cuenta_nueva: porDefectoRelacion("cuenta_nueva"),
        nodo_propio: porDefectoRelacion("nodo_propio"),
        nodo_publico: porDefectoRelacion("nodo_publico"),
        etiqueta: porDefectoRelacion("etiqueta"),
      },
      porNeurona: {
        ...{ "neurona-test": { ...porDefectoRelacion("cuenta_nueva"), ofrecidas: ["control_remoto"] } },
      },
      ignoradas: [],
      recordadas: [],
    };
    const r = resolver(p, "cuenta_nueva", "neurona-test");
    expect(r.ofrecidas).not.toContain("control_remoto");
  });
});

describe("esIgnorada y esRecordada", () => {
  it("detecta neuronas ignoradas", () => {
    const p = ignorar(preferenciasPorDefecto(), "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(true);
    expect(esRecordada(p, "neurona-1")).toBe(false);
    expect(esIgnorada(p, "neurona-2")).toBe(false);
  });

  it("detecta neuronas recordadas", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(false);
    expect(esRecordada(p, "neurona-1")).toBe(true);
  });

  it("recordar elimina de ignoradas", () => {
    const p = recordar(ignorar(preferenciasPorDefecto(), "neurona-1"), "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(false);
    expect(esRecordada(p, "neurona-1")).toBe(true);
  });
});

describe("relacionEfectiva", () => {
  it("una cuenta nueva recordada pasa a reconocida", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-x");
    expect(relacionEfectiva(p, "cuenta_nueva", "neurona-x")).toBe("cuenta_reconocida");
  });

  it("otro tipo de relación no cambia", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-x");
    expect(relacionEfectiva(p, "misma_cuenta", "neurona-x")).toBe("misma_cuenta");
  });

  it("cuenta_nueva no recordada sigue siendo nueva", () => {
    const p = preferenciasPorDefecto();
    expect(relacionEfectiva(p, "cuenta_nueva", "neurona-x")).toBe("cuenta_nueva");
  });

  it("nodo_publico nunca cambia a reconocida", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-x");
    expect(relacionEfectiva(p, "nodo_publico", "neurona-x")).toBe("nodo_publico");
  });
});

describe("establecerRelacion", () => {
  it("actualiza las preferencias de una relación sin mutar", () => {
    const p = preferenciasPorDefecto();
    const copia = JSON.stringify(p);
    const modificada = establecerRelacion(p, "cuenta_nueva", { perfil: "mostrar" });
    expect(modificada.porRelacion["cuenta_nueva"].perfil).toBe("mostrar");
    expect(JSON.stringify(p)).toBe(copia);
  });
});

describe("establecerExcepcion, quitarExcepcion", () => {
  it("añade y quita excepciones por neurona", () => {
    let p = preferenciasPorDefecto();
    p = establecerExcepcion(p, "neurona-1", { perfil: "mostrar" });
    expect(p.porNeurona["neurona-1"]?.perfil).toBe("mostrar");

    p = quitarExcepcion(p, "neurona-1");
    expect(p.porNeurona["neurona-1"]).toBeUndefined();
  });
});

describe("ignorar, dejarDeIgnorar, recordar", () => {
  it("ignorar añade a la lista de ignoradas", () => {
    let p = preferenciasPorDefecto();
    p = ignorar(p, "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(true);
    expect(esRecordada(p, "neurona-1")).toBe(false);
  });

  it("dejarDeIgnorar quita de ignoradas", () => {
    let p = preferenciasPorDefecto();
    p = ignorar(p, "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(true);

    p = dejarDeIgnorar(p, "neurona-1");
    expect(esIgnorada(p, "neurona-1")).toBe(false);
  });

  it("recordar añade a recordadas y quita de ignoradas", () => {
    let p = preferenciasPorDefecto();
    p = ignorar(p, "neurona-2");
    expect(esIgnorada(p, "neurona-2")).toBe(true);

    p = recordar(p, "neurona-2");
    expect(esIgnorada(p, "neurona-2")).toBe(false);
    expect(esRecordada(p, "neurona-2")).toBe(true);
  });
});

describe("olvidar", () => {
  it("quita de recordadas", () => {
    const p = recordar(preferenciasPorDefecto(), "neurona-x");
    const sinRecordar = olvidar(p, "neurona-x");
    expect(esRecordada(sinRecordar, "neurona-x")).toBe(false);
    expect(esIgnorada(sinRecordar, "neurona-x")).toBe(false);
  });

  it("no afecta a ignoradas ni otras neuronas", () => {
    let p = ignorar(preferenciasPorDefecto(), "neurona-1");
    p = recordar(p, "neurona-2");
    p = olvidar(p, "neurona-2");
    expect(esIgnorada(p, "neurona-1")).toBe(true);
  });
});