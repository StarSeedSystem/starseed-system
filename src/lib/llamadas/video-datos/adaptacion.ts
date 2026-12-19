/**
 * video-datos/adaptacion — qué calidad de vídeo cabe en el enlace ahora (LLA1108H).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Puro. Regla de oro: AUDIO > VÍDEO > todo lo demás.
 *  · El vídeo solo se manda cuando el enlace no está ocupado por la voz y su propia cola es corta (`hayHueco`):
 *    si no, el fotograma se tira (primero se tiran fotogramas, luego se baja de escalón). LLA1110C: el umbral de voz
 *    era 700 B, pero el Bluetooth cuenta la voz hasta que vuelve el acuse de cada escritura: en la Mac la cola de voz
 *    casi nunca bajaba de 700 B y se tiraban 274 de cada 307 fotogramas. La voz ya sale SIEMPRE antes que el vídeo
 *    (la bomba del enlace la atiende primero); aquí solo se frena cuando el enlace está ocupado de verdad.
 *  · Con presión (cola ocupada o fragmentos descartados) en los últimos 2 s se baja UN escalón (resolución y
 *    fps a la vez, por la escalera `PERFILES_VIDEO`); tras 6 s sin presión y con holgura se sube uno.
 *  · El techo lo fija la capacidad del enlace: la mitad de lo que mide (o anuncia) menos lo que ya come la voz.
 * LLA1111B: esto es ahora solo el camino de un enlace SIN contadores del carril (`bytesEntrados`). Con ellos (el
 * Bluetooth) el reparto lo lleva `reparto.ts`: voz y vídeo en el mismo carril, tasa medida y pausa con histéresis. El
 * hueco de «todo o nada» (`UMBRAL_VOZ_HUECO_BYTES`) dejaba el vídeo parado mientras el micro estaba abierto.
 */
import { KBPS_VOZ_RESERVADOS, PERFILES_VIDEO, type PerfilVideo } from "./tipos";

/** Bytes de la cola propia del vídeo a partir de los cuales no se mete otro fotograma. */
export const UMBRAL_COLA_VIDEO_BYTES = 4 * 1024;
/**
 * Más voz que esto en cola y el vídeo espera (LLA1110C: igual que «ocupado» del Bluetooth, 2 KiB ≈ 250 ms de voz;
 * antes 700 B, que con el acuse por escritura de la Mac cerraba el hueco casi siempre).
 */
export const UMBRAL_VOZ_HUECO_BYTES = 2048;
export const VENTANA_PRESION_MS = 2000;
export const CALMA_PARA_SUBIR_MS = 6000;
/** Qué parte de la capacidad del enlace se le deja al vídeo (el resto es para la voz y lo demás). */
export const FRACCION_VIDEO = 0.5;
/** Sin medida del enlace se asume el orden de magnitud del Bluetooth LE entre móvil y ordenador. */
export const KBPS_ENLACE_SUPUESTO = 160;

/** Tamaño máximo de fragmento de vídeo en enlaces solo-Bluetooth (1 KiB). */
export const TAMANO_MAXIMO_FRAGMENTO_BLUETOOTH = 1024;

/** Informe de calidad de voz recibido del otro extremo. */
export interface InformeVozRemoto {
  /** Número de tramas tardías en la última ventana. */
  tardias: number;
  /** Fracción de audio «inventado» (concealment) en la última ventana (0–1). */
  inventado: number;
}

/** Modo del enlace para adaptación específica. */
export type ModoEnlace = "bluetooth-solo" | "compartido" | "otro";

/** Nivel de calidad de voz remota. */
export type CalidadVozRemota = "buena" | "regular" | "mala";

/** Evalúa la calidad de voz remota a partir de tardías e inventado. */
export function evaluarCalidadVozRemota(informe: InformeVozRemoto): CalidadVozRemota {
  if (informe.tardias < 10 && informe.inventado < 0.05) return "buena";
  if (informe.tardias < 50 && informe.inventado < 0.3) return "regular";
  return "mala";
}

/** Decide si hay que pausar el vídeo según la calidad de voz remota y el umbral configurado. */
export function debePausarVideoPorVozRemota(calidad: CalidadVozRemota, umbral: "regular" | "mala" = "regular"): boolean {
  if (umbral === "mala") return calidad === "mala";
  return calidad === "regular" || calidad === "mala";
}

/** Comprueba si se puede reanudar el vídeo: la voz debe llevar `requeridoMs` ms estable (calidad "buena"). */
export function puedeReanudarVideo(tiempoVozEstableMs: number, requeridoMs: number): boolean {
  return tiempoVozEstableMs >= requeridoMs;
}

export interface EstadoColas {
  /** Bytes de voz esperando salir por el enlace. */
  vozBytes: number;
  /** Bytes de vídeo esperando salir. */
  videoBytes: number;
  /** El enlace dice «ocupado» (contrapresión de la voz). */
  ocupado: boolean;
}

/** LLA1110C: por qué no cabe ahora un fotograma (null: sí cabe). */
export function motivoSinHueco(c: EstadoColas): "enlace-ocupado" | "cola-video" | null {
  if (c.ocupado || c.vozBytes >= UMBRAL_VOZ_HUECO_BYTES) return "enlace-ocupado";
  if (c.videoBytes >= UMBRAL_COLA_VIDEO_BYTES) return "cola-video";
  return null;
}

/** ¿Cabe ahora un fotograma de vídeo sin estorbar a la voz? */
export function hayHueco(c: EstadoColas): boolean {
  return motivoSinHueco(c) === null;
}

/** Presupuesto de vídeo (kbps) para un enlace de esa capacidad. */
export function presupuestoVideoKbps(capacidadKbps: number | null | undefined): number {
  const cap = typeof capacidadKbps === "number" && Number.isFinite(capacidadKbps) && capacidadKbps > 0 ? capacidadKbps : KBPS_ENLACE_SUPUESTO;
  return Math.max(0, cap * FRACCION_VIDEO - KBPS_VOZ_RESERVADOS);
}

/** El escalón más alto cuya tasa cabe en el presupuesto (como mínimo el 0: el suelo siempre se intenta). */
export function techoDePerfiles(presupuestoKbps: number, escalera: readonly PerfilVideo[] = PERFILES_VIDEO): number {
  let t = 0;
  for (let i = 0; i < escalera.length; i++) if (escalera[i].kbps <= presupuestoKbps) t = i;
  return t;
}

export class ControlAdaptativo {
  private idx: number;
  private presiones: number[] = [];
  private ultimoCambio = 0;
  private bytesVentana = 0;
  private desdeVentana = 0;
  private kbpsMedidos = 0;
  /** Fotogramas tirados por falta de hueco (para el registro). */
  omitidos = 0;
  private readonly escalera: readonly PerfilVideo[];

  constructor(escalera: readonly PerfilVideo[] = PERFILES_VIDEO, inicial = 0) {
    this.escalera = escalera;
    this.idx = Math.max(0, Math.min(escalera.length - 1, inicial));
  }

  get indice(): number {
    return this.idx;
  }

  /** LLA1111B: el reparto elige el escalón (devuelve true si cambió). */
  fijarIndice(i: number): boolean {
    const n = Math.max(0, Math.min(this.escalera.length - 1, Math.floor(i)));
    if (n === this.idx) return false;
    this.idx = n;
    return true;
  }

  perfil(): PerfilVideo {
    return this.escalera[this.idx];
  }

  get medidoKbps(): number {
    return this.kbpsMedidos;
  }

  /** Cuenta un aviso de presión (fotograma tirado, fragmento descartado por el enlace…). */
  registrarPresion(ahora: number): void {
    this.presiones.push(ahora);
    this.omitidos++;
    if (this.presiones.length > 32) this.presiones.splice(0, this.presiones.length - 32);
  }

  /** Cuenta bytes de vídeo enviados (para medir lo que sale de verdad). */
  registrarSalida(bytes: number, ahora: number): void {
    if (!this.desdeVentana) this.desdeVentana = ahora;
    this.bytesVentana += bytes;
  }

  /** ¿Se pasaría de presupuesto metiendo `bytes` más en el último segundo? Los fotogramas CLAVE no se frenan. */
  pasaDePresupuesto(bytes: number, ahora: number): boolean {
    const ms = this.desdeVentana ? Math.max(1000, ahora - this.desdeVentana) : 1000;
    const kbps = ((this.bytesVentana + bytes) * 8) / ms;
    return kbps > this.perfil().kbps * 1.6;
  }

  /**
   * Un tic por segundo. Devuelve el perfil nuevo si cambió (hay que reconfigurar el códec y pedir un clave).
   * `capacidadKbps`: lo que mide o anuncia el enlace (null: no se sabe).
   */
  tic(ahora: number, capacidadKbps: number | null): PerfilVideo | null {
    if (!this.ultimoCambio) this.ultimoCambio = ahora;
    if (this.desdeVentana) {
      const ms = Math.max(1, ahora - this.desdeVentana);
      this.kbpsMedidos = Math.round((this.bytesVentana * 8) / ms);
      this.bytesVentana = 0;
      this.desdeVentana = ahora;
    }
    this.presiones = this.presiones.filter((t) => ahora - t <= VENTANA_PRESION_MS);
    const techo = techoDePerfiles(presupuestoVideoKbps(capacidadKbps), this.escalera);
    const antes = this.idx;
    if (this.presiones.length >= 2) {
      // Presión sostenida: baja un escalón y deja pasar la ventana antes de volver a juzgar.
      this.idx = Math.max(0, this.idx - 1);
      this.presiones = [];
      this.ultimoCambio = ahora;
    } else if (this.idx > techo) {
      this.idx = techo;
      this.ultimoCambio = ahora;
    } else if (this.presiones.length === 0 && this.idx < techo && ahora - this.ultimoCambio >= CALMA_PARA_SUBIR_MS) {
      this.idx += 1;
      this.ultimoCambio = ahora;
    }
    return this.idx !== antes ? this.perfil() : null;
  }
}

/**
 * Control de adaptación para enlaces solo-Bluetooth (LLA1117A / VOZ1217A).
 * 
 * Reglas:
 * 1. El vídeo sale en trozos ≤ 1 KiB (TAMANO_MAXIMO_FRAGMENTO_BLUETOOTH) para que la voz pase entre trozos.
 * 2. El vídeo se pausa cuando el informe de voz remoto (tardías/inventado) pasa el umbral.
 * 3. No reanuda hasta que la voz lleve N segundos estable (calidad "buena").
 * 4. La llamada empieza con solo voz; el vídeo espera a que la voz esté estable.
 */
export class ControlBluetooth {
  private calidad: CalidadVozRemota = "buena";
  private pausado = false;
  private vozEstableDesde = 0;
  private readonly umbralPausa: "regular" | "mala";
  private readonly requeridoEstableMs: number;
  private readonly mtuVideo: number;

  constructor(opts: { umbralPausa?: "regular" | "mala"; requeridoEstableMs?: number } = {}) {
    this.umbralPausa = opts.umbralPausa ?? "regular";
    this.requeridoEstableMs = opts.requeridoEstableMs ?? 5000;
    this.mtuVideo = TAMANO_MAXIMO_FRAGMENTO_BLUETOOTH;
  }

  /** Tamaño máximo de fragmento de vídeo para este enlace (1 KiB en Bluetooth). */
  get mtu(): number {
    return this.mtuVideo;
  }

  /** ¿Está el vídeo en pausa por calidad de voz remota? */
  get estaPausado(): boolean {
    return this.pausado;
  }

  /** Recibe el informe de calidad de voz del otro extremo y actualiza el estado. */
  recibirInforme(informe: InformeVozRemoto, ahora: number): void {
    this.calidad = evaluarCalidadVozRemota(informe);
    const debePausar = debePausarVideoPorVozRemota(this.calidad, this.umbralPausa);
    if (debePausar && !this.pausado) {
      this.pausado = true;
      this.vozEstableDesde = 0;
    } else if (!debePausar && this.pausado) {
      // Voz buena de nuevo: empieza a contar estabilidad
      if (this.calidad === "buena") {
        if (!this.vozEstableDesde) this.vozEstableDesde = ahora;
      } else {
        this.vozEstableDesde = 0;
      }
    } else if (this.pausado && this.calidad === "buena") {
      // Ya en pausa, voz buena: sigue contando
      if (!this.vozEstableDesde) this.vozEstableDesde = ahora;
    } else if (this.pausado && this.calidad !== "buena") {
      // En pausa y voz no buena: resetea contador
      this.vozEstableDesde = 0;
    }
  }

  /** Comprueba si se puede reanudar el vídeo (voz estable el tiempo requerido). */
  private comprobarReanudar(ahora: number): void {
    if (!this.pausado) return;
    if (this.vozEstableDesde && puedeReanudarVideo(ahora - this.vozEstableDesde, this.requeridoEstableMs)) {
      this.pausado = false;
      this.vozEstableDesde = 0;
    }
  }

  /** Un paso por segundo: evalúa si reanudar. Devuelve true si cambió de estado. */
  tic(ahora: number): boolean {
    const antes = this.pausado;
    this.comprobarReanudar(ahora);
    return this.pausado !== antes;
  }

  /** Fuerza pausa (p. ej. al empezar la llamada: vídeo espera a voz estable). */
  pausar(): void {
    this.pausado = true;
    this.vozEstableDesde = 0;
  }

  /** Indica que la voz local está estable (para arranque: vídeo espera a voz). */
  vozLocalEstable(ahora: number, estable: boolean): void {
    if (estable) {
      if (!this.vozEstableDesde) this.vozEstableDesde = ahora;
    } else {
      this.vozEstableDesde = 0;
    }
  }

  /** ¿Puede empezar el vídeo? (voz estable el tiempo requerido y no pausado por remoto). */
  puedeEmpezarVideo(ahora: number): boolean {
    return !this.pausado && this.vozEstableDesde > 0 && puedeReanudarVideo(ahora - this.vozEstableDesde, this.requeridoEstableMs);
  }

  /** Estado actual para diagnóstico/registro. */
  estado(): { calidad: CalidadVozRemota; pausado: boolean; vozEstableMs: number; mtu: number } {
    return {
      calidad: this.calidad,
      pausado: this.pausado,
      vozEstableMs: this.vozEstableDesde ? Date.now() - this.vozEstableDesde : 0,
      mtu: this.mtuVideo,
    };
  }
}
