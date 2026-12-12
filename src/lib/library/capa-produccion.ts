// (DIR1212Q) Sin «use server»: este módulo exporta tipos, constantes y funciones síncronas, y un archivo de
// Server Actions solo puede exportar funciones async: con la directiva, next build fallaba desde el 11-12
// («Server Actions must be async functions») y MetaGenesis no se podía reconstruir. El límite de servidor es la
// ruta /api/library/produccion.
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
