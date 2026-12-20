export {
  crearHistorialAcciones,
  type TipoAccion,
  type AccionBase,
  type AccionReversible,
  type Accion,
  type EntradaHistorial,
  type AccionEntrada,
  type HistorialAcciones,
  type ConfigHistorial,
} from "./historial-acciones";

export {
  useHistorialAcciones,
  emitirAccionVentana,
  type ConfigHook,
  type UseHistorialAccionesRetorno,
} from "./use-historial-acciones";

export {
  type OpcionRadial,
  indicePorDedo,
  posicionOpcion,
  RADIO_MINIMO_SELECCION,
  RADIO_CORONA,
} from "./seleccion-radial";

export {
  registrarPilaActiva,
  activarPila,
  conectarHistorialOS,
  estadoDeshacer,
  deshacerGlobal,
  rehacerGlobal,
  suscribirDeshacer,
  avisarDeshacer,
  type PilaDeshacer,
  type EstadoDeshacer,
  type EstadoLado,
} from "./deshacer-activo";
