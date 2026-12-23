/**
 * posiciones-vivas — UN solo canal privado de posición por ventana, compartido por el Mapa y todos los radares (RAD1222).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════
 * Antes el canal (`canal-posicion.ts`) solo se abría con la pestaña Mapa delante: los radares nunca recibían la
 * ubicación de los demás aparatos y ninguno la anunciaba si no tenía el Mapa abierto. Ahora:
 *
 *   · `usar(neurona)` abre el canal (o se suma al abierto) y devuelve cómo soltarlo; se cierra con el último.
 *   · Con el canal unido anuncia la última posición de ESTE aparato, si el interruptor «Compartir la ubicación de este
 *     aparato con mi cuenta» está encendido; apagarlo la retira.
 *   · `vigilar()` mide mientras hay un radar a la vista. Solo mide con el permiso YA concedido: aquí nunca se pregunta.
 *   · `iniciarPosicionDeCuenta()` es el motor de fondo (una vez por ventana): mantiene el canal y toma UNA medida cada
 *     5 min con la ventana visible, para que los demás aparatos lo coloquen sin que nadie tenga que abrir el Mapa.
 *
 * La posición exacta sale solo por ese canal privado de la cuenta. Sin React ni `node:*`; las piezas se inyectan.
 */

import { EVENTO_POSICION, guardarPosicionCruda, leerCompartirPosicion, leerPosicionCruda } from "./almacen-posicion";
import { ESTADO_INICIAL, type CanalPosicion, type EstadoCanalPosicion } from "./canal-posicion";
import { fuenteGeolocalizacion, observarPermisoUbicacion, type FuenteGeolocalizacion, type PermisoVista, type PosicionMedida } from "./fuente-posicion";
import { abrirCanalPosicionReal } from "./fuentes-vivas";
import type { PosicionCruda } from "./modelo-geo";

/** Cada cuánto se reintenta unirse al canal si lo rechazan (tras aplicar la migración o iniciar sesión). */
export const REINTENTO_CANAL_MS = 60_000;
export const PUBLICAR_CADA_MS = 4_000;
/** El motor de fondo: una medida cada tanto, no una vigilancia continua (batería). */
export const MEDIR_FONDO_CADA_MS = 5 * 60_000;
const BUSCAR_NEURONA_CADA_MS = 15_000;
/** Al cambiar de vista el canal se suelta y se vuelve a pedir en el mismo gesto: no merece cerrarlo. */
const GRACIA_CIERRE_MS = 1_500;

export interface DepsPosicionesVivas {
  abrir: (neuronaId: string) => Promise<CanalPosicion>;
  leerPosicion: () => PosicionCruda | null;
  leerCompartir: () => boolean;
  guardar: (p: PosicionCruda) => void;
  /** Avisa cuando cambia la posición guardada o el interruptor. */
  alCambiarLocal: (cb: () => void) => () => void;
  observarPermiso: (cb: (p: PermisoVista) => void) => () => void;
  fuente: () => FuenteGeolocalizacion | null;
}

export interface PosicionesVivas {
  estado(): EstadoCanalPosicion;
  suscribir(cb: () => void): () => void;
  usar(neuronaId: string): () => void;
  vigilar(): () => void;
  /** Una medida, en silencio, solo con permiso ya concedido. */
  medirUnaVez(): void;
}

export function crudaDeMedida(p: PosicionMedida): PosicionCruda {
  return { lat: p.coords.latitude, lon: p.coords.longitude, precisionM: p.coords.accuracy, t: p.timestamp };
}

export function crearPosicionesVivas(d: DepsPosicionesVivas): PosicionesVivas {
  let est: EstadoCanalPosicion = ESTADO_INICIAL;
  const oyentes = new Set<() => void>();
  const poner = (e: EstadoCanalPosicion) => {
    est = e;
    for (const f of Array.from(oyentes)) { try { f(); } catch { /* un oyente roto no tumba a los demás */ } }
  };

  // ── El canal, uno ──
  /** La sesión abierta; cada apertura es un objeto nuevo, así lo que llegue tarde de una cerrada se descarta. */
  let sesion: { neurona: string; canal: CanalPosicion | null; reintento: ReturnType<typeof setTimeout> | null; bajas: (() => void)[] } | null = null;
  let usos = 0;
  let cierre: ReturnType<typeof setTimeout> | null = null;
  let ultimoEnvio = 0;
  let envio: ReturnType<typeof setTimeout> | null = null;

  const publicar = () => {
    if (envio || est.union !== "unido") return;
    envio = setTimeout(() => {
      envio = null;
      const c = sesion?.canal;
      if (!c || est.union !== "unido") return;
      ultimoEnvio = Date.now();
      void c.publicar(d.leerCompartir() ? d.leerPosicion() : null);
    }, Math.max(0, PUBLICAR_CADA_MS - (Date.now() - ultimoEnvio)));
  };

  const cerrar = () => {
    const s = sesion;
    sesion = null;
    if (envio) { clearTimeout(envio); envio = null; }
    if (!s) return;
    if (s.reintento) clearTimeout(s.reintento);
    s.bajas.forEach((f) => f());
    s.canal?.cerrar();
    poner(ESTADO_INICIAL);
  };

  const abrir = (neurona: string) => {
    const s: NonNullable<typeof sesion> = { neurona, canal: null, reintento: null, bajas: [] };
    sesion = s;
    s.bajas.push(d.alCambiarLocal(publicar));
    const unir = async () => {
      const c = await d.abrir(neurona);
      if (sesion !== s) { c.cerrar(); return; }
      s.canal = c;
      let anterior = "";
      const alCambiar = () => {
        if (sesion !== s || s.canal !== c) return;
        const e = c.estado();
        poner(e);
        if (e.union === "unido" && anterior !== "unido") publicar();
        anterior = e.union;
        if (e.union === "rechazado" && !s.reintento) {
          s.reintento = setTimeout(() => {
            s.reintento = null;
            if (sesion !== s) return;
            s.canal = null;
            c.cerrar();
            void unir();
          }, REINTENTO_CANAL_MS);
        }
      };
      c.suscribir(alCambiar);
      alCambiar();
    };
    void unir();
  };

  // ── La medida de este aparato ──
  let vigias = 0;
  let pararVigilancia: (() => void) | null = null;

  const medida = (p: PosicionMedida) => d.guardar(crudaDeMedida(p));

  return {
    estado: () => est,
    suscribir: (cb) => { oyentes.add(cb); return () => { oyentes.delete(cb); }; },
    usar(neuronaId) {
      usos++;
      if (cierre) { clearTimeout(cierre); cierre = null; }
      if (sesion && sesion.neurona !== neuronaId) cerrar();
      if (!sesion) abrir(neuronaId);
      let soltado = false;
      return () => {
        if (soltado) return;
        soltado = true;
        usos--;
        if (usos === 0) cierre = setTimeout(() => { cierre = null; if (usos === 0) cerrar(); }, GRACIA_CIERRE_MS);
      };
    },
    vigilar() {
      vigias++;
      if (vigias === 1) {
        let activa: { fuente: FuenteGeolocalizacion; id: number } | null = null;
        const quitar = () => { activa?.fuente.clearWatch(activa.id); activa = null; };
        const baja = d.observarPermiso((p) => {
          if (p !== "concedido") { quitar(); return; }
          if (activa) return;
          const fuente = d.fuente();
          if (fuente) activa = { fuente, id: fuente.watchPosition(medida, () => undefined, { enableHighAccuracy: true, maximumAge: 10_000 }) };
        });
        pararVigilancia = () => { baja(); quitar(); };
      }
      let soltado = false;
      return () => {
        if (soltado) return;
        soltado = true;
        vigias--;
        if (vigias === 0) { pararVigilancia?.(); pararVigilancia = null; }
      };
    },
    medirUnaVez() {
      let baja: (() => void) | null = null;
      let hecho = false;
      // La primera respuesta decide: sin permiso concedido no se mide ni se pregunta.
      baja = d.observarPermiso((p) => {
        if (hecho) return;
        hecho = true;
        queueMicrotask(() => baja?.());
        const fuente = p === "concedido" ? d.fuente() : null;
        if (!fuente) return;
        // `watchPosition` y no `getCurrentPosition`: en la app nativa esta última puede sacar el aviso del sistema.
        let id: number | null = null;
        let acabado = false;
        const acabar = () => {
          acabado = true;
          clearTimeout(tope);
          if (id != null) fuente.clearWatch(id);
        };
        const tope = setTimeout(acabar, 30_000);
        id = fuente.watchPosition((m) => { if (!acabado) { medida(m); acabar(); } }, () => undefined, { enableHighAccuracy: false, maximumAge: 60_000 });
        if (acabado) fuente.clearWatch(id);
      });
    },
  };
}

function alCambiarLocal(cb: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENTO_POSICION, cb);
  return () => window.removeEventListener(EVENTO_POSICION, cb);
}

/** El de esta ventana. */
export const posicionesVivas: PosicionesVivas = crearPosicionesVivas({
  abrir: (n) => abrirCanalPosicionReal(n),
  leerPosicion: leerPosicionCruda,
  leerCompartir: leerCompartirPosicion,
  guardar: guardarPosicionCruda,
  alCambiarLocal,
  observarPermiso: (cb) => observarPermisoUbicacion(cb),
  fuente: () => fuenteGeolocalizacion(),
});

/**
 * Motor de fondo: sin él, un aparato solo diría dónde está con Señales abierta. No hace nada sin cuenta (no hay
 * neurona), sin permiso de ubicación ya concedido o con el interruptor de compartir apagado.
 */
export function iniciarPosicionDeCuenta(
  leerNeurona: () => string | null,
  vivas: PosicionesVivas = posicionesVivas,
  compartir: () => boolean = leerCompartirPosicion,
): () => void {
  let neurona: string | null = null;
  let soltar: (() => void) | null = null;
  let ultimaMedida = 0;
  const vuelta = () => {
    const n = compartir() ? leerNeurona() : null;
    if (n !== neurona) {
      soltar?.();
      soltar = n ? vivas.usar(n) : null;
      neurona = n;
    }
    const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
    if (n && visible && Date.now() - ultimaMedida >= MEDIR_FONDO_CADA_MS) {
      ultimaMedida = Date.now();
      vivas.medirUnaVez();
    }
  };
  vuelta();
  const t = setInterval(vuelta, BUSCAR_NEURONA_CADA_MS);
  return () => { clearInterval(t); soltar?.(); soltar = null; };
}
