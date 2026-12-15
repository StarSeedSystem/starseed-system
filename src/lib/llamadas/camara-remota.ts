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

export function leerAnuncioCamara(x: unknown): AnuncioCamara | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  const required = ["v", "k", "neurona", "nombre", "flujo", "cuenta", "activa", "t"];
  for (const key of required) {
    if (!(key in o)) return null;
  }
  const v = o.v;
  if (typeof v !== "number" || v !== 1) return null;
  const k = o.k;
  if (typeof k !== "string" || k !== "camara-remota") return null;
  const neurona = o.neurona;
  if (typeof neurona !== "string" || neurona.length === 0 || neurona.length > 80) return null;
  const nombre = o.nombre;
  if (typeof nombre !== "string" || nombre.length === 0 || nombre.length > 80) return null;
  const flujo = o.flujo;
  if (typeof flujo !== "string" || flujo.length === 0 || flujo !== FLUJO_CAMARA) return null;
  const cuenta = o.cuenta;
  if (typeof cuenta !== "string" || cuenta.length === 0 || cuenta.length > 80) return null;
  const activa = o.activa;
  if (typeof activa !== "boolean") return null;
  const t = o.t;
  if (typeof t !== "number" || !Number.isFinite(t)) return null;
  return {
    v: 1,
    k: "camara-remota",
    neurona: String(neurona),
    nombre: String(nombre),
    flujo: String(flujo),
    cuenta: String(cuenta),
    activa: Boolean(activa),
    t: Number(t),
  };
}

export function anuncioDeCamara(
  o: { neurona: string; nombre: string; cuenta: string; activa: boolean; t: number },
): AnuncioCamara {
  return {
    v: 1,
    k: "camara-remota",
    neurona: o.neurona,
    nombre: o.nombre,
    cuenta: o.cuenta,
    activa: o.activa,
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
  const resultados: OrigenCamaraRemota[] = [];
  const vistos = new Set<string>();

  for (const ann of anuncios) {
    const parsed = leerAnuncioCamara(ann);
    if (parsed === null) continue;
    if (parsed.cuenta !== miCuenta) continue;
    if (parsed.neurona === miNeurona) continue;
    if (parsed.t < ahora - vigenciaMs) continue;
    const idKey = `${parsed.neurona}:${parsed.t}`;
    if (vistos.has(idKey)) continue;
    vistos.add(idKey);

    const ruta = rutas[parsed.neurona] ?? "ninguna";
    resultados.push({
      neurona: parsed.neurona,
      nombreNeurona: parsed.nombre,
      flujo: parsed.flujo,
      ruta,
    });
  }

  resultados.sort((a, b) => b.t - a.t);
  return resultados;
}

export function rutaMejor(e: {
  webrtcLan: boolean;
  wifiDirecto: boolean;
  bluetooth: boolean;
}): "webrtc" | "video-ligero" | "ninguna" {
  if (e.webrtcLan || e.wifiDirecto) return "webrtc";
  if (e.bluetooth) return "video-ligero";
  return "ninguna";
}

export function camaraRemotaUsable(o: OrigenCamaraRemota): { ok: boolean; motivo?: string } {
  if (o.ruta === "ninguna") return { ok: false, motivo: "No hay enlace con esa neurona" };
  return { ok: true };
}