// Configuración del nodo. Todo por variables de entorno (/etc/starseed/nodo-starseed.env, root:starseed-nodo 640).
// Cada nodo nuevo solo cambia este archivo: el código no sabe en qué máquina está.
import { ORIGENES_POR_DEFECTO } from "../../puerta-datos/src/config.mjs";

export const VERSION = "1.0.0";

const numero = (v, defecto, min, max) => {
  const n = Number(v);
  return v === undefined || v === "" || !Number.isFinite(n) ? defecto : Math.min(max, Math.max(min, n));
};

export function leerConfig(env = process.env) {
  const raiz = env.NODO_RAIZ || "/var/lib/starseed/nodo-starseed";
  return {
    id: env.NODO_ID || "",
    nombre: env.NODO_NOMBRE || "Nodo StarSeed",
    pais: env.NODO_PAIS || "",
    llave: env.NODO_LLAVE || "",
    escucha: env.NODO_ESCUCHA || "127.0.0.1",
    puerto: numero(env.NODO_PUERTO, 8795, 1, 65535),
    host: env.NODO_HOST_PUBLICO || "", // nodo.<dominio>; cada web publicada usa <enlace>.<dominio>
    supabaseUrl: String(env.SUPABASE_URL || "").replace(/\/+$/, ""),
    supabaseAnon: env.SUPABASE_ANON_KEY || "",
    origenes: [...new Set([...ORIGENES_POR_DEFECTO, ...String(env.NODO_ORIGENES || "").split(",").map((s) => s.trim()).filter(Boolean)])],
    caddyAdmin: env.NODO_CADDY_ADMIN || "http://localhost:2019",
    dirEstado: env.NODO_DIR_ESTADO || `${raiz}/estado`,
    dirAlmacen: env.NODO_DIR_ALMACEN || `${raiz}/disco/almacen`,
    socketEjecutor: env.NODO_EJECUTOR || "/run/starseed-nodo/ejecutor.sock",
    ia: { url: env.NODO_IA_URL || "", modelos: String(env.NODO_IA_MODELOS || "").split(",").map((s) => s.trim()).filter(Boolean) },
    // Lo que este nodo ofrece en total. El sistema (slice y disco propio) lo impone aunque el código falle.
    oferta: {
      vcpu: numero(env.NODO_VCPU, 1, 0, 256),
      ramMb: numero(env.NODO_RAM_MB, 1536, 0, 1_048_576),
      discoMb: numero(env.NODO_DISCO_MB, 5120, 0, 104_857_600),
    },
    // Lo que el nodo guarda para sí: por debajo no admite nada nuevo; en la mitad, suspende lo que hay.
    reservaRamMb: numero(env.NODO_RESERVA_RAM_MB, 1200, 0, 1_048_576),
  };
}
