import { describe, it, expect } from "vitest";
import {
  TipoReglaComunidad,
  RecursoCompartido,
  PropuestaReglaComunidad,
  ReglaComunidad,
  EstadoReglaComunidad,
  VotacionReglaComunidad,
  crearPropuestaRegla,
  validarPropuestaRegla,
  calcularCuotaEfectiva,
  verificarReciprocidadNodo,
  aplicarReglaAlmacenamiento,
  aplicarReglaInternet,
  aplicarReglaProcesamiento,
  esReglaVigente,
  obtenerReglasVigentes,
  tipoRecursoLabel,
} from "../reglas-comunidad";

describe("reglas-comunidad — tipos y validación", () => {
  it("define tipos de regla válidos", () => {
    expect(TipoReglaComunidad.CUOTA_ALMACENAMIENTO).toBe("cuota-almacenamiento");
    expect(TipoReglaComunidad.CUOTA_INTERNET).toBe("cuota-internet");
    expect(TipoReglaComunidad.CUOTA_PROCESAMIENTO).toBe("cuota-procesamiento");
    expect(TipoReglaComunidad.RECIPROCIDAD).toBe("reciprocidad");
    expect(TipoReglaComunidad.DIVERSIDAD).toBe("diversidad");
    expect(TipoReglaComunidad.REPARACION).toBe("reparacion");
  });

  it("define recursos compartidos válidos", () => {
    expect(RecursoCompartido.ALMACENAMIENTO).toBe("almacenamiento");
    expect(RecursoCompartido.INTERNET).toBe("internet");
    expect(RecursoCompartido.PROCESAMIENTO).toBe("procesamiento");
  });

  it("etiqueta legible para cada recurso", () => {
    expect(tipoRecursoLabel(RecursoCompartido.ALMACENAMIENTO)).toBe("Almacenamiento");
    expect(tipoRecursoLabel(RecursoCompartido.INTERNET)).toBe("Internet compartido");
    expect(tipoRecursoLabel(RecursoCompartido.PROCESAMIENTO)).toBe("Procesamiento");
  });
});

describe("crearPropuestaRegla", () => {
  it("crea propuesta de cuota de almacenamiento con parámetros por defecto", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.5 },
    });

    expect(propuesta.comunidadSlug).toBe("mi-comunidad");
    expect(propuesta.autorId).toBe("user-123");
    expect(propuesta.tipo).toBe(TipoReglaComunidad.CUOTA_ALMACENAMIENTO);
    expect(propuesta.recurso).toBe(RecursoCompartido.ALMACENAMIENTO);
    expect(propuesta.parametros.cuotaBaseGb).toBe(10);
    expect(propuesta.parametros.factorReciprocidad).toBe(1.5);
    expect(propuesta.estado).toBe(EstadoReglaComunidad.BORRADOR);
    expect(propuesta.id).toBeDefined();
    expect(propuesta.fechaCreacion).toBeDefined();
  });

  it("crea propuesta de cuota de internet", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_INTERNET,
      recurso: RecursoCompartido.INTERNET,
      parametros: { anchoBandaBaseMbps: 50, factorReciprocidad: 2.0 },
    });

    expect(propuesta.recurso).toBe(RecursoCompartido.INTERNET);
    expect(propuesta.parametros.anchoBandaBaseMbps).toBe(50);
  });

  it("crea propuesta de cuota de procesamiento", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_PROCESAMIENTO,
      recurso: RecursoCompartido.PROCESAMIENTO,
      parametros: { nucleosBase: 4, factorReciprocidad: 1.0 },
    });

    expect(propuesta.recurso).toBe(RecursoCompartido.PROCESAMIENTO);
    expect(propuesta.parametros.nucleosBase).toBe(4);
  });

  it("crea propuesta de reciprocidad", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.RECIPROCIDAD,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { minimoContribucionPorcentaje: 50 },
    });

    expect(propuesta.tipo).toBe(TipoReglaComunidad.RECIPROCIDAD);
    expect(propuesta.parametros.minimoContribucionPorcentaje).toBe(50);
  });
});

describe("validarPropuestaRegla", () => {
  it("valida propuesta correcta de cuota almacenamiento", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.5 },
    });

    const resultado = validarPropuestaRegla(propuesta);
    expect(resultado.valida).toBe(true);
    expect(resultado.errores).toHaveLength(0);
  });

  it("rechaza propuesta sin comunidadSlug", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
    });

    const resultado = validarPropuestaRegla(propuesta);
    expect(resultado.valida).toBe(false);
    expect(resultado.errores.some((e) => e.includes("comunidadSlug"))).toBe(true);
  });

  it("rechaza propuesta sin autorId", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
    });

    const resultado = validarPropuestaRegla(propuesta);
    expect(resultado.valida).toBe(false);
    expect(resultado.errores.some((e) => e.includes("autorId"))).toBe(true);
  });

  it("rechaza cuota base negativa", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: -5 },
    });

    const resultado = validarPropuestaRegla(propuesta);
    expect(resultado.valida).toBe(false);
    expect(resultado.errores.some((e) => e.includes("cuotaBaseGb"))).toBe(true);
  });

  it("rechaza factor de reciprocidad negativo", () => {
    const propuesta = crearPropuestaRegla({
      comunidadSlug: "mi-comunidad",
      autorId: "user-123",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: -1 },
    });

    const resultado = validarPropuestaRegla(propuesta);
    expect(resultado.valida).toBe(false);
    expect(resultado.errores.some((e) => e.includes("factorReciprocidad"))).toBe(true);
  });
});

describe("calcularCuotaEfectiva", () => {
  it("calcula cuota base sin reciprocidad", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.0 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionGb: 0 });
    expect(cuota).toBe(10); // Solo la base
  });

  it("calcula cuota con factor de reciprocidad", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 2.0 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionGb: 5 });
    expect(cuota).toBe(20); // 10 + 5 * 2.0
  });

  it("aplica tope máximo si se especifica", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 2.0, cuotaMaximaGb: 25 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionGb: 20 });
    expect(cuota).toBe(25); // Tope en 25
  });

  it("calcula cuota de internet en Mbps", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_INTERNET,
      recurso: RecursoCompartido.INTERNET,
      parametros: { anchoBandaBaseMbps: 50, factorReciprocidad: 1.5 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionMbps: 20 });
    expect(cuota).toBe(80); // 50 + 20 * 1.5
  });

  it("calcula cuota de procesamiento en núcleos", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_PROCESAMIENTO,
      recurso: RecursoCompartido.PROCESAMIENTO,
      parametros: { nucleosBase: 4, factorReciprocidad: 1.0 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionNucleos: 8 });
    expect(cuota).toBe(12); // 4 + 8 * 1.0
  });

  it("devuelve 0 para regla no vigente", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.5 },
      estado: EstadoReglaComunidad.BORRADOR,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const cuota = calcularCuotaEfectiva(regla, { contribucionGb: 5 });
    expect(cuota).toBe(0);
  });
});

describe("verificarReciprocidadNodo", () => {
  it("aprueba nodo que cumple mínimo de contribución", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.RECIPROCIDAD,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { minimoContribucionPorcentaje: 50 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const resultado = verificarReciprocidadNodo(regla, { contribucionGb: 10, consumoGb: 5 });
    expect(resultado.cumple).toBe(true);
    expect(resultado.porcentaje).toBe(200); // 10/5 * 100
  });

  it("rechaza nodo que no cumple mínimo de contribución", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.RECIPROCIDAD,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { minimoContribucionPorcentaje: 50 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const resultado = verificarReciprocidadNodo(regla, { contribucionGb: 2, consumoGb: 10 });
    expect(resultado.cumple).toBe(false);
    expect(resultado.porcentaje).toBe(20); // 2/10 * 100
  });

  it("aprueba si consumo es cero (sin consumo no hay reciprocidad que verificar)", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.RECIPROCIDAD,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { minimoContribucionPorcentaje: 50 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const resultado = verificarReciprocidadNodo(regla, { contribucionGb: 0, consumoGb: 0 });
    expect(resultado.cumple).toBe(true);
    expect(resultado.porcentaje).toBe(100);
  });

  it("devuelve false para regla no vigente", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.RECIPROCIDAD,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { minimoContribucionPorcentaje: 50 },
      estado: EstadoReglaComunidad.BORRADOR,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    const resultado = verificarReciprocidadNodo(regla, { contribucionGb: 10, consumoGb: 5 });
    expect(resultado.cumple).toBe(false);
  });
});

describe("aplicarReglaAlmacenamiento", () => {
  it("calcula cuota efectiva de almacenamiento para un nodo", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
        recurso: RecursoCompartido.ALMACENAMIENTO,
        parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.5 },
        estado: EstadoReglaComunidad.VIGENTE,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const resultado = aplicarReglaAlmacenamiento(reglas, "mi-comunidad", { contribucionGb: 4 });
    expect(resultado.cuotaEfectivaGb).toBe(16); // 10 + 4 * 1.5
    expect(resultado.reglaAplicada).toBe("regla-1");
  });

  it("devuelve cuota 0 si no hay reglas vigentes", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
        recurso: RecursoCompartido.ALMACENAMIENTO,
        parametros: { cuotaBaseGb: 10, factorReciprocidad: 1.5 },
        estado: EstadoReglaComunidad.BORRADOR,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const resultado = aplicarReglaAlmacenamiento(reglas, "mi-comunidad", { contribucionGb: 4 });
    expect(resultado.cuotaEfectivaGb).toBe(0);
    expect(resultado.reglaAplicada).toBeNull();
  });
});

describe("aplicarReglaInternet", () => {
  it("calcula ancho de banda efectivo", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_INTERNET,
        recurso: RecursoCompartido.INTERNET,
        parametros: { anchoBandaBaseMbps: 50, factorReciprocidad: 2.0 },
        estado: EstadoReglaComunidad.VIGENTE,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const resultado = aplicarReglaInternet(reglas, "mi-comunidad", { contribucionMbps: 25 });
    expect(resultado.anchoBandaEfectivoMbps).toBe(100); // 50 + 25 * 2.0
  });
});

describe("aplicarReglaProcesamiento", () => {
  it("calcula núcleos efectivos", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_PROCESAMIENTO,
        recurso: RecursoCompartido.PROCESAMIENTO,
        parametros: { nucleosBase: 4, factorReciprocidad: 1.0 },
        estado: EstadoReglaComunidad.VIGENTE,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const resultado = aplicarReglaProcesamiento(reglas, "mi-comunidad", { contribucionNucleos: 8 });
    expect(resultado.nucleosEfectivos).toBe(12); // 4 + 8 * 1.0
  });
});

describe("esReglaVigente", () => {
  it("devuelve true para regla en estado VIGENTE", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
      estado: EstadoReglaComunidad.VIGENTE,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    expect(esReglaVigente(regla)).toBe(true);
  });

  it("devuelve false para regla en BORRADOR", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
      estado: EstadoReglaComunidad.BORRADOR,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    expect(esReglaVigente(regla)).toBe(false);
  });

  it("devuelve false para regla EXPIRADA", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
      estado: EstadoReglaComunidad.EXPIRADA,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    expect(esReglaVigente(regla)).toBe(false);
  });

  it("devuelve false para regla REVOCADA", () => {
    const regla: ReglaComunidad = {
      id: "regla-1",
      comunidadSlug: "mi-comunidad",
      tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
      recurso: RecursoCompartido.ALMACENAMIENTO,
      parametros: { cuotaBaseGb: 10 },
      estado: EstadoReglaComunidad.REVOCADA,
      fechaCreacion: new Date().toISOString(),
      fechaVigencia: new Date().toISOString(),
    };

    expect(esReglaVigente(regla)).toBe(false);
  });
});

describe("obtenerReglasVigentes", () => {
  it("filtra solo reglas vigentes de una comunidad", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
        recurso: RecursoCompartido.ALMACENAMIENTO,
        parametros: { cuotaBaseGb: 10 },
        estado: EstadoReglaComunidad.VIGENTE,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
      {
        id: "regla-2",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_INTERNET,
        recurso: RecursoCompartido.INTERNET,
        parametros: { anchoBandaBaseMbps: 50 },
        estado: EstadoReglaComunidad.BORRADOR,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
      {
        id: "regla-3",
        comunidadSlug: "otra-comunidad",
        tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
        recurso: RecursoCompartido.ALMACENAMIENTO,
        parametros: { cuotaBaseGb: 20 },
        estado: EstadoReglaComunidad.VIGENTE,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const vigentes = obtenerReglasVigentes(reglas, "mi-comunidad");
    expect(vigentes).toHaveLength(1);
    expect(vigentes[0].id).toBe("regla-1");
  });

  it("devuelve array vacío si no hay reglas vigentes", () => {
    const reglas: ReglaComunidad[] = [
      {
        id: "regla-1",
        comunidadSlug: "mi-comunidad",
        tipo: TipoReglaComunidad.CUOTA_ALMACENAMIENTO,
        recurso: RecursoCompartido.ALMACENAMIENTO,
        parametros: { cuotaBaseGb: 10 },
        estado: EstadoReglaComunidad.BORRADOR,
        fechaCreacion: new Date().toISOString(),
        fechaVigencia: new Date().toISOString(),
      },
    ];

    const vigentes = obtenerReglasVigentes(reglas, "mi-comunidad");
    expect(vigentes).toHaveLength(0);
  });
});

describe("Votación de reglas", () => {
  it("crea estructura de votación válida", () => {
    const votacion: VotacionReglaComunidad = {
      propuestaId: "prop-123",
      comunidadSlug: "mi-comunidad",
      opciones: [
        { id: "si", label: "Sí", votos: 5 },
        { id: "no", label: "No", votos: 2 },
        { id: "abstencion", label: "Abstención", votos: 1 },
      ],
      umbralAprobacion: 50,
      quorumMinimo: 3,
      estado: "abierta",
      fechaInicio: new Date().toISOString(),
      fechaFin: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };

    expect(votacion.propuestaId).toBe("prop-123");
    expect(votacion.opciones).toHaveLength(3);
    expect(votacion.umbralAprobacion).toBe(50);
  });
});