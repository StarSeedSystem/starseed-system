// Módulo puro: sin red, disco ni Node. Lógica de aparatos NFC personales
// (contrato: architecture/nfc-neuronas.md §10).
// - Tocar para emparejar (OOB Bluetooth)
// - Preferencias por aparato: conectar, perfil de audio, volumen
// - personal / compartido / público
// - Wearables ofreciendo capacidades
// - Audífonos que se conectan a lo que suena

export type TipoAparato = "audífono" | "bocina" | "wearable";

export type PerfilAparato = "personal" | "compartido" | "publico";

export type ModoConexion = "solo" | "preguntar" | "automatico";

export interface ConfigAudio {
  perfil: "musica" | "llamadas" | "ambiente" | "privado";
  volumen: number; // 0-100
}

export interface DatosWearable {
  pulso?: number;
  pasos?: number;
  botones?: boolean;
}

export interface CapacidadOfrecida {
  tipo: "audio" | "datos" | "control";
  perfilAparato: PerfilAparato;
  configAudio?: ConfigAudio;
}

/** Emparejar un aparato por su etiqueta NFC OOB (application/vnd.bluetooth.ep.oob o .le.oob).
 *  Devuelve la configuración detectada o sin configurar. */
export function emparejarPorOob(tipo: TipoAparato): { ok: true; perfilAparato: PerfilAparato; modoConexion: ModoConexion } | { ok: false; motivo: string } {
  if (tipo === "audífono" || tipo === "bocina") {
    return {
      ok: true,
      perfilAparato: "personal",
      modoConexion: "solo",
    };
  }
  if (tipo === "wearable") {
    return {
      ok: true,
      perfilAparato: "compartido",
      modoConexion: "preguntar",
    };
  }
  return { ok: false, motivo: "tipo de aparato no soportado por OOB" };
}

/** Determinar las preferencias por defecto para un aparato dado la relación.
 *  personal: solo mis neuronas
 *  compartido: mis neuronas y contactos
 *  público: acceso automático en un lugar */
export function preferenciasPorDefectoAparato(relacion: string, perfilAparato: PerfilAparato): {
  conexion: ModoConexion;
  perfilAudio: "musica" | "llamadas" | "ambiente" | "privado";
  volumen: number;
  compartir: boolean;
} {
  const base: {
    conexion: ModoConexion;
    perfilAudio: "musica" | "llamadas" | "ambiente" | "privado";
    volumen: number;
    compartir: boolean;
  } = {
    conexion: "solo",
    perfilAudio: "musica",
    volumen: 50,
    compartir: false,
  };

  switch (perfilAparato) {
    case "personal":
      return { ...base, conexion: "solo" };
    case "compartido":
      return {
        ...base,
        conexion: relacion === "misma_cuenta" ? "automatico" : "preguntar",
        compartir: true,
      };
    case "publico":
      return {
        ...base,
        conexion: "automatico",
        compartir: true,
      };
  }
}

/** Decidir qué hacer cuando un audífono se acerca a una neurona que está reproduciendo audio.
 *  Si la neurona es de la misma cuenta: conectar automáticamente.
 *  Si es de otra cuenta y el audio es privado: solo conectar si el dueño lo marcó como compartible.
 *  Si es de otra cuenta y no es privado (o ya marcó como compartible): mostrar solicitud. */
export function decisionAudifonosCercanos(
  propiaNeurona: { cuentaModo: string; cuentaValor: string | undefined; esPrivada: boolean },
  cuentaAjenna: { modo: string; valor: string | undefined },
  esPrivadaAjena: boolean
): {
  conectar: boolean;
  mostrarSolicitud: boolean;
  motivo?: string;
} {
  if (propiaNeurona.cuentaModo === cuentaAjenna.modo && propiaNeurona.cuentaValor === cuentaAjenna.valor) {
    // Misma cuenta: conectar automáticamente
    return { conectar: true, mostrarSolicitud: false };
  }

  // Otra cuenta
  if (esPrivadaAjena) {
    // La otra cuenta reproduce audio privado.
    // Solo conectar si el dueño marcó su audio como compartible (esPrivada === false).
    if (!propiaNeurona.esPrivada) {
      return { conectar: true, mostrarSolicitud: false };
    }
    // El dueño no lo marcó como compartible: no conectar, mostrar motivo
    return { conectar: false, mostrarSolicitud: false, motivo: "audio privado, no compartible" };
  }

  // Otra cuenta, audio no privado: mostrar solicitud al dueño
  return { conectar: false, mostrarSolicitud: true };
}

/** Ofrecer capacidades de un wearable cuando se acerca.
 *  Siempre requiere permiso explícito. */
export function ofrecerCapacidadesWearable(datos: DatosWearable, yaTienePermiso: boolean): CapacidadOfrecida {
  if (yaTienePermiso) {
    return {
      tipo: "datos",
      perfilAparato: "compartido",
      configAudio: undefined,
    };
  }
  return {
    tipo: "datos",
    perfilAparato: "personal",
    configAudio: undefined,
  };
}