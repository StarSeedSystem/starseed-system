/**
 * Enjambre de datos (ENJ1110A · 2026-11-10): semillas, imanes, árbol de Merkle, sellado, almacén, protocolo,
 * planificador, política, espejos y sesión. Contrato: `architecture/enjambre-datos.md`.
 * NO está cableado a la app (eso es ENJ1110B): nada fuera de esta carpeta lo importa todavía.
 */
export * from "./util";
export * from "./arbol";
export * from "./firmas";
export * from "./url-segura";
export * from "./semilla";
export * from "./iman";
export * from "./sellado-contenido";
export * from "./almacen";
export * from "./canal";
export * from "./protocolo";
export * from "./planificador";
export { CLAVE_AJUSTES_ENJAMBRE, AJUSTES_ENJAMBRE_POR_DEFECTO, ContadorDia, EquidadGrupo, aceptarGuardar, decidirServir, interpretarAjustesEnjambre, rolAutomatico } from "./politica";
export type { AjustesEnjambre, CapacidadNeurona, EstadoNeurona, SolicitudServir } from "./politica";
export * from "./ajustes-guardados";
export * from "./espejo";
export * from "./enjambre";
export * from "./publico-permitido";
