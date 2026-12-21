/**
 * Tolerancia del puntero para Freefall "tu entrada gana"
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallClient/InputTap.swift` (solo escucha, nunca traga eventos),
 * `app/Sources/FreefallCore/Safety.swift` (`KillSwitch`: Esc Esc en 1 s, siempre activo;
 * `InputArbiter` y tolerancia del puntero) e `InjectedInput.swift`
 * (los eventos sintéticos no cuentan como de la persona).
 *
 * Umbrales Freefall:
 *   - Sensible: 10 px → pausa
 *   - Estándar: 3 eventos de 1 px en 250 ms → no pausa; desplazamiento de 40 px → pausa
 *   - Asistida: 60 px repartidos en temblor (ida y vuelta) → no pausa;
 *     150 px en una dirección → pausa; solo pausa con desplazamiento claro
 *   - Gracia de 300 ms tras cada acción del agente: el movimiento no cuenta
 */

let ultimaAccionAgente = 0;

export function setUltimaAccionAgente(ts: number): void {
  ultimaAccionAgente = ts;
}

export function debePausar(
  movimientos: { t: number; x: number; y: number }[],
  tolerancia: "sensible" | "estandar" | "asistida" = "estandar"
): boolean {
  const ahora = Date.now();

  // Gracia de 300 ms tras la última acción del agente: el movimiento no cuenta
  if (ahora - ultimaAccionAgente < 300) {
    return false;
  }

  if (movimientos.length === 0) {
    return false;
  }

  const ventana = {
    sensible: 100,
    estandar: 250,
    asistida: 500,
  }[tolerancia];

  const window = movimientos.filter((m) => ahora - m.t <= ventana);

  if (window.length === 0) {
    return false;
  }

  switch (tolerancia) {
    case "sensible": {
      for (const m of window) {
        const dist = Math.hypot(m.x, m.y);
        if (dist >= 10) {
          return true;
        }
      }
      return false;
    }

    case "estandar": {
      if (window.length >= 2) {
        let distAcc = 0;
        for (let i = 1; i < window.length; i++) {
          distAcc += Math.hypot(window[i].x - window[i - 1].x, window[i].y - window[i - 1].y);
        }
        const netX = window[window.length - 1].x - window[0].x;
        const netY = window[window.length - 1].y - window[0].y;
        const netDist = Math.hypot(netX, netY);
        if (distAcc >= 40 || netDist >= 40) {
          return true;
        }
      } else if (window.length === 1) {
        const dist = Math.hypot(window[0].x, window[0].y);
        if (dist >= 40) {
          return true;
        }
      }
      return false;
    }

    case "asistida": {
      let distTotal = 0;
      for (let i = 1; i < window.length; i++) {
        distTotal += Math.hypot(
          window[i].x - window[i - 1].x,
          window[i].y - window[i - 1].y
        );
      }
      const netX = window[window.length - 1].x - window[0].x;
      const netY = window[window.length - 1].y - window[0].y;
      const netDist = Math.hypot(netX, netY);

      if (netDist >= 150) {
        return true;
      }
      if (distTotal >= 60 && netDist < 60) {
        return false;
      }
      return false;
    }
  }
}