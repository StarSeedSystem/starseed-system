/**
 * Cuánto ofrece el nodo en cada momento (INT1222-T) · contrato: architecture/internet-gratuito-malla-1222.md §2. Puro.
 *
 * Una conexión no dice cuánto le queda libre, pero se le nota: cuando la gente de la casa la llena, las respuestas tardan
 * más. Entonces el nodo ofrece la mitad, y otra vez la mitad si sigue llena. Al vaciarse vuelve a subir poco a poco.
 */

/** Lo que tiene que retrasarse una respuesta, sobre lo mejor visto, para dar la conexión por llena. */
export const RETRASO_MS = 40;
/** La mejor respuesta se recuerda una hora: con menos, una descarga larga acabaría pareciendo lo normal. */
const MEMORIA_MS = 3_600_000;

/** Lo que se ofrece siempre, aunque la casa lo necesite todo: da para mensajes y para no perder lo que estaba abierto. */
export const minimoDe = (maximo) => Math.min(maximo, Math.max(256, Math.round(maximo / 10)));

export function crearRitmo({ ahora = () => Date.now() } = {}) {
  /** minuto → la respuesta más rápida de ese minuto, en ms */
  const mejores = new Map();
  let parte = 1;
  let seguidas = 0;
  return {
    /** @param {number | null} ms lo que tardó la respuesta más rápida de una tanda; `null` si no contestó nadie. */
    anotar(ms) {
      const minuto = Math.floor(ahora() / 60_000);
      for (const m of mejores.keys()) if ((minuto - m) * 60_000 > MEMORIA_MS) mejores.delete(m);
      // Hay redes que no contestan nunca a esta pregunta: ahí el límite se queda fijo.
      if (ms === null && !mejores.size) return;
      const llena = ms === null || (mejores.size > 0 && ms - Math.min(...mejores.values()) > RETRASO_MS);
      if (ms !== null) mejores.set(minuto, Math.min(ms, mejores.get(minuto) ?? Infinity));
      seguidas = llena ? seguidas + 1 : 0;
      // Una sola respuesta lenta puede ser la antena: hacen falta dos seguidas.
      if (seguidas >= 2) parte = Math.max(0.05, parte / 2);
      else if (!llena) parte = Math.min(1, parte + 0.05);
    },
    /** `prestado`: lo que el mismo nodo ya está dando por la app o a otros nodos. Es la misma conexión: se cuenta junto. */
    ofrece: (maximo, prestado = 0) => Math.max(minimoDe(maximo), Math.round(Math.min(maximo * parte, maximo - prestado))),
    /** Otra salida a internet tiene otros tiempos. */
    olvidar() {
      mejores.clear();
      parte = 1;
      seguidas = 0;
    },
  };
}
