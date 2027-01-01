/**
 * internet-gratuito/datos-moviles — cuánto se lleva gastado de una conexión con límite, hora a hora (INT1222-AB). PURO.
 * Lo que se comparte lo cuenta la puerta de la malla. Lo de StarSeed OS y lo del teléfono entero lo dice Android.
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §1.
 */

/** Lo que dice la app de Android (`puerta.cjs` › `datosMoviles`). Cada campo `null`: Android no lo dice. */
export interface LecturaMoviles {
  /** Internet sale ahora por los datos móviles, también con una VPN por medio. */
  movil: boolean | null;
  /** El interruptor del teléfono está encendido, se usen o no. */
  encendidos: boolean | null;
  en: number | null;
  arranque: number | null;
  /** Bytes del teléfono entero desde que arrancó. */
  aparato: number | null;
  /** Bytes de StarSeed OS: `[desde, hasta, bytes]`, los últimos ocho días. */
  tramos: [number, number, number][] | null;
}

/** De quién se cuentan los datos. Cada una incluye a la anterior. */
export const CUENTAS = ["compartido", "starseed", "aparato"] as const;
export type Cuenta = (typeof CUENTAS)[number];
export type Periodo = "dia" | "mes";
export type Vista = "hoy" | "semana" | "mes";

export interface RegistroDatos {
  v: 1;
  /** Hora (ms / 3.600.000) → bytes, en el orden de `CUENTAS`. */
  horas: Record<string, [number, number, number]>;
  /** Última lectura del teléfono entero: Android da un total que vuelve a cero al reiniciar. */
  ultima: { en: number; arranque: number | null; aparato: number | null } | null;
  /** Lo que ya se avisó, para decirlo una sola vez. */
  avisos: Record<string, string>;
}

export interface Barra {
  desde: number;
  hasta: number;
  /** Partes que se suman: lo compartido, el resto de StarSeed OS y el resto del teléfono. */
  compartido: number;
  starseed: number;
  aparato: number;
}

const HORA = 3_600_000;
const DIA = 24 * HORA;
const DIAS_GUARDADOS = 32;
/** Android guarda ocho días; el primero llega a medias. */
const DIAS_TRAMOS = 7;
/** El reloj del teléfono se corrige a veces unos segundos: sigue siendo el mismo arranque. */
const MISMO_ARRANQUE = 2 * 60_000;

export const registroVacio = (): RegistroDatos => ({ v: 1, horas: {}, ultima: null, avisos: {} });

export function sanearRegistro(crudo: unknown): RegistroDatos {
  const o = crudo as Partial<RegistroDatos> | null;
  const r = registroVacio();
  if (!o || typeof o !== "object" || o.v !== 1) return r;
  const bien = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
  for (const [h, b] of Object.entries(o.horas ?? {})) if (/^\d{1,7}$/.test(h) && Array.isArray(b) && b.length === 3 && b.every(bien)) r.horas[h] = [b[0], b[1], b[2]];
  const u = o.ultima;
  if (u && bien(u.en)) r.ultima = { en: u.en, arranque: bien(u.arranque) ? u.arranque : null, aparato: bien(u.aparato) ? u.aparato : null };
  for (const [k, v] of Object.entries(o.avisos ?? {})) if (typeof v === "string") r.avisos[k] = v;
  return r;
}

function sumar(r: RegistroDatos, cuenta: Cuenta, hora: number, bytes: number): void {
  (r.horas[hora] ??= [0, 0, 0])[CUENTAS.indexOf(cuenta)] += Math.round(bytes);
}

/** Reparte por igual entre las horas que toca: dentro de un tramo no se sabe cuándo se gastó. */
function repartir(r: RegistroDatos, cuenta: Cuenta, desde: number, hasta: number, bytes: number, primeraHora = 0): void {
  if (hasta <= desde) return sumar(r, cuenta, Math.floor(hasta / HORA), bytes);
  for (let h = Math.max(primeraHora, Math.floor(desde / HORA)); h * HORA < hasta; h++) {
    sumar(r, cuenta, h, (bytes * (Math.min(hasta, (h + 1) * HORA) - Math.max(desde, h * HORA))) / (hasta - desde));
  }
}

export function contarCompartido(r: RegistroDatos, bytes: number, ahora: number): void {
  sumar(r, "compartido", Math.floor(ahora / HORA), bytes);
}

/** Suma lo que dice Android. `false` si no traía nada nuevo. */
export function anotarLectura(r: RegistroDatos, l: LecturaMoviles): boolean {
  const { en, arranque, aparato, tramos } = l;
  if (en === null || (r.ultima && en <= r.ultima.en)) return false;
  if (tramos) {
    const desde = Math.floor(en / HORA) - DIAS_TRAMOS * 24;
    for (const [h, b] of Object.entries(r.horas)) if (Number(h) >= desde) b[1] = 0;
    // Un tramo dura unas dos horas y el último aún no ha acabado.
    for (const [ini, fin, bytes] of tramos) if (fin > desde * HORA && ini <= en) repartir(r, "starseed", ini, Math.min(fin, en), bytes, desde);
  }
  const u = r.ultima;
  // La primera vez no se sabe cuándo se gastó lo anterior: se cuenta desde ahora.
  if (arranque !== null && aparato !== null && u?.arranque != null && u.aparato !== null) {
    const mismo = Math.abs(arranque - u.arranque) < MISMO_ARRANQUE && aparato >= u.aparato;
    const nuevos = mismo ? aparato - u.aparato : aparato;
    const desde = mismo ? u.en : Math.max(arranque, u.en);
    if (nuevos > 0) repartir(r, "aparato", Math.max(desde, en - DIAS_GUARDADOS * DIA), en, nuevos);
  }
  r.ultima = { en, arranque, aparato };
  return true;
}

export function podar(r: RegistroDatos, ahora: number): void {
  const desde = Math.floor((ahora - DIAS_GUARDADOS * DIA) / HORA);
  for (const h of Object.keys(r.horas)) if (Number(h) < desde) delete r.horas[h];
}

/** Medianoche de hoy, o del día 1 de este mes, en la hora del aparato. */
export function inicioPeriodo(cada: Periodo, ahora: number): number {
  const d = new Date(ahora);
  return new Date(d.getFullYear(), d.getMonth(), cada === "mes" ? 1 : d.getDate()).getTime();
}

function sumaEntre(r: RegistroDatos, desde: number, hasta: number): [number, number, number] {
  const t: [number, number, number] = [0, 0, 0];
  for (let h = Math.ceil(desde / HORA); h * HORA < hasta; h++) {
    const b = r.horas[h];
    if (b) for (let i = 0; i < 3; i++) t[i] += b[i];
  }
  // Cada cuenta incluye a la anterior. Android puede ir un minuto por detrás de lo que cuenta la malla.
  t[1] = Math.max(t[0], t[1]);
  t[2] = Math.max(t[1], t[2]);
  return t;
}

/** Bytes gastados en lo que va de día o de mes. */
export function gastado(r: RegistroDatos, cuenta: Cuenta, cada: Periodo, ahora: number): number {
  return sumaEntre(r, inicioPeriodo(cada, ahora), ahora + 1)[CUENTAS.indexOf(cuenta)];
}

/** Las barras de la línea del tiempo: hoy de dos en dos horas, o un día por barra. */
export function barras(r: RegistroDatos, vista: Vista, ahora: number): Barra[] {
  const d = new Date(ahora);
  const dias = vista === "semana" ? 7 : 30;
  const corte = (i: number): number =>
    vista === "hoy" ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), i * 2).getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate() - dias + 1 + i).getTime();
  return Array.from({ length: vista === "hoy" ? 12 : dias }, (_, i) => {
    const [desde, hasta] = [corte(i), corte(i + 1)];
    const [compartido, starseed, aparato] = sumaEntre(r, desde, hasta);
    return { desde, hasta, compartido, starseed: starseed - compartido, aparato: aparato - starseed };
  });
}

/** `true` la primera vez que se pide esa clave: así cada aviso sale una sola vez. */
export function porPrimeraVez(r: RegistroDatos, aviso: string, clave: string): boolean {
  if (r.avisos[aviso] === clave) return false;
  r.avisos[aviso] = clave;
  return true;
}

const MB = 1024 ** 2;

export function textoDatos(bytes: number): string {
  const mb = bytes / MB;
  if (mb >= 1024) return `${(mb / 1024).toLocaleString("es", { maximumFractionDigits: 1 })} GB`;
  if (mb > 0 && mb < 0.1) return "menos de 0,1 MB";
  return `${mb.toLocaleString("es", { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}
