export interface ResultadoConexion {
  conectividad: "online-mesh" | "online-wifi" | "offline";
  transportesActivos: TransporteVivo[];
  nodosMesh: number;
  latenciaMs: number | null;
  salud: "alta" | "media" | "baja";
  errores: string[];
}

export interface TransporteVivo {
  tipo: "wifi" | "mesh" | "bluetooth" | "daemon" | "simulador";
  activo: boolean;
  detalles?: string;
}

export interface InformeWifi {
  activo: boolean;
  detalles?: string;
  latenciaMs?: number;
}

export interface InformeMesh {
  activo: boolean;
  nodosConectados: number;
  detalles?: string;
}

export interface EstadosRed {
  wifi: InformeWifi;
  mesh: InformeMesh;
  bluetooth: boolean;
  daemon: boolean;
  simulador: boolean;
}

export function construirResultadoConexion(estados: EstadosRed, errores: string[] = []): ResultadoConexion {
  const transportes: TransporteVivo[] = [
    {
      tipo: "wifi",
      activo: estados.wifi.activo,
      detalles: estados.wifi.detalles,
    },
    {
      tipo: "mesh",
      activo: estados.mesh.activo,
      detalles: estados.mesh.detalles,
    },
    {
      tipo: "bluetooth",
      activo: estados.bluetooth,
    },
    {
      tipo: "daemon",
      activo: estados.daemon,
    },
    {
      tipo: "simulador",
      activo: estados.simulador,
    },
  ];

  const latenciaMs = estados.wifi.latenciaMs ?? null;

  const conectividad = determinarConectividad(estados.wifi.activo, estados.mesh.activo, errores);
  const salud = determinarSalud(conectividad, estados.mesh.nodosConectados, latenciaMs);

  return {
    conectividad,
    transportesActivos: transportes,
    nodosMesh: estados.mesh.nodosConectados,
    latenciaMs,
    salud,
    errores,
  };
}

function determinarConectividad(wifi: boolean, mesh: boolean, errores: string[]): ResultadoConexion["conectividad"] {
  if (mesh) return "online-mesh";
  if (wifi) return "online-wifi";
  return "offline";
}

function determinarSalud(conectividad: string, nodosMesh: number, latencia: number | null): "alta" | "media" | "baja" {
  if (conectividad === "offline") return "baja";

  if (conectividad === "online-mesh") {
    if (nodosMesh >= 3 && latencia !== null && latencia < 100) return "alta";
    if (nodosMesh >= 1) return "media";
    return "baja";
  }

  if (latencia !== null && latencia < 200) return "alta";
  if (latencia !== null && latencia < 500) return "media";
  return "baja";
}

export interface EstadosWifi {
  activo: boolean;
  detalles?: string;
  latenciaMs?: number;
}

export const ESTADO_WIFI_DEFECTO: InformeWifi = {
  activo: false,
  detalles: "No comprobado",
};

export const ESTADO_MESH_DEFECTO: InformeMesh = {
  activo: false,
  nodosConectados: 0,
  detalles: "No comprobado",
};

export function estadoConectividadSimple(resultado: ResultadoConexion): { estado: "conectado" | "desconectado" | "sin-comprobar"; mensaje: string } {
  if (resultado.conectividad === "offline") {
    return { estado: "desconectado", mensaje: "Sin conexión a internet o red mesh" };
  }
  if (resultado.conectividad === "online-mesh" && resultado.nodosMesh > 0) {
    return { estado: "conectado", mensaje: `Conectado a la red mesh (${resultado.nodosMesh} nodos)` };
  }
  if (resultado.conectividad === "online-wifi") {
    return { estado: "conectado", mensaje: "Conectado a internet (sin mesh)" };
  }
  return { estado: "sin-comprobar", mensaje: "Estado desconocido" };
}

export function validarEstadoSalud(salud: "alta" | "media" | "baja"): boolean {
  return salud !== "baja";
}

export function filtrarTransportesActivos(transportes: TransporteVivo[]): TransporteVivo[] {
  return transportes.filter((t) => t.activo);
}

export function calcularLatenciaMedia(estados: EstadosRed): number | null {
  const latencias: number[] = [];
  if (estados.wifi.latenciaMs) latencias.push(estados.wifi.latenciaMs);
  return latencias.length > 0 ? Math.round(latencias.reduce((a, b) => a + b, 0) / latencias.length) : null;
}