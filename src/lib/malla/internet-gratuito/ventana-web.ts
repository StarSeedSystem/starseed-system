/**
 * La ventana de bienvenida en la web (`/internet`) y su enlace con el nodo que presta el Wi-Fi (INT1222 §4).
 *
 * El nodo manda aquí a quien se conecta con `#ficha=…&kbps=…`. Va en el fragmento para que la ficha no llegue al
 * servidor de la web ni a sus registros. Para abrir internet se vuelve al nodo con un enlace normal: una página con
 * candado no puede enviarle un formulario sin que el navegador avise. La dirección del nodo es fija y nunca se lee
 * de la URL, así que un enlace trucado no puede llevar a otro sitio. Módulo puro.
 */

export const PUERTA_NODO = "http://10.83.0.1";
export const FICHA_VALIDA = /^[\w-]{32}$/;
/** Adónde vuelve quien entró o creó su cuenta desde la ventana de un nodo. */
export const VOLVER_DE_LA_CUENTA = "/internet?listo=1";

export interface VisitaDesdeNodo {
    /** Permiso de un solo uso que el nodo dio a ESTE aparato. */
    ficha: string;
    /** Velocidad que ofrece a quien no tiene StarSeed OS, si la dijo. */
    kbps: number | null;
}

/** Lo que mandó el nodo, o `null` si la página se abrió por internet normal. */
export function leerVisita(fragmento: string): VisitaDesdeNodo | null {
    const p = new URLSearchParams(fragmento.replace(/^#/, ""));
    const ficha = p.get("ficha") ?? "";
    if (!FICHA_VALIDA.test(ficha)) return null;
    const kbps = Number(p.get("kbps"));
    return { ficha, kbps: Number.isFinite(kbps) && kbps > 0 && kbps <= 1_000_000 ? kbps : null };
}

/** El enlace que acepta las condiciones en el nodo y abre internet; con `ir`, sigue a instalar o abre la app. */
export function enlaceAceptar(visita: VisitaDesdeNodo, ir?: "instalar" | "abrir"): string {
    return `${PUERTA_NODO}/aceptar?condiciones=si&ficha=${visita.ficha}${ir ? `&ir=${ir}` : ""}`;
}

/* La visita se guarda en la pestaña mientras la persona entra o crea su cuenta, para acabar de conectarla a la vuelta. */
export const CLAVE_VISITA = "starseed.internet.visita";

export function guardarVisita(visita: VisitaDesdeNodo): void {
    try {
        window.sessionStorage.setItem(CLAVE_VISITA, `ficha=${visita.ficha}&kbps=${visita.kbps ?? ""}`);
    } catch {
        /* sin almacenamiento: a la vuelta puede conectarse con el botón gratuito */
    }
}

/** La devuelve una sola vez. */
export function recogerVisita(): VisitaDesdeNodo | null {
    try {
        const v = window.sessionStorage.getItem(CLAVE_VISITA) ?? "";
        window.sessionStorage.removeItem(CLAVE_VISITA);
        return leerVisita(v);
    } catch {
        return null;
    }
}
