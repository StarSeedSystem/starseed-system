import type { OrigenCamaraRemota } from "./camaras";

export const FLUJO_CAMARA = "cam";

export interface AnuncioCamara {
  v: 1;
  k: "camara-remota";
  neurona: string;
  nombre: string;
  flujo: string;
  cuenta: string;
  activa: boolean;
  t: number;
}

function esStringValido(x: unknown, maxLen: number): boolean {
  return typeof x === "string" && x.length <= maxLen && x.length > 0;
}

export function leerAnuncioCamara(x: unknown): AnuncioCamara | null {
  if (
    !x ||
    typeof x !== "object" ||
    (x as AnuncioCamara).v !== 1 ||
    (x as AnuncioCamara).k !== "camara-remota"
  ) {
    return null;
  }
  const a = x as AnuncioCamara;
  if (
    !esStringValido(a.neurona, 80) ||
    !esStringValido(a.nombre, 80) ||
    !esStringValido(a.flujo, 80) ||
    !esStringValido(a.cuenta, 80) ||
    typeof a.activa !== "boolean" ||
    !(typeof a.t === "number" && Number.isFinite(a.t))
  ) {
    return null;
  }
  if (a.flujo !== FLUJO_CAMARA) {
    return null;
  }
  return a;
}

export function anuncioDeCamara(o: { neurona: string; nombre: string; cuenta: string; activa: boolean; t: number }): AnuncioCamara {
  return {
    v: 1,
    k: "camara-remota",
    neurona: o.neurona,
    nombre: o.nombre,
    cuenta: o.cuenta,
    activa: o.activa,
    flujo: FLUJO_CAMARA,
    t: o.t,
  };
}

export function origenesDesdeAnuncios(
  anuncios: readonly unknown[],
  miCuenta: string,
  miNeurona: string,
  rutas: Record<string, "webrtc" | "video-ligero" | "ninguna">,
  ahora: number,
  vigenciaMs = 30_000,
): OrigenCamaraRemota[] {
  const validos: AnuncioCamara[] = [];
  for (const x of anuncios) {
    const a = leerAnuncioCamara(x);
    if (!a) continue;
    if (!a.activa) continue;
    if (a.cuenta !== miCuenta) continue;
    if (a.neurona === miNeurona) continue;
    if (a.t < ahora - vigenciaMs) continue;
    validos.push(a);
  }
  const mapa = new Map<string, AnuncioCamara>();
  for (const a of validos) {
    const previo = mapa.get(a.neurona);
    if (!previo || a.t > previo.t) {
      mapa.set(a.neurona, a);
    }
  }
  const resultado = Array.from(mapa.values()).map((a) => ({
    neurona: a.neurona,
    nombreNeurona: a.nombre,
    flujo: a.flujo,
    ruta: rutas[a.neurona] ?? "ninguna",
  }));
  resultado.sort((a, b) => a.nombreNeurona.localeCompare(b.nombreNeurona));
  return resultado;
}

export function rutaMejor(e: { webrtcLan: boolean; wifiDirecto: boolean; bluetooth: boolean }): "webrtc" | "video-ligero" | "ninguna" {
  if (e.webrtcLan || e.wifiDirecto) {
    return "webrtc";
  }
  if (e.bluetooth) {
    return "video-ligero";
  }
  return "ninguna";
}

export function camaraRemotaUsable(o: OrigenCamaraRemota): { ok: boolean; motivo?: string } {
  if (o.ruta === "ninguna") {
    return { ok: false, motivo: "No hay enlace con esa neurona" };
  }
  return { ok: true };
}