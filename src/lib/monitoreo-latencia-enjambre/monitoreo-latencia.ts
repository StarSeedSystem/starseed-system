export type EstadoConexion = "activo" | "inactivo";

export interface ConexionEnjambre {
  latencia_actual_ms: number;
  umbral_alerta_ms: number;
  estado: EstadoConexion;
}

export type EstadoGeneral = "sin_conexiones" | "saludable" | "degradado" | "critico";

export interface ResultadoMonitoreo {
  conexiones_activas: number;
  latencia_promedio_ms: number;
  conexiones_alta_latencia: number;
  alertas_activas: number;
  estado_general: EstadoGeneral;
}

export function monitorearLatenciaEnjambre(conexiones: ConexionEnjambre[]): ResultadoMonitoreo {
  const activas = conexiones.filter((c) => c.estado === "activo");
  const conexiones_activas = activas.length;

  if (conexiones_activas === 0) {
    return {
      conexiones_activas: 0,
      latencia_promedio_ms: 0,
      conexiones_alta_latencia: 0,
      alertas_activas: 0,
      estado_general: "sin_conexiones",
    };
  }

  const latencia_promedio_ms = Math.round(
    activas.reduce((sum, c) => sum + c.latencia_actual_ms, 0) / conexiones_activas
  );

  const conexiones_alta_latencia = activas.filter(
    (c) => c.latencia_actual_ms > c.umbral_alerta_ms
  ).length;

  const alertas_activas = conexiones_alta_latencia;

  let estado_general: EstadoGeneral = "saludable";
  if (conexiones_alta_latencia === 0) {
    estado_general = "saludable";
  } else if (conexiones_alta_latencia < conexiones_activas) {
    estado_general = "degradado";
  } else {
    estado_general = "critico";
  }

  return {
    conexiones_activas,
    latencia_promedio_ms,
    conexiones_alta_latencia,
    alertas_activas,
    estado_general,
  };
}