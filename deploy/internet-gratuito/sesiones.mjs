/**
 * Sesiones del Wi-Fi gratuito (INT1222) · contrato: architecture/internet-gratuito-malla-1222.md §4. Puro.
 *
 * Una sesión dura mientras el aparato siga conectado. Cada nodo guarda las suyas en memoria: nada al disco.
 */

export const NIVELES = ["invitado", "instalado"];
/** Ausencia que se perdona: cambiar de nodo o apagar la pantalla un momento no reabre la ventana. */
export const GRACIA_MS = 60_000;
const MAX_SESIONES = 2000;

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
export const macValida = (m) => typeof m === "string" && MAC.test(m);

export function crearSesiones({ ahora = () => Date.now(), graciaMs = GRACIA_MS } = {}) {
  /** mac → { ip, nivel, vista } */
  const s = new Map();
  return {
    aceptar(mac, ip, nivel = "invitado") {
      if (!macValida(mac) || !NIVELES.includes(nivel)) return false;
      if (!s.has(mac) && s.size >= MAX_SESIONES) return false;
      const previo = s.get(mac)?.nivel;
      s.set(mac, { ip, nivel: previo === "instalado" ? previo : nivel, vista: ahora() });
      return true;
    },
    olvidar: (mac) => s.delete(mac),
    de: (mac) => s.get(mac) ?? null,
    /** Lo que se contesta a un nodo vecino: solo si aceptó. El nivel no viaja: la prioridad se demuestra en cada nodo. */
    aceptoAqui: (mac) => s.has(mac),
    /**
     * `presentes`: Map mac → ip de los aparatos que este nodo ve AHORA. Devuelve las sesiones caducadas (ya borradas)
     * y las que cambiaron de IP. `null` = no se pudo mirar: no se caduca a nadie por un fallo nuestro.
     */
    revisar(presentes) {
      const fuera = [];
      const movidas = [];
      if (!presentes) return { fuera, movidas };
      const t = ahora();
      for (const [mac, x] of s) {
        const ip = presentes.get(mac);
        if (ip !== undefined) {
          x.vista = t;
          if (ip && ip !== x.ip) {
            movidas.push({ mac, antes: x.ip, ip, nivel: x.nivel });
            x.ip = ip;
          }
        } else if (t - x.vista > graciaMs) {
          s.delete(mac);
          fuera.push({ mac, ...x });
        }
      }
      return { fuera, movidas };
    },
    todas: () => [...s].map(([mac, x]) => ({ mac, ...x })),
    vaciar: () => s.clear(),
  };
}

/** Rutas con las que cada sistema mira si hay ventana de bienvenida. Solo para el registro: todas se redirigen igual. */
export const SONDAS = ["/generate_204", "/gen_204", "/hotspot-detect.html", "/connecttest.txt", "/ncsi.txt", "/canonical.html", "/success.txt", "/check_network_status.txt"];

/** Respuesta del API de RFC 8908. */
export function estadoCaptivo(sesion, portal) {
  return sesion ? { captive: false, "user-portal-url": portal } : { captive: true, "user-portal-url": portal };
}
