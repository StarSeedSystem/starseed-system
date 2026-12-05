import { describe, it, expect } from "vitest";
import {
  tokenizar,
  crearIndiceBm25,
  UMBRAL_PROGRESIVO,
  PERFILES_MEDIO,
  METAHERRAMIENTAS,
  envolverProgresivo,
} from "../descubrimiento-progresivo";
import type { HerramientaMcp } from "../protocolo";

function herramientaFalsa(nombre: string, descripcion: string, esquema?: Record<string, unknown>): HerramientaMcp {
  return {
    nombre,
    descripcion,
    esquema: esquema ?? { type: "object" },
    ejecutar: async () => ({ contenido: [{ tipo: "texto", texto: `ok:${nombre}` }] }),
  };
}

const herramientas20Falsas: HerramientaMcp[] = [
  herramientaFalsa("tareas_listar", "Lista las tareas del sistema"),
  herramientaFalsa("estado", "Obtiene el estado actual del sistema"),
  herramientaFalsa("usuario_perfil", "Obtiene el perfil del usuario autenticado"),
  herramientaFalsa("usuario_buscar", "Busca usuarios en el sistema"),
  herramientaFalsa("notas_listar", "Lista todas las notas personales"),
  herramientaFalsa("notas_crear", "Crea una nueva nota en la base de datos"),
  herramientaFalsa("notas_eliminar", "Elimina una nota existente del sistema"),
  herramientaFalsa("configuracion_obtener", "Lee un valor de configuración específico"),
  herramientaFalsa("configuracion_guardar", "Guarda un valor en la configuración del sistema"),
  herramientaFalsa("archivos_subir", "Sube un archivo al almacenamiento en la nube"),
  herramientaFalsa("archivos_descargar", "Descarga un archivo desde el servidor remoto"),
  herramientaFalsa("colas_tareas", "Maneja la cola de tareas pendientes y completadas"),
  herramientaFalsa("colas_crear", "Crea una nueva tarea en la cola del sistema"),
  herramientaFalsa("colas_eliminar", "Elimina una tarea de la cola de trabajo"),
  herramientaFalsa("memoria_guardar", "Almacena información en el sistema de memoria"),
  herramientaFalsa("memoria_recuperar", "Recupera información almacenada previamente"),
  herramientaFalsa("busqueda_global", "Realiza una búsqueda en todo el sistema"),
  herramientaFalsa("busqueda_documentos", "Busca documentos por palabras clave específicas"),
  herramientaFalsa("busqueda_usuarios", "Encuentra usuarios según criterios de búsqueda avanzados"),
  herramientaFalsa("analytics_obtener", "Obtiene métricas y estadísticas del sistema"),
];

const herramientasConDescripcionesLargas: HerramientaMcp[] = [
  herramientaFalsa("herramienta_larga_1", "Esta es una descripción muy larga de la primera herramienta que excede el límite de caracteres permitidos para el modelo pequeño y debería ser recortada"),
  herramientaFalsa("herramienta_larga_2", "Otra descripción extremadamente larga de la segunda herramienta que también debe ser recortada cuando se usa el perfil de modelo pequeño"),
  herramientaFalsa("herramienta_larga_3", "Descripción muy larga de la tercera herramienta con muchos caracteres para probar el truncamiento del perfil modelo-pequeno"),
  herramientaFalsa("herramienta_larga_4", "Una cuarta herramienta con una descripción que es claramente más larga de lo que el modelo pequeño debería mostrar en su salida"),
  herramientaFalsa("herramienta_larga_5", "Quinta herramienta con descripción larguísima que definitivamente sobrepasa los 80 caracteres del modelo pequeño"),
  herramientaFalsa("herramienta_larga_6", "Sexta herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_7", "Séptima herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_8", "Octava herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_9", "Novena herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_10", "Decima herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_11", "Undécima herramienta con descripcion muy larga para completar el conjunto de herramientas sobre el umbral progresivo"),
  herramientaFalsa("herramienta_larga_12", "Duodécima herramienta con descripcion muy larga, exactly at the threshold"),
  herramientaFalsa("herramienta_larga_13", "Herra herramienta larga número trece para estar firmemente sobre el umbral progresivo de 12"),
  herramientaFalsa("herramienta_larga_14", "Herra herramienta larga número catorce para estar firmemente sobre el umbral progresivo de 12"),
  herramientaFalsa("herramienta_larga_15", "Herra herramienta larga número quince para estar firmemente sobre el umbral progresivo de 12"),
];

const herramientasDe20: HerramientaMcp[] = [
  herramientaFalsa("herramienta_1", "Herramienta número uno"),
  herramientaFalsa("herramienta_2", "Herramienta número dos"),
  herramientaFalsa("herramienta_3", "Herramienta número tres"),
  herramientaFalsa("herramienta_4", "Herramienta número cuatro"),
  herramientaFalsa("herramienta_5", "Herramienta número cinco"),
  herramientaFalsa("herramienta_6", "Herramienta número seis"),
  herramientaFalsa("herramienta_7", "Herramienta número siete"),
  herramientaFalsa("herramienta_8", "Herramienta número ocho"),
  herramientaFalsa("herramienta_9", "Herramienta número nueve"),
  herramientaFalsa("herramienta_10", "Herramienta número diez"),
  herramientaFalsa("herramienta_11", "Herramienta número once"),
  herramientaFalsa("herramienta_12", "Herramienta número doce"),
  herramientaFalsa("herramienta_13", "Herramienta número trece"),
  herramientaFalsa("herramienta_14", "Herramienta número catorce"),
  herramientaFalsa("herramienta_15", "Herramienta número quince"),
  herramientaFalsa("herramienta_16", "Herramienta número dieciséis"),
  herramientaFalsa("herramienta_17", "Herramienta número diecisiete"),
  herramientaFalsa("herramienta_18", "Herramienta número dieciocho"),
  herramientaFalsa("herramienta_19", "Herramienta número diecinueve"),
  herramientaFalsa("herramienta_20", "Herramienta número veinte"),
];

describe("tokenizar", () => {
  it("separa camelCase ANTES de pasar a minúsculas", () => {
    expect(tokenizar("tareasListar")).toEqual(["tareas", "listar"]);
    expect(tokenizar("misHerramientas")).toEqual(["mis", "herramientas"]);
  });

  it("separa PascalCase antes de minúsculas", () => {
    expect(tokenizar("TareasListar")).toEqual(["tareas", "listar"]);
  });

  it("quita tildes (NFD)", () => {
    expect(tokenizar("cañón")).toEqual(["canon"]);
    expect(tokenizar("español")).toEqual(["espanol"]);
    expect(tokenizar("año")).toEqual(["ano"]);
    expect(tokenizar("correción")).toEqual(["correcion"]);
    expect(tokenizar("niño")).toEqual(["nino"]);
  });

  it("parte por todo lo que no sea [a-z0-9] (incluye guion bajo, punto y espacio)", () => {
    expect(tokenizar("tareas_listar")).toEqual(["tareas", "listar"]);
    expect(tokenizar("tareas-listar")).toEqual(["tareas", "listar"]);
    expect(tokenizar("tareas.listar")).toEqual(["tareas", "listar"]);
    expect(tokenizar("tareas listar")).toEqual(["tareas", "listar"]);
  });

  it("descarta tokens de 1 carácter", () => {
    expect(tokenizar("a")).toEqual([]);
    expect(tokenizar("ab")).toEqual(["ab"]);
  });

  it("descarta palabras vacías (español e inglés)", () => {
    expect(tokenizar("de la tareas")).toEqual(["tareas"]);
    expect(tokenizar("the a tareas")).toEqual(["tareas"]);
    expect(tokenizar("y en for and")).toEqual([]);
  });

  it("separa camelCase de varias palabras", () => {
    expect(tokenizar("crearTareaPrioritaria")).toEqual(["crear", "tarea", "prioritaria"]);
  });

  it("convierte a minúsculas (incluye mayúsculas completas)", () => {
    expect(tokenizar("Tareas Listar")).toEqual(["tareas", "listar"]);
    expect(tokenizar("TAREAS LISTAR")).toEqual(["tareas", "listar"]);
  });

  it("al quitar la tilde puede quedar una palabra vacía y se descarta", () => {
    expect(tokenizar("tarea_ún")).toEqual(["tarea"]);
  });

  it("separa camelCase", () => {
    expect(tokenizar("tareasListar")).toEqual(["tareas", "listar"]);
  });

  it("convierte a minúsculas", () => {
    expect(tokenizar("TAREAS_LISTAR")).toEqual(["tareas", "listar"]);
  });

  it("incluye palabras vacías en inglés", () => {
    expect(tokenizar("the task list")).toEqual(["task", "list"]);
  });
});

describe("crearIndiceBm25", () => {
  it("consulta vacía devuelve []", () => {
    const indice = crearIndiceBm25([]);
    expect(indice.buscar("", 10)).toEqual([]);
  });

  it("consulta vacía con documentos también devuelve []", () => {
    const indice = crearIndiceBm25([{ id: "1", texto: "tareas_listar" }]);
    expect(indice.buscar("", 10)).toEqual([]);
  });

  it("solo se devuelven los documentos con puntuación > 0", () => {
    const indice = crearIndiceBm25([
      { id: "1", texto: "tareas" },
      { id: "2", texto: "otro" },
    ]);
    const resultados = indice.buscar("tareas", 10);
    expect(resultados).toHaveLength(1);
    expect(resultados[0].id).toBe("1");
  });

  it("varios documentos coinciden y el empate se resuelve por id ascendente", () => {
    const indice = crearIndiceBm25([
      { id: "1", texto: "tareas por hacer" },
      { id: "2", texto: "listar tareas pendientes" },
      { id: "3", texto: "estado del sistema" },
    ]);
    const resultados = indice.buscar("tareas", 10);
    expect(resultados).toHaveLength(2);
    expect(resultados[0].id).toBe("1");
    expect(resultados[1].id).toBe("2");
  });

  it("'tareas_listar' devuelve resultados con puntuación", () => {
    const docs = [
      { id: "tareas_listar", texto: "Lista las tareas del sistema" },
      { id: "estado", texto: "Obtiene el estado actual" },
      { id: "otro", texto: "algo diferente" },
    ];
    const indice = crearIndiceBm25(docs);
    const resultados = indice.buscar("tareas listar", 5);
    expect(resultados.length).toBeGreaterThanOrEqual(1);
    expect(resultados[0].puntuacion).toBeGreaterThan(0);
  });

  it("empate estable por id (ascendente)", () => {
    const docsEmpate = [
      { id: "b", texto: "alpha beta" },
      { id: "a", texto: "alpha beta" },
    ];
    const indice = crearIndiceBm25(docsEmpate);
    const resultados = indice.buscar("alpha", 10);
    expect(resultados[0].id).toBe("a");
    expect(resultados[1].id).toBe("b");
  });

  it("empate se resuelve por id ascendente (alpha, beta, zeta)", () => {
    const docsEmpate = [
      { id: "zeta", texto: "aaa bbb ccc" },
      { id: "alpha", texto: "aaa bbb ccc" },
      { id: "beta", texto: "aaa bbb ccc" },
    ];
    const indice = crearIndiceBm25(docsEmpate);
    const resultados = indice.buscar("aaa", 10);
    expect(resultados[0].id).toBe("alpha");
    expect(resultados[1].id).toBe("beta");
    expect(resultados[2].id).toBe("zeta");
  });

  it("con 20 herramientas falsas, 'listar tareas' devuelve tareas_listar primero", () => {
    const indices: { id: string; texto: string }[] = herramientas20Falsas.map((h) => ({
      id: h.nombre,
      texto: `${h.nombre} ${h.descripcion}`,
    }));
    const indice = crearIndiceBm25(indices);
    const resultados = indice.buscar("listar tareas", 5);
    expect(resultados.length).toBeGreaterThanOrEqual(1);
    expect(resultados[0].id).toBe("tareas_listar");
    expect(resultados[0].puntuacion).toBeGreaterThan(0);
  });

  it("consulta sin coincidencias devuelve [] (solo puntuación > 0)", () => {
    const indice = crearIndiceBm25([
      { id: "1", texto: "tareas" },
      { id: "2", texto: "otro" },
    ]);
    const resultados = indice.buscar("xyzxyzxyz", 10);
    expect(resultados).toEqual([]);
  });
});

describe("constantes del módulo", () => {
  it("UMBRAL_PROGRESIVO tiene valor 12", () => {
    expect(UMBRAL_PROGRESIVO).toBe(12);
  });

  it("perfiles: pequeño mediano grande", () => {
    expect(PERFILES_MEDIO["modelo-pequeno"]).toEqual({
      maxResultados: 3,
      maxDescripcion: 80,
      conEsquema: false,
    });
    expect(PERFILES_MEDIO["modelo-mediano"]).toEqual({
      maxResultados: 5,
      maxDescripcion: 160,
      conEsquema: false,
    });
    expect(PERFILES_MEDIO["modelo-grande"]).toEqual({
      maxResultados: 8,
      maxDescripcion: 400,
      conEsquema: true,
    });
  });

  it("contiene exactamente las tres metaherramientas", () => {
    expect(METAHERRAMIENTAS).toEqual([
      "descubrir_herramientas",
      "detalle_herramienta",
      "ejecutar_herramienta",
    ]);
  });
});

describe("envolverProgresivo · umbral", () => {
  it("≤ umbral devuelve las mismas herramientas sin metaherramientas", () => {
    const originales = [
      herramientaFalsa("a", "A"),
      herramientaFalsa("b", "B"),
      herramientaFalsa("c", "C"),
    ];
    const resultado = envolverProgresivo(originales);
    expect(resultado).toHaveLength(3);
    expect(resultado).toBe(originales);
    const nombres = resultado.map((h) => h.nombre);
    expect(nombres).toEqual(["a", "b", "c"]);
    expect(nombres).not.toContain("descubrir_herramientas");
  });

  it("> umbral devuelve exactamente las tres metaherramientas", () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    expect(resultado).toHaveLength(3);
    const nombres = resultado.map((h) => h.nombre);
    expect(nombres).toEqual([
      "descubrir_herramientas",
      "detalle_herramienta",
      "ejecutar_herramienta",
    ]);
  });

  it("permite personalizar el umbral", () => {
    const pocasHerramientas = [herramientaFalsa("a", "A"), herramientaFalsa("b", "B")];
    const resultado = envolverProgresivo(pocasHerramientas, { umbral: 5 });
    expect(resultado).toHaveLength(2);
  });

  it("permite especificar umbral personalizado mayor que el contador (20 con 10 herramientas → 10 herramientas)", () => {
    const herramientas10 = herramientas20Falsas.slice(0, 10);
    const resultado = envolverProgresivo(herramientas10, { umbral: 20 });
    expect(resultado).toHaveLength(10);
  });

  it("permitida filtra herramientas, y si resultado filtrado > umbral, devuelve metaherramientas", () => {
    const resultado = envolverProgresivo(herramientas20Falsas, {
      permitida: (h) => h.nombre !== "tareas_listar" && h.nombre !== "estado",
    });
    const nombres = resultado.map((h) => h.nombre);
    expect(resultado).toHaveLength(3);
    expect(nombres).toEqual([
      "descubrir_herramientas",
      "detalle_herramienta",
      "ejecutar_herramienta",
    ]);
  });

  it("cuando todo es filtrado, devuelve vacío", () => {
    const permitida = (h: HerramientaMcp) => false;
    const resultado = envolverProgresivo(herramientas20Falsas, { permitida, umbral: 10 });
    expect(resultado).toHaveLength(0);
  });
});

describe("envolverProgresivo · metaherramientas", () => {
  it("descubrir con perfil pequeño da como mucho 3 resultados, sin esquema y con descripción corta", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas, { medio: "modelo-pequeno" });
    expect(resultado).toHaveLength(3);
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    expect(descubrir).toBeDefined();
    const resultadoJson = await descubrir!.ejecutar({ consulta: "tareas lista" });
    const parsed = JSON.parse(resultadoJson.contenido[0].texto);
    expect(parsed.resultados.length).toBeGreaterThan(0);
    expect(parsed.resultados.length).toBeLessThanOrEqual(3);
    for (const ficha of parsed.resultados) {
      expect(ficha).toHaveProperty("nombre");
      expect(typeof ficha.descripcion).toBe("string");
      expect(ficha.descripcion.length).toBeLessThanOrEqual(80);
      expect(ficha).not.toHaveProperty("esquema");
    }
  });

  it("un límite pedido mayor que maxResultados se recorta al perfil pequeño (3)", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas, { medio: "modelo-pequeno" });
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const r = await descubrir!.ejecutar({ consulta: "tareas lista", limite: 50 });
    const parsed = JSON.parse(r.contenido[0].texto);
    expect(parsed.resultados).toHaveLength(3);
  });

  it("descubrir con perfil grande incluye esquema", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas, { medio: "modelo-grande" });
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const resultadoJson = await descubrir!.ejecutar({ consulta: "tareas" });
    const parsed = JSON.parse(resultadoJson.contenido[0].texto);
    expect(parsed.resultados[0]).toHaveProperty("esquema");
  });

  it("descubrir se limita por maxResultados del perfil mediano (5)", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const r = await descubrir!.ejecutar({ consulta: "sistema" });
    const parsed = JSON.parse(r.contenido[0].texto);
    expect(parsed.resultados.length).toBe(5);
  });

  it("cuando no hay resultados, incluye sugerencia", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const r = await descubrir!.ejecutar({ consulta: "zzzqqq" });
    const parsed = JSON.parse(r.contenido[0].texto);
    expect(parsed.resultados).toHaveLength(0);
    expect(parsed.sugerencia).toBeDefined();
  });

  it("descubrir devuelve JSON con resultados y total", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const r = await descubrir!.ejecutar({ consulta: "tareas" });
    const parsed = JSON.parse(r.contenido[0].texto);
    expect(parsed).toHaveProperty("resultados");
    expect(parsed).toHaveProperty("total");
    expect(parsed.resultados.length).toBeGreaterThan(0);
  });

  it("detalle devuelve JSON completo de la herramienta", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const detalle = resultado.find((h) => h.nombre === "detalle_herramienta");
    const r = await detalle!.ejecutar({ nombre: "tareas_listar" });
    const parsed = JSON.parse(r.contenido[0].texto);
    expect(parsed).toHaveProperty("nombre", "tareas_listar");
    expect(parsed).toHaveProperty("descripcion");
    expect(parsed).toHaveProperty("esquema");
  });

  it("detalle devuelve error si la herramienta no existe", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const detalle = resultado.find((h) => h.nombre === "detalle_herramienta");
    const r = await detalle!.ejecutar({ nombre: "herramienta_inexistente" });
    expect(r.esError).toBe(true);
    expect(r.contenido[0].texto).toContain("Herramienta desconocida o no permitida");
  });

  it("ejecutar no puede llamar a una metaherramienta", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const ejecutar = resultado.find((h) => h.nombre === "ejecutar_herramienta");
    const r = await ejecutar!.ejecutar({ nombre: "descubrir_herramientas", argumentos: {} });
    expect(r.contenido[0].texto).toContain("Herramienta desconocida o no permitida");
  });

  it("ejecutar no puede llamar a una herramienta desconocida", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const ejecutar = resultado.find((h) => h.nombre === "ejecutar_herramienta");
    const r = await ejecutar!.ejecutar({ nombre: "herramienta_inexistente", argumentos: {} });
    expect(r.contenido[0].texto).toContain("Herramienta desconocida o no permitida");
  });

  it("ejecuta correctamente una herramienta visible", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);
    const ejecutar = resultado.find((h) => h.nombre === "ejecutar_herramienta");
    const r = await ejecutar!.ejecutar({ nombre: "tareas_listar", argumentos: {} });
    expect(r.contenido[0].texto).toBe("ok:tareas_listar");
    expect(r.esError).toBeUndefined();
  });

  it("una herramienta que lanza devuelve error sin pila", async () => {
    const herramientas: HerramientaMcp[] = [...herramientas20Falsas];
    herramientas[0] = {
      nombre: "que_lanza",
      descripcion: "Explota",
      esquema: {},
      ejecutar: async () => {
        throw new Error("explosión interna");
      },
    };
    const resultado = envolverProgresivo(herramientas);
    const ejecutar = resultado.find((h) => h.nombre === "ejecutar_herramienta");
    const r = await ejecutar!.ejecutar({ nombre: "que_lanza", argumentos: {} });
    expect(r.esError).toBe(true);
    expect(r.contenido[0].texto).toBe("La herramienta falló.");
    expect(r.contenido[0].texto).not.toContain("explosión interna");
  });

  it("el ctx llega a la herramienta cuando hay > umbral", async () => {
    const conCtx = [...herramientas20Falsas];
    conCtx[0] = {
      nombre: "con_ctx",
      descripcion: "Con contexto",
      esquema: {},
      ejecutar: async (_args: Record<string, unknown>, ctx?: unknown) => {
        const c = ctx as { testCtx?: string } | undefined;
        return {
          contenido: [{ tipo: "texto", texto: c?.testCtx ?? "sin ctx" }],
        };
      },
    };
    const r = envolverProgresivo(conCtx);
    const ejecutar = r.find((h) => h.nombre === "ejecutar_herramienta");
    const jsonResult = await ejecutar!.ejecutar(
      { nombre: "con_ctx", argumentos: {} },
      { testCtx: "valor" } as { testCtx: string },
    );
    expect(jsonResult.contenido[0].texto).toBe("valor");
  });
});

describe("envolverProgresivo · el filtro permitida", () => {
  const herramientasFalsas: HerramientaMcp[] = [
    herramientaFalsa("tareas_listar", "Lista las tareas por hacer."),
    herramientaFalsa("tareas_crear", "Crea una tarea nueva."),
    herramientaFalsa("tareas_marcar", "Marca una tarea como hecha."),
    herramientaFalsa("notas_buscar", "Busca en tus notas."),
    herramientaFalsa("estado_resumen", "Resumen del estado del sistema."),
  ];
  const permitida = (h: HerramientaMcp) => h.nombre !== "tareas_crear";
  const primerTexto = (r: Awaited<ReturnType<HerramientaMcp["ejecutar"]>>): string =>
    r.contenido[0]?.texto ?? "";

  it("quitada una herramienta y sin cruzar el umbral, se devuelve el filtrado tal cual", () => {
    const resultado = envolverProgresivo(herramientasFalsas, { permitida, umbral: 10 });
    expect(resultado).toHaveLength(4);
    expect(resultado.map((h) => h.nombre)).not.toContain("tareas_crear");
  });

  it("con el umbral cruzado, la herramienta filtrada no aparece en descubrir", async () => {
    const resultado = envolverProgresivo(herramientasFalsas, { permitida, umbral: 3 });
    const descubrir = resultado.find((h) => h.nombre === "descubrir_herramientas");
    const r = await descubrir!.ejecutar({ consulta: "tareas crear", limite: 10 });
    const parsed = JSON.parse(primerTexto(r));
    const nombres = parsed.resultados.map((f: { nombre: string }) => f.nombre);
    expect(nombres).not.toContain("tareas_crear");
    expect(nombres).toContain("tareas_listar");
  });

  it("con el umbral cruzado, la herramienta filtrada es desconocida en detalle", async () => {
    const resultado = envolverProgresivo(herramientasFalsas, { permitida, umbral: 3 });
    const detalle = resultado.find((h) => h.nombre === "detalle_herramienta");
    expect(primerTexto(await detalle!.ejecutar({ nombre: "tareas_crear" }))).toContain("desconocida");
  });

  it("con el umbral cruzado, la herramienta filtrada es desconocida en ejecutar", async () => {
    const resultado = envolverProgresivo(herramientasFalsas, { permitida, umbral: 3 });
    const ejecutar = resultado.find((h) => h.nombre === "ejecutar_herramienta");
    expect(primerTexto(await ejecutar!.ejecutar({ nombre: "tareas_crear" }))).toContain("desconocida");
  });

  it("el perfil pequeño da como mucho 3 resultados", async () => {
    const resultado = envolverProgresivo(herramientasConDescripcionesLargas, { medio: "modelo-pequeno" });

    const res = await resultado[0].ejecutar({ consulta: "herramienta" });
    const data = JSON.parse(res.contenido[0].texto);
    expect(data.resultados).toHaveLength(3);
  });

  it("descripciones están recortadas según el perfil pequeño", async () => {
    const resultado = envolverProgresivo(herramientasConDescripcionesLargas, { medio: "modelo-pequeno" });

    const res = await resultado[0].ejecutar({ consulta: "herramienta" });
    const data = JSON.parse(res.contenido[0].texto);

    for (const item of data.resultados) {
      expect(item.descripcion.length).toBeLessThanOrEqual(PERFILES_MEDIO["modelo-pequeno"].maxDescripcion);
    }
  });

  it("el perfil pequeño no incluye esquema", async () => {
    const resultado = envolverProgresivo(herramientasConDescripcionesLargas, { medio: "modelo-pequeno" });

    const res = await resultado[0].ejecutar({ consulta: "herramienta" });
    const data = JSON.parse(res.contenido[0].texto);

    for (const item of data.resultados) {
      expect(item.esquema).toBeUndefined();
    }
  });

  it("devuelve detalles completos de una herramienta visible", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);

    const res = await resultado[1].ejecutar({ nombre: "estado" });
    const data = JSON.parse(res.contenido[0].texto);

    expect(data.nombre).toBe("estado");
    expect(data.descripcion).toBe("Obtiene el estado actual del sistema");
    expect(data.esquema).toEqual({ type: "object" });
  });

  it("no existe en el índice → esError con el texto correcto", async () => {
    const resultado = envolverProgresivo(herramientas20Falsas);

    const res = await resultado[1].ejecutar({ nombre: "inexistente" });
    expect(res.esError).toBe(true);
    expect(res.contenido[0].texto).toContain("Herramienta desconocida o no permitida");
  });
});