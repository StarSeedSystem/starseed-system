/**
 * Puente «Conversar con Astraura» (SEL1128).
 *
 * Los eventos `starseed:inject-chat` y `aurora:inject-text` se emitían desde varios menús pero
 * NADIE los escuchaba: el chat se abría vacío. Este puente los hace reales: guarda el texto
 * pendiente (el chat puede no estar montado aún cuando se pide abrirlo), avisa a los que ya
 * escuchan y abre el Exocórtex. El chat lo recoge al montarse (`tomarTextoPendiente`) o al
 * recibir el evento (`escucharTextoParaChat`).
 */
import { AURORA_EXOCORTEX_OPEN_EVENT } from "@/lib/aurora/aurora-orb-bus";

export const EVENTO_TEXTO_PARA_CHAT = "starseed:inject-chat";
/** Nombre histórico que también emiten el Finder y el menú de mensajes. */
export const EVENTO_TEXTO_PARA_CHAT_HISTORICO = "aurora:inject-text";

let pendiente: string | null = null;

/** Deja `texto` en el chat de Astraura y lo abre. */
export function conversarConAstraura(texto: string): boolean {
  if (typeof window === "undefined") return false;
  pendiente = texto;
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_TEXTO_PARA_CHAT, { detail: { text: texto } }));
    window.dispatchEvent(new CustomEvent(AURORA_EXOCORTEX_OPEN_EVENT, { detail: { text: texto } }));
    return true;
  } catch {
    return false;
  }
}

/** Entrega (una sola vez) el texto que estaba esperando a que el chat se montara. */
export function tomarTextoPendiente(): string | null {
  const t = pendiente;
  pendiente = null;
  return t;
}

/** El chat se suscribe aquí; recibe el texto de cualquiera de los dos nombres de evento. */
export function escucharTextoParaChat(alRecibir: (texto: string) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const manejador = (e: Event) => {
    const detalle = (e as CustomEvent<{ text?: unknown }>).detail;
    const texto = typeof detalle?.text === "string" ? detalle.text : "";
    if (!texto) return;
    pendiente = null;
    alRecibir(texto);
  };
  window.addEventListener(EVENTO_TEXTO_PARA_CHAT, manejador);
  window.addEventListener(EVENTO_TEXTO_PARA_CHAT_HISTORICO, manejador);
  return () => {
    window.removeEventListener(EVENTO_TEXTO_PARA_CHAT, manejador);
    window.removeEventListener(EVENTO_TEXTO_PARA_CHAT_HISTORICO, manejador);
  };
}
