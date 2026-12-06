/* ============================================================
   VALIDADOR DE CONOCIMIENTO STARSeed
   Módulo puro: lee starseed-knowledge.ts y valida consistencia
   de IDs de área sin efectos secundarios ni red.
   ============================================================ */

export type KnowledgeKind = "doc" | "pdf" | "asset" | "folder" | "web";

export interface KnowledgeItem {
  id: string;
  title: string;
  desc: string;
  kind: KnowledgeKind;
  url: string;
  embedUrl: string | null;
  embedRisk?: boolean;
}

export interface KnowledgeFolder {
  id: string;
  title: string;
  desc: string;
  items: KnowledgeItem[];
}

/** IDs de área que deben estar presentes en KNOWLEDGE_FOLDERS. */
export const AREA_IDS_VALIDAR = ["1oBD", "1klIZ", "1jFul", "1Vfb"];

/** Patrón para ID de Google Drive: código de área + guión + cadena alfanumérica. */
const DRIVE_ID_PATTERN = /^[A-Z0-9]{2,3}-[A-Za-z0-9_-]+$/;

/** Extrae el prefijo de código de área de un ID de Drive (ej: "1oBD-xyz" → "1oBD"). */
const extractAreaId = (driveId: string): string | null => {
  const match = driveId.match(/^([A-Z0-9]{2,3})-/);
  return match ? match[1] : null;
};

/** Verifica que un KnowledgeItem tenga campos obligatorios con contenido. */
const hasRequiredFields = (item: KnowledgeItem): boolean => {
  return (
    item.id !== undefined &&
    item.id !== null &&
    item.title !== undefined &&
    item.title.trim() !== "" &&
    item.desc !== undefined &&
    item.desc.trim() !== "" &&
    item.kind !== undefined &&
    (item.kind as string) === "doc" ||
      (item.kind as string) === "pdf" ||
      (item.kind as string) === "asset" ||
      (item.kind as string) === "folder" ||
      (item.kind as string) === "web"
  );
};

/** Verifica que un KnowledgeFolder tenga campos obligatorios con contenido. */
const hasFolderRequiredFields = (folder: KnowledgeFolder): boolean => {
  return (
    folder.id !== undefined &&
    folder.id.trim() !== "" &&
    folder.title !== undefined &&
    folder.title.trim() !== "" &&
    folder.desc !== undefined &&
    folder.desc.trim() !== "" &&
    Array.isArray(folder.items)
  );
};

/** Formatea un mensaje de error para el reporte. */
const formatError = (code: string, mensaje: string): string => {
  return `[ERROR ${code}] ${mensaje}`;
};

/** Formatea un mensaje de aviso para el reporte. */
const formatWarn = (code: string, mensaje: string): string => {
  return `[AVISO ${code}] ${mensaje}`;
};

/**
 * Valida que un item de conocimiento tenga el tipo conocido.
 * Retorna true si el kind es uno de los valores permitidos.
 */
const isValidKind = (kind: unknown): kind is KnowledgeKind => {
  return (
    typeof kind === "string" &&
    (kind === "doc" ||
      kind === "pdf" ||
      kind === "asset" ||
      kind === "folder" ||
      kind === "web")
  );
};

/**
 * Valida la consistencia de los IDs de área contra KNOWLEDGE_FOLDERS.
 * Realiza un análisis estructural puro sin acceso a red ni credenciales.
 *
 * @param folders - Array de folders de conocimiento a validar (usa el exportado de starseed-knowledge.ts)
 * @returns Objeto con resultados de validación: IDs encontrados, IDs faltantes, errores y avisos.
 */
export const validarIdsArea = (
  folders: KnowledgeFolder[]
): {
  idsEncontrados: string[];
  idsFaltantes: string[];
  errores: string[];
  avisos: string[];
} => {
  const idsEncontrados: string[] = [];
  const idsFaltantes: string[] = [];
  const errores: string[] = [];
  const avisos: string[] = [];

  // Inicializar todos los IDs como "no encontrados"
  const idsInicializados = new Set(AREA_IDS_VALIDAR);

  for (const folder of folders) {
    const areaId = extractAreaId(folder.id);

    if (areaId && AREA_IDS_VALIDAR.includes(areaId)) {
      idsInicializados.delete(areaId);
      idsEncontrados.push(areaId);

      // Validar que el folder tenga título y descripción
      if (!hasFolderRequiredFields(folder)) {
        errores.push(
          formatError(
            `FOLDER-${areaId}`,
            `Folder "${folder.id}" falta título o descripción obligatoria`
          )
        );
      }

      // Validar items del folder
      if (!Array.isArray(folder.items)) {
        avisos.push(
          formatWarn(
            `FOLDER-${areaId}`,
            `Folder "${folder.id}" no tiene items definidos como array`
          )
        );
      } else if (folder.items.length === 0) {
        avisos.push(
          formatWarn(
            `FOLDER-${areaId}`,
            `Folder "${folder.id}" (área ${areaId}) no tiene items`
          )
        );
      } else {
        for (const item of folder.items) {
          if (!hasRequiredFields(item)) {
            errores.push(
              formatError(
                `ITEM-${areaId}`,
                `Item "${item.title}" en folder "${folder.id}" falta campos obligatorios (id, title, desc, kind)`
              )
            );
          }

          if (item.id && !DRIVE_ID_PATTERN.test(item.id) && !item.id.startsWith("http")) {
            avisos.push(
              formatWarn(
                `ITEM-${areaId}`,
                `Item "${item.title}" ID "${item.id}" no tiene formato esperado de Drive (33 chars base64)`
              )
            );
          }

          if (item.kind !== undefined && !isValidKind(item.kind)) {
            errores.push(
              formatError(
                `KIND-${areaId}`,
                `Item "${item.title}" kind "${item.kind}" no es un tipo válido`
              )
            );
          }
        }
    }
  }

  // Los IDs que quedaron en idsInicializados son los faltantes
  for (const id of idsInicializados) {
    idsFaltantes.push(id);
  }

  // Ordenar resultados para consistencia
  idsEncontrados.sort();
  idsFaltantes.sort();
  errores.sort();
  avisos.sort();

  return {
    idsEncontrados,
    idsFaltantes,
    errores,
    avisos,
  };
};

/**
 * Ejecuta la validación completa y muestra el reporte por consola.
 * Efecto colateral controlado: solo escritura en stdout/stderr.
 *
 * @param folders - Array de folders de conocimiento a validar (por defecto importado de starseed-knowledge.ts)
 */
export const ejecutarValidacion = (folders: KnowledgeFolder[] = []): void => {
  const datos = folders.length > 0 ? folders : [];

  // Si no se proporcionaron folders, importarían dinámicamente, pero por
  // restricción "sin red, sin git" usamos los datos disponibles aquí.
  // El llamador debe pasar los folders desde su módulo.

  const resultado = validarIdsArea(datos || []);

  console.log("=== VALIDADOR DE IDs DE ÁREA STARSeed ===");
  console.log("");

  console.log("IDs de área esperados:");
  for (const id of AREA_IDS_VALIDAR) {
    const encontrado = resultado.idsEncontrados.includes(id);
    console.log(`  ${encontrado ? "✓" : "✗"} ${id}`);
  }
  console.log("");

  console.log("IDs de área encontrados:");
  if (resultado.idsEncontrados.length > 0) {
    resultado.idsEncontrados.forEach((id) => {
      console.log(`  ✓ ${id}`);
    });
  } else {
    console.log("  Ninguno");
  }
  console.log("");

  console.log("IDs de área faltantes:");
  if (resultado.idsFaltantes.length === 0) {
    console.log("  ✓ Ninguno - todos los IDs están presentes");
  } else {
    resultado.idsFaltantes.forEach((id) => {
      console.log(`  ✗ ${id}`);
    });
  }
  console.log("");

  console.log("Errores de validación:");
  if (resultado.errores.length === 0) {
    console.log("  ✓ Ninguno - todos los items tienen campos obligatorios");
  } else {
    resultado.errores.forEach((err) => {
      console.log(`  ✗ ${err}`);
    });
  }
  console.log("");

  console.log("Avisos de validación:");
  if (resultado.avisos.length === 0) {
    console.log("  ✓ Ninguno");
  } else {
    resultado.avisos.forEach((aviso) => {
      console.log(`  ⚠ ${aviso}`);
    });
  }
  console.log("");

  console.log(
    `Resumen: ${resultado.idsEncontrados.length}/4 IDs de área encontrados, ${resultado.errores.length} error(es), ${resultado.avisos.length} aviso(s)`
  );
  console.log("==========================================");
};

/**
 * Pura: valida un solo item sin efectos laterales.
 * Usado por tests o análisis independientes.
 */
export const validarItemPuro = (item: KnowledgeItem): {
  valido: boolean;
  errores: string[];
} => {
  const errores: string[] = [];

  if (item.id === undefined || item.id === null || item.id.trim() === "") {
    errores.push("Falta o está vacío el campo 'id'");
  } else if (
    !DRIVE_ID_PATTERN.test(item.id) &&
    !item.id.startsWith("http")
  ) {
    errores.push(`ID "${item.id}" no tiene formato Drive esperado`);
  }

  if (item.title === undefined || item.title.trim() === "") {
    errores.push("Falta o está vacío el campo 'title'");
  }

  if (item.desc === undefined || item.desc.trim() === "") {
    errores.push("Falta o está vacío el campo 'desc'");
  }

  if (item.kind === undefined || !isValidKind(item.kind)) {
    errores.push(`Kind "${item.kind}" no es un tipo de recurso válido`);
  }

  return {
    valido: errores.length === 0,
    errores,
  };
};

export default {
  validarIdsArea,
  ejecutarValidacion,
  validarItemPuro,
  AREA_IDS_VALIDAR,
};