/**
 * Un solo agente actúa en cada neurona a la vez (`acting.lock` de Freefall).
 *
 * Una sesión que mueve el puntero o teclea de verdad (modos «conducir» y «fondo»; nunca el ensayo ni la
 * guía) toma el cerrojo de su neurona mientras actúa. Otra sesión que quiera actuar en la misma neurona
 * se niega a empezar con «otro agente está actuando»: dos agentes tecleando en la misma pantalla se
 * pelean por ella, y un modelo que escribiera una orden de control en una terminal no puede arrancar un
 * segundo agente a espaldas del primero.
 *
 * En Freefall el cerrojo es un `flock` sobre un archivo fijo por usuario. Aquí es un registro por neurona
 * dentro del proceso (una pestaña de StarSeed); el registro es inyectable para las pruebas y para el
 * futuro cerrojo entre pestañas o nativo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `safety/acting.py`.
 */

/** El mensaje corto (español) que recibe la sesión que llega tarde. */
export const MENSAJE_OTRO_AGENTE =
  "Otro agente está actuando en esta neurona. Páralo primero (Esc dos veces o Parar) y vuelve a intentarlo.";

/** El mismo mensaje en inglés, para el registro y el planificador. */
export const MENSAJE_OTRO_AGENTE_EN =
  "Another agent is acting on this neuron. Stop it first (Esc twice, or Stop), then try again.";

/** Quién tiene el cerrojo de una neurona. */
export interface TitularBloqueo {
  /** Id de la sesión que actúa. */
  sesion: string;
  /** Desde cuándo (ms del reloj del registro). */
  desde: number;
}

/** Suelta el cerrojo. Llamarla dos veces no hace nada; nunca suelta el de otra sesión. */
export type SoltarBloqueo = () => void;

export interface RegistroBloqueos {
  /** Toma el cerrojo de `neurona` para `sesion`; `null` si otra sesión lo tiene. Volver a tomarlo la misma sesión vale. */
  tomar(neurona: string, sesion: string): SoltarBloqueo | null;
  /** Quién actúa ahora en `neurona`, o `null`. */
  titular(neurona: string): TitularBloqueo | null;
}

/** Un registro de cerrojos en memoria (uno por proceso). */
export function crearRegistroBloqueos(reloj: () => number = () => Date.now()): RegistroBloqueos {
  const titulares = new Map<string, TitularBloqueo>();
  return {
    tomar(neurona, sesion) {
      const clave = String(neurona || "esta-neurona");
      const actual = titulares.get(clave);
      if (actual && actual.sesion !== sesion) return null;
      if (!actual) titulares.set(clave, { sesion, desde: reloj() });
      let suelto = false;
      return () => {
        if (suelto) return;
        suelto = true;
        const t = titulares.get(clave);
        if (t && t.sesion === sesion) titulares.delete(clave);
      };
    },
    titular(neurona) {
      return titulares.get(String(neurona || "esta-neurona")) ?? null;
    },
  };
}

/** El registro de esta pestaña: todas las sesiones de control directo lo comparten. */
export const BLOQUEOS_NEURONA: RegistroBloqueos = crearRegistroBloqueos();

/** ¿Toma el cerrojo una sesión en este modo? Solo cuando manda entrada real (`acting()` de Freefall). */
export function modoActua(modo: string): boolean {
  return modo === "conducir" || modo === "fondo";
}
