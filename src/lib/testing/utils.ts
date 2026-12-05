/**
 * Ayudas de ESPERA OBSERVABLE para pruebas de onboarding.
 *
 * Sustituyen las esperas estáticas (`await new Promise((r) => setTimeout(r, X))`)
 * por condiciones observables: el test espera a que la condición se cumpla y se
 * resuelve en cuanto ocurre, sin dormir un tiempo fijo que dependa de la máquina.
 *
 * El reloj se inyecta (`RelojEspera`) para que la lógica se pruebe en Node con
 * un reloj falso: entrada → salida, sin red, sin disco y sin temporizadores
 * reales. En las pruebas de componentes se usa `RELOJ_REAL`.
 */

/** Plazo máximo y frecuencia de comprobación, en milisegundos. */
export type OpcionesEspera = {
  /** Plazo máximo de espera (defecto: 5000 ms). */
  timeoutMs?: number;
  /** Frecuencia de comprobación (defecto: 50 ms). */
  intervaloMs?: number;
};

/** Reloj mínimo que necesita la espera; inyectable para probarla sin tiempo real. */
export type RelojEspera = {
  ahora: () => number;
  dormir: (ms: number) => Promise<void>;
};

/** Reloj de pared con `setTimeout`; el que usan las pruebas reales. */
export const RELOJ_REAL: RelojEspera = {
  ahora: () => Date.now(),
  dormir: (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
};

/**
 * Normaliza las opciones y rechaza valores que dejarían la espera en bucle:
 * un intervalo de 0 haría un sondeo sin pausa.
 */
export function opcionesAnte(opciones: OpcionesEspera = {}): Required<OpcionesEspera> {
  const timeoutMs = opciones.timeoutMs ?? 5000;
  const intervaloMs = opciones.intervaloMs ?? 50;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new Error(`Plazo de espera no válido: ${timeoutMs}`);
  }
  if (!Number.isFinite(intervaloMs) || intervaloMs < 1) {
    throw new Error(`Intervalo de espera no válido: ${intervaloMs}`);
  }
  return { timeoutMs, intervaloMs };
}

/**
 * Espera hasta que `condicion` devuelva algo que no sea `null`/`undefined` y
 * devuelve ese valor (el elemento aparecido, el estado nuevo, la promesa ya
 * resuelta…). `0`, `false` y `""` SÍ cuentan como condición cumplida.
 */
export async function hastaQue<T>(
  condicion: () => T | null | undefined,
  opciones?: OpcionesEspera,
  reloj: RelojEspera = RELOJ_REAL,
): Promise<T> {
  const { timeoutMs, intervaloMs } = opcionesAnte(opciones);
  const limite = reloj.ahora() + timeoutMs;
  for (;;) {
    const valor = condicion();
    if (valor !== null && valor !== undefined) return valor;
    if (reloj.ahora() >= limite) {
      throw new Error(`La condición no se cumplió en ${timeoutMs} ms`);
    }
    await reloj.dormir(intervaloMs);
  }
}

/**
 * Espera hasta que `obtener` devuelva `null`/`undefined` (la ventana que se
 * cierra, la Bienvenida que se retira). Es la cara contraria de `hastaQue`.
 */
export async function hastaQueYaNo<T>(
  obtener: () => T | null | undefined,
  opciones?: OpcionesEspera,
  reloj: RelojEspera = RELOJ_REAL,
): Promise<void> {
  const { timeoutMs, intervaloMs } = opcionesAnte(opciones);
  const limite = reloj.ahora() + timeoutMs;
  for (;;) {
    const valor = obtener();
    if (valor === null || valor === undefined) return;
    if (reloj.ahora() >= limite) {
      throw new Error(`El elemento siguió presente tras ${timeoutMs} ms`);
    }
    await reloj.dormir(intervaloMs);
  }
}
