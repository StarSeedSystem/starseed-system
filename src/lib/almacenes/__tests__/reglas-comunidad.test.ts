/** Reglas democráticas de cupo y reciprocidad de comunidad: por defecto, invariantes hostiles y aplicación (ALC1125L). */
import { describe, it, expect } from "vitest";
import {
  CLAVE_CONFIG_REGLAS,
  CAMPOS_RECURSO,
  RECURSOS,
  VERSION_REGLAS_COMUNIDAD,
  UNIDAD_RECURSO,
  reglasComunidadPorDefecto,
  normalizarReglasComunidad,
  serializarReglasComunidad,
  reglasDesdeConfig,
  aplicarClavesConfig,
  cupoDeMiembro,
  evaluarUsoMiembro,
  usoPermitido,
  cumpleQuorum,
  claveConfigDeCambio,
  proponerCambioReglas,
  proponerReglasCompletas,
  describirCambiosReglas,
  type ReglasComunidad,
  type UsoMiembro,
} from "../reglas-comunidad";

const base = reglasComunidadPorDefecto("comunidad-prueba");

const uso = (extra: Partial<UsoMiembro> = {}): UsoMiembro => ({
  miembroId: "u-ana",
  consumo: { almacenamiento: 5, internet: 5, procesamiento: 0.5 },
  aporte: { almacenamiento: 20, internet: 20, procesamiento: 2 },
  ...extra,
});

describe("valores por defecto", () => {
  it("guardas del contrato puestas y versión actual", () => {
    expect(base.guardas).toEqual({
      cifradoObligatorio: true,
      nuncaDiscoSistema: true,
      borradoConConfirmacionLocal: true,
      conflictosComoVariaciones: true,
    });
    expect(base.version).toBe(VERSION_REGLAS_COMUNIDAD);
    expect(base.entidadId).toBe("comunidad-prueba");
  });

  it("tres recursos compartidos con cupo base, techo y reciprocidad", () => {
    expect(RECURSOS).toEqual(["almacenamiento", "internet", "procesamiento"]);
    expect(base.recursos.almacenamiento).toMatchObject({ cupoBase: 10, maxPorMiembro: 50, exigirReciprocidad: true });
    expect(base.recursos.internet).toMatchObject({ cupoBase: 10, maxPorMiembro: 100, exigirReciprocidad: true });
    expect(base.recursos.procesamiento).toMatchObject({ cupoBase: 1, maxPorMiembro: 8, exigirReciprocidad: true });
    expect(UNIDAD_RECURSO.almacenamiento).toBe("GB");
  });
});

describe("guardas innegociables (ni una propuesta aprobada las apaga)", () => {
  it("un JSON hostil con las guardas en falso se queda con las guardas puestas", () => {
    const hostil = JSON.stringify({
      guardas: { cifradoObligatorio: false, nuncaDiscoSistema: false, borradoConConfirmacionLocal: false, conflictosComoVariaciones: false },
    });
    const r = normalizarReglasComunidad(hostil, base);
    expect(r.guardas.cifradoObligatorio).toBe(true);
    expect(r.guardas.nuncaDiscoSistema).toBe(true);
    expect(r.guardas.borradoConConfirmacionLocal).toBe(true);
    expect(r.guardas.conflictosComoVariaciones).toBe(true);
  });

  it("guardas ausentes, nulas o manipuladas: siempre puestas", () => {
    for (const crudo of [{ guardas: null }, { guardas: 42 }, { guardas: [] }, {}]) {
      expect(normalizarReglasComunidad(crudo, base).guardas).toMatchObject({
        cifradoObligatorio: true,
        nuncaDiscoSistema: true,
        borradoConConfirmacionLocal: true,
        conflictosComoVariaciones: true,
      });
    }
  });

  it("lo serializado vuelve con las guardas puestas", () => {
    const r = normalizarReglasComunidad(serializarReglasComunidad(base), base);
    expect(r.guardas).toEqual(base.guardas);
  });
});

describe("normalizarReglasComunidad ante entradas hostiles", () => {
  it.each([[null], [undefined], [42], [true], [[]], ["no es json"], ["[1,2]"], ["null"], ["{"]])("%j → la base", (x) => {
    expect(normalizarReglasComunidad(x, base)).toEqual(base);
  });

  it("descarta valores desconocidos y conserva los de la base", () => {
    const r = normalizarReglasComunidad(
      { recursos: { almacenamiento: { cupoBase: "veinte", inventado: 3, maxPorMiembro: Infinity, exigirReciprocidad: "sí" } } },
      base
    );
    expect(r.recursos.almacenamiento).toEqual(base.recursos.almacenamiento);
  });

  it("el techo nunca queda por debajo del cupo base", () => {
    const r = normalizarReglasComunidad({ recursos: { internet: { cupoBase: 50, maxPorMiembro: 10 } } }, base);
    expect(r.recursos.internet.cupoBase).toBe(50);
    expect(r.recursos.internet.maxPorMiembro).toBe(50);
  });

  it("la proporción recíproca vive en [0, 1]; fuera, el valor de la base", () => {
    expect(normalizarReglasComunidad({ recursos: { internet: { proporcionReciproca: 3 } } }, base).recursos.internet.proporcionReciproca).toBe(0.5);
    expect(normalizarReglasComunidad({ recursos: { internet: { proporcionReciproca: -1 } } }, base).recursos.internet.proporcionReciproca).toBe(0.5);
    expect(normalizarReglasComunidad({ recursos: { internet: { proporcionReciproca: 0 } } }, base).recursos.internet.proporcionReciproca).toBe(0);
    expect(normalizarReglasComunidad({ recursos: { internet: { proporcionReciproca: 1 } } }, base).recursos.internet.proporcionReciproca).toBe(1);
  });

  it("acepta valores válidos de una propuesta aprobada y conserva el resto de la base", () => {
    const r = normalizarReglasComunidad({ recursos: { almacenamiento: { cupoBase: 25, exigirReciprocidad: false } } }, base);
    expect(r.recursos.almacenamiento).toMatchObject({ cupoBase: 25, exigirReciprocidad: false, maxPorMiembro: 50, proporcionReciproca: 0.5 });
    expect(r.recursos.internet).toEqual(base.recursos.internet);
  });

  it("ignora __proto__ y claves raras sin contaminar nada", () => {
    const r = normalizarReglasComunidad('{"__proto__":{"polluted":true},"recursos":{"almacenamiento":{"__proto__":"directo","cupoBase":123}}}', base);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(r.recursos.almacenamiento.cupoBase).toBe(123);
  });

  it("recorta el entidadId y conserva el de la base si viene vacío", () => {
    expect(normalizarReglasComunidad({ entidadId: "  nueva-entidad  " }, base).entidadId).toBe("nueva-entidad");
    expect(normalizarReglasComunidad({ entidadId: "" }, base).entidadId).toBe(base.entidadId);
    expect(normalizarReglasComunidad({ entidadId: "x".repeat(300) }, base).entidadId).toHaveLength(80);
  });
});

describe("serializar y recuperar", () => {
  it("ida y vuelta sin pérdidas", () => {
    const modificadas: ReglasComunidad = {
      ...base,
      recursos: {
        ...base.recursos,
        almacenamiento: { cupoBase: 30, maxPorMiembro: 60, exigirReciprocidad: false, proporcionReciproca: 0.8 },
      },
    };
    expect(normalizarReglasComunidad(serializarReglasComunidad(modificadas), base)).toEqual(modificadas);
  });

  it("la clave de la configuración es estable y los campos, los cuatro previstos", () => {
    expect(CLAVE_CONFIG_REGLAS).toBe("almacenes.reglas-comunidad");
    expect(CAMPOS_RECURSO).toEqual(["cupoBase", "maxPorMiembro", "exigirReciprocidad", "proporcionReciproca"]);
  });
});

describe("reglasDesdeConfig y aplicarClavesConfig", () => {
  it("lee el objeto entero guardado bajo la clave raíz; sin clave, la base", () => {
    const guardadas = reglasComunidadPorDefecto("otra-entidad");
    expect(reglasDesdeConfig({ [CLAVE_CONFIG_REGLAS]: serializarReglasComunidad(guardadas) }, base).entidadId).toBe("otra-entidad");
    expect(reglasDesdeConfig({}, base)).toEqual(base);
    expect(reglasDesdeConfig({ [CLAVE_CONFIG_REGLAS]: null }, base)).toEqual(base);
  });

  it("las claves individuales de una propuesta aprobada se aplican (números desde texto)", () => {
    const r = aplicarClavesConfig({ [`${CLAVE_CONFIG_REGLAS}.internet.cupoBase`]: "25" }, base);
    expect(r.recursos.internet.cupoBase).toBe(25);
    expect(r.recursos.internet.maxPorMiembro).toBe(base.recursos.internet.maxPorMiembro);
    expect(r.recursos.almacenamiento).toEqual(base.recursos.almacenamiento);
  });

  it("los booleanos llegan como «true»/«false» en texto", () => {
    const r = aplicarClavesConfig({ [`${CLAVE_CONFIG_REGLAS}.procesamiento.exigirReciprocidad`]: "false" }, base);
    expect(r.recursos.procesamiento.exigirReciprocidad).toBe(false);
    expect(aplicarClavesConfig({ [`${CLAVE_CONFIG_REGLAS}.procesamiento.exigirReciprocidad`]: "true" }, base).recursos.procesamiento.exigirReciprocidad).toBe(true);
  });

  it("los valores que no valen se descartan y la base conserva su campo", () => {
    const r = aplicarClavesConfig(
      {
        [`${CLAVE_CONFIG_REGLAS}.internet.cupoBase`]: "veinte",
        [`${CLAVE_CONFIG_REGLAS}.internet.maxPorMiembro`]: "no-es-número",
        [`${CLAVE_CONFIG_REGLAS}.procesamiento.exigirReciprocidad`]: "quizá",
      },
      base
    );
    expect(r).toEqual(base);
  });

  it("sin claves aplicables devuelve la base", () => {
    expect(aplicarClavesConfig({ "otra.clave": "1" }, base)).toEqual(base);
  });

  it("ida y vuelta completa: propuesta de un cambio → claves → reglas aplicadas", () => {
    const propuesta = proponerCambioReglas("community", "mi-slug", { recurso: "almacenamiento", campo: "cupoBase", valor: 20 });
    const value = String(propuesta.command.payload.value);
    const clave = String(propuesta.command.payload.key);
    const r = aplicarClavesConfig({ [clave]: value }, base);
    expect(r.recursos.almacenamiento.cupoBase).toBe(20);
  });
});

describe("cupoDeMiembro: quien aporta, gana cupo", () => {
  it("sin aporte, el cupo base", () => {
    expect(cupoDeMiembro(base, "almacenamiento", 0)).toBe(10);
    expect(cupoDeMiembro(base, "internet", 0)).toBe(10);
    expect(cupoDeMiembro(base, "procesamiento", 0)).toBe(1);
  });

  it("el aporte suma según la proporción recíproca", () => {
    // 20 GB aportados × 0,5 = 10 GB extra → 20 GB de cupo.
    expect(cupoDeMiembro(base, "almacenamiento", 20)).toBe(20);
    // 20 Mbps aportados × 0,5 = 10 extra → 20 Mbps.
    expect(cupoDeMiembro(base, "internet", 20)).toBe(20);
  });

  it("el techo por miembro nunca se supera", () => {
    expect(cupoDeMiembro(base, "almacenamiento", 500)).toBe(50);
    expect(cupoDeMiembro(base, "procesamiento", 1000)).toBe(8);
  });

  it("un aporte negativo se trata como cero", () => {
    expect(cupoDeMiembro(base, "almacenamiento", -5)).toBe(10);
  });

  it("sin reciprocidad exigida, todos comparten hasta el techo", () => {
    const r = normalizarReglasComunidad({ recursos: { internet: { exigirReciprocidad: false } } }, base);
    expect(cupoDeMiembro(r, "internet", 0)).toBe(r.recursos.internet.maxPorMiembro);
    expect(cupoDeMiembro(r, "internet", 1000)).toBe(r.recursos.internet.maxPorMiembro);
  });
});

describe("evaluarUsoMiembro y usoPermitido", () => {
  it("un uso dentro del cupo se permite con los tres recursos evaluados", () => {
    const veredictos = evaluarUsoMiembro(base, uso());
    expect(veredictos).toHaveLength(3);
    for (const v of veredictos) {
      expect(v.permitido).toBe(true);
      expect(v.exceso).toBe(0);
      expect(v.motivo).toBe("Dentro del cupo.");
    }
    expect(usoPermitido(base, uso())).toBe(true);
  });

  it("exceder sin aportar cita la reciprocidad exigida", () => {
    const v = evaluarUsoMiembro(base, uso({ consumo: { almacenamiento: 15, internet: 0, procesamiento: 0 }, aporte: { almacenamiento: 0, internet: 0, procesamiento: 0 } }));
    const almacenamiento = v.find((x) => x.recurso === "almacenamiento")!;
    expect(almacenamiento.permitido).toBe(false);
    expect(almacenamiento.cupo).toBe(10);
    expect(almacenamiento.exceso).toBe(5);
    expect(almacenamiento.motivo).toMatch(/reciprocidad/);
  });

  it("exceder el cupo por encima del techo con aporte pide la asamblea", () => {
    const v = evaluarUsoMiembro(base, uso({ consumo: { almacenamiento: 200, internet: 0, procesamiento: 0 } }));
    const almacenamiento = v.find((x) => x.recurso === "almacenamiento")!;
    expect(almacenamiento.permitido).toBe(false);
    expect(almacenamiento.cupo).toBe(20);
    expect(almacenamiento.exceso).toBe(180);
    expect(almacenamiento.motivo).toMatch(/asamblea/);
  });

  it("basta un recurso excedido para denegar el uso entero", () => {
    const v = evaluarUsoMiembro(base, uso({ consumo: { almacenamiento: 1, internet: 999, procesamiento: 0.1 } }));
    expect(v.find((x) => x.recurso === "internet")!.permitido).toBe(false);
    expect(usoPermitido(base, uso({ consumo: { almacenamiento: 1, internet: 999, procesamiento: 0.1 } }))).toBe(false);
  });

  it("consumo y aporte negativos se tratan como cero (nunca lanza)", () => {
    const v = evaluarUsoMiembro(base, uso({ consumo: { almacenamiento: -1, internet: -1, procesamiento: -1 }, aporte: { almacenamiento: -1, internet: -1, procesamiento: -1 } }));
    expect(usoPermitido(base, uso({ consumo: { almacenamiento: -1, internet: -1, procesamiento: -1 }, aporte: { almacenamiento: -1, internet: -1, procesamiento: -1 } }))).toBe(true);
    expect(v.every((x) => x.consumo === 0)).toBe(true);
  });
});

describe("cumpleQuorum: la asamblea y su membresía", () => {
  it("sin participantes suficientes no hay quórum", () => {
    const r = cumpleQuorum({ minParticipants: 3, minPercent: 0 }, 2, 10);
    expect(r.cumple).toBe(false);
    expect(r.motivo).toMatch(/Faltan participantes/);
  });

  it("por debajo del porcentaje mínimo de participación tampoco", () => {
    const r = cumpleQuorum({ minParticipants: 1, minPercent: 50 }, 4, 10);
    expect(r.cumple).toBe(false);
    expect(r.motivo).toMatch(/Participación 40 %/);
  });

  it("con el quórum alcanzado, vale", () => {
    expect(cumpleQuorum({ minParticipants: 3, minPercent: 50 }, 5, 10)).toEqual({ cumple: true, motivo: "Quórum alcanzado." });
  });

  it("sin censo conocido solo exige los participantes mínimos", () => {
    expect(cumpleQuorum({ minParticipants: 2, minPercent: 50 }, 2, 0).cumple).toBe(true);
  });
});

describe("propuestas para la asamblea", () => {
  it("la clave de configuración de un cambio es estable", () => {
    expect(claveConfigDeCambio({ recurso: "almacenamiento", campo: "cupoBase", valor: 1 })).toBe(
      "almacenes.reglas-comunidad.almacenamiento.cupoBase"
    );
  });

  it("un cambio de cupo produce una propuesta set_config con la clave y el valor", () => {
    const p = proponerCambioReglas("community", "mi-slug", { recurso: "almacenamiento", campo: "cupoBase", valor: 20 });
    expect(p.command.type).toBe("set_config");
    expect(p.command.payload.key).toBe("almacenes.reglas-comunidad.almacenamiento.cupoBase");
    expect(p.command.payload.value).toBe(String(20));
    expect(p.payload.scope).toBe("community");
    expect(p.payload.scope_ref).toBe("mi-slug");
    expect(p.title).toContain("Cupo base");
    expect(p.title).toContain("almacenamiento");
  });

  it("un cambio de reciprocidad viaja como «true»/«false» y cita a la asamblea", () => {
    const p = proponerCambioReglas("group", "otro-grupo", { recurso: "internet", campo: "exigirReciprocidad", valor: false });
    expect(p.command.payload.value).toBe("false");
    expect(p.description).toContain("asamblea");
    expect(p.title).toContain("Exigir reciprocidad");
  });

  it("la propuesta de reglas completas lleva el objeto entero y se recupera igual", () => {
    const reglas: ReglasComunidad = {
      ...base,
      recursos: { ...base.recursos, internet: { cupoBase: 15, maxPorMiembro: 120, exigirReciprocidad: true, proporcionReciproca: 0.4 } },
    };
    const p = proponerReglasCompletas("page", "una-pagina", reglas);
    expect(p.command.payload.key).toBe(CLAVE_CONFIG_REGLAS);
    expect(reglasDesdeConfig({ [CLAVE_CONFIG_REGLAS]: p.command.payload.value }, base)).toEqual(reglas);
  });

});

describe("describirCambiosReglas", () => {
  it("sin cambios no dice nada", () => {
    expect(describirCambiosReglas(base, { ...base })).toEqual([]);
  });

  it("dice cada cambio en lenguaje claro con su unidad", () => {
    const despues: ReglasComunidad = {
      ...base,
      recursos: {
        almacenamiento: { cupoBase: 20, maxPorMiembro: 50, exigirReciprocidad: false, proporcionReciproca: 0.5 },
        internet: base.recursos.internet,
        procesamiento: { cupoBase: 1, maxPorMiembro: 16, exigirReciprocidad: true, proporcionReciproca: 1 },
      },
    };
    const lineas = describirCambiosReglas(base, despues);
    expect(lineas).toContain("Almacenamiento: cupo base 10 → 20 GB.");
    expect(lineas).toContain("Almacenamiento: reciprocidad exigida → no exigida.");
    expect(lineas).toContain("Procesamiento: techo por miembro 8 → 16 cores.");
    expect(lineas).toContain("Procesamiento: proporción recíproca 0.5 → 1.");
    expect(lineas).toHaveLength(4);
  });
});
