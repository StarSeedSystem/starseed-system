"use server";

// Capa «Producción StarSeed»: listado de carpetas y lectura de archivos por
// ruta dentro de la capa, sin salir de ella (rechaza «..» y rutas absolutas).
// Implementación en @/lib/library/capas-personales; se re-exporta aquí para
// mantener estable la ruta de la API (api/library/produccion).

export type {
  CapaProduccionItemType,
  CapaProduccionItem,
  CapaProduccionContenido,
  ArchivoCapaProduccion,
} from "./capas-personales";

export {
  validarRutaSegura,
  listarCarpetaCapa,
  leerArchivoCapa,
  tieneEspejoDrive,
  construirEnlaceDrive,
} from "./capas-personales";
