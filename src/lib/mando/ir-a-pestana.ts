/** Pide a la consola de MetaGenesis que abra una sección. Devuelve false si la consola aún no está montada. */
export const EVENTO_IR_A_PESTANA = "mando:ir-a-pestana";

export function irAPestana(id: string): boolean {
    return !window.dispatchEvent(new CustomEvent(EVENTO_IR_A_PESTANA, { detail: id, cancelable: true }));
}
