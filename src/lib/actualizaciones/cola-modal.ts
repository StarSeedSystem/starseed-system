/**
 * ════════════════════════════════════════════════════════════════════════════
 * (ACT1129) UNA sola ventana a la vez. Lógica PURA de la cola de «Hay una versión nueva».
 *
 * Si otro diálogo modal (la bienvenida, un ajuste, una confirmación…) está abierto, el aviso de versión
 * ESPERA: no se monta hasta que ese modal se cierre. Una vez mostrada, la ventana no se retira sola
 * (que no desaparezca mientras alguien la lee). Se detecta de forma genérica, sin conocer cada modal.
 * ════════════════════════════════════════════════════════════════════════════
 */

/** Cualquier ventana modal: Radix/ARIA o el contenido registrado por `ui/dialog`. */
export const SELECTOR_MODAL = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [data-ss-modal-content]';
/** Marca de la propia ventana de versión (no cuenta como «otro modal»). */
export const ATRIBUTO_PROPIO = "data-aviso-version";

export type Muestra = "mostrar" | "esperar";

/** ¿Se muestra el aviso ahora o espera su turno? Pura. */
export function decidirMuestra(e: { hayOtroModal: boolean; yaMostrada: boolean }): Muestra {
  if (e.yaMostrada) return "mostrar";
  return e.hayOtroModal ? "esperar" : "mostrar";
}

/** ¿Hay en el documento una ventana modal que no sea la de versión y esté visible? */
export function hayOtroModal(doc: Pick<Document, "querySelectorAll"> | null | undefined): boolean {
  if (!doc) return false;
  let nodos: ArrayLike<Element>;
  try {
    nodos = doc.querySelectorAll(SELECTOR_MODAL);
  } catch {
    return false;
  }
  for (const n of Array.from(nodos)) {
    if (n.hasAttribute(ATRIBUTO_PROPIO) || n.closest(`[${ATRIBUTO_PROPIO}]`)) continue;
    if (n.getAttribute("data-state") === "closed" || n.getAttribute("aria-hidden") === "true") continue;
    if ((n as HTMLElement).hidden) continue;
    return true;
  }
  return false;
}
