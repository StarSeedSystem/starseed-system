/**
 * internet-gratuito/emitir — «Emitir el Wi-Fi gratis» desde la app de un nodo Linux (INT1222-V). PURO.
 * Mide y cambia `native/src-tauri/src/wifi_gratis.rs`; aquí solo se traduce a lo que ve la persona.
 */

export interface EstadoEmitir {
  /** Puesto en este nodo: emite, o emitirá en cuanto pueda. */
  activo: boolean;
  antena: boolean;
  detalle: DetalleEmitir | null;
}

export interface DetalleEmitir {
  faltan: string[];
  bluetooth: boolean;
  telefono: string | null;
  usaTelefono: boolean;
  alDia: boolean;
  puede: boolean;
  motivo: string;
  sirveTelefono: boolean;
}

/** `null` = este sistema no deja a una app abrir un Wi-Fi sin clave, o la app es anterior. */
export function normalizarEmitir(crudo: unknown): EstadoEmitir | null {
  const e = crudo as Record<string, unknown> | null | undefined;
  if (!e || typeof e !== "object" || typeof e.activo !== "boolean") return null;
  const d = e.detalle as Record<string, unknown> | null | undefined;
  return {
    activo: e.activo,
    antena: e.antena === true,
    detalle:
      d && typeof d === "object"
        ? {
            faltan: Array.isArray(d.faltan) ? d.faltan.filter((x): x is string => typeof x === "string") : [],
            bluetooth: d.bluetooth === true,
            telefono: typeof d.telefono === "string" && d.telefono ? d.telefono : null,
            usaTelefono: d.usa_telefono === true,
            alDia: d.al_dia === true,
            puede: typeof d.modo === "string" && !["", "esperar", "datos"].includes(d.modo),
            motivo: typeof d.motivo === "string" ? d.motivo : "",
            sirveTelefono: d.sirve_telefono === true,
          }
        : null,
  };
}

/** El teléfono que se le da al guion: solo si el nodo lo necesita o ya lo usaba. */
export const telefonoPara = (d: DetalleEmitir | null): string | undefined =>
  (d && (d.sirveTelefono || d.usaTelefono) && d.telefono) || undefined;

export interface VistaEmitir {
  resumen: string;
  pasos: string[];
  /** Ofrecer «Vincular un teléfono». */
  vincular: boolean;
  /** Lo instalado en el nodo es de una versión anterior. */
  actualizar: boolean;
}

const TELEFONO_CERCA = "Deja el teléfono a uno o dos metros, en el Wi-Fi de casa y con «Anclaje de Bluetooth» encendido. Por Bluetooth pasa poco internet: sirve para mensajes y páginas ligeras.";

export function vistaEmitir(e: EstadoEmitir): VistaEmitir {
  const d = e.detalle;
  const estado = !e.activo
    ? "Este nodo puede ofrecer un Wi-Fi sin clave, «StarSeed Internet Libre». La velocidad se reparte entre todos y lo tuyo va primero."
    : d && !d.puede
      ? "Encendido, a la espera."
      : "Encendido. Cualquier aparato puede entrar en «StarSeed Internet Libre».";
  const pasos: string[] = [];
  // El motivo del guion habla de sus opciones de terminal solo en un caso: un teléfono con cable USB.
  if (d?.motivo) pasos.push(d.motivo.includes("--") ? "El internet llega por un teléfono con cable USB. Así no se comparte, para no gastar sus datos móviles." : d.motivo);
  if (d?.telefono && (d.sirveTelefono || d.usaTelefono)) pasos.push(TELEFONO_CERCA);
  else if (d?.sirveTelefono && d.bluetooth) pasos.push("Sin cable ni antena, también puede pasarle el Wi-Fi de casa un teléfono por Bluetooth.");
  if (!e.activo && d?.faltan.length) pasos.push(`Al encenderlo se instala lo que falta: ${d.faltan.join(", ")}.`);
  return { resumen: estado, pasos, vincular: !!d?.sirveTelefono && d.bluetooth && !d.telefono, actualizar: e.activo && !!d && !d.alDia };
}
