/**
 * Utilidades de testing para reemplazar esperas estáticas (setTimeout, new Promise)
 * con condiciones observables usando waitFor de Testing Library.
 */

import { waitFor } from "@testing-library/react";

/**
 * Espera a que un elemento aparezca en el DOM.
 * Reemplaza patterns como: await new Promise(r => setTimeout(r, ms)) seguido de queries.
 */
export async function esperarElemento(
    selector: string | ((() => HTMLElement | null) | undefined),
): Promise<HTMLElement | null> {
    return waitFor(() => {
        if (typeof selector === "function") {
            return selector();
        }
        const elemento = document.querySelector(selector) as HTMLElement | null;
        return elemento;
    });
}

/**
 * Espera a que aparezca un texto en el DOM.
 * Reemplaza patterns de búsqueda de texto después de delays fijos.
 */
export async function esperarTexto(
    texto: string | RegExp,
): Promise<HTMLElement> {
    return waitFor(() => {
        const elemento =
            texto instanceof RegExp
                ? document.querySelector(`*:where(*:not(.sr-only)):has-text(${texto.source})`) as HTMLElement
                : document.querySelector(`*:has-text("${texto}")`) as HTMLElement;
        if (!elemento) {
            throw new Error(`Texto no encontrado: ${texto}`);
        }
        return elemento;
    });
}

/**
 * Espera a que una condición sea verdadera.
 * Reemplaza: await waitFor(() => expect(condicion).toBe(true))
 */
export async function esperarCondicion(
    condicion: () => boolean | Promise<boolean>,
): Promise<void> {
    return waitFor(async () => {
        const resultado = await condicion();
        if (!resultado) {
            throw new Error("Condición no cumplida");
        }
    });
}

/**
 * Espera a que termine o empiece una animación CSS.
 * Reemplaza delays fijos después de trigger animations.
 */
export async function esperarAnimacion(
    estado: "animacion" | "estable",
    elemento?: HTMLElement | null,
): Promise<void> {
    const target = elemento ?? (document.activeElement as HTMLElement | null);
    if (!target) return;

    const estaAnimado = (el: HTMLElement | null): boolean => {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        return (
            style.animationName !== "none" ||
            style.transitionDuration !== "0ms" ||
            parseFloat(style.transitionDuration) > 0
        );
    };

    if (estado === "animacion") {
        await waitFor(() => {
            if (!estaAnimado(target)) {
                throw new Error("No hay animación");
            }
        });
    } else {
        await waitFor(() => {
            if (estaAnimado(target)) {
                throw new Error("Aún animado");
            }
        });
    }
}

/**
 * Espera a que se dispare un evento en el window/document.
 * Reemplaza listeners con setTimeout polling.
 */
export async function esperarEvento(
    tipo: string,
    listener: (e: Event) => void,
    opciones?: { timeout?: number },
): Promise<void> {
    const timeout = opciones?.timeout ?? 5000;
    await waitFor(
        () => {
            const disparado = new Promise<boolean>((resolve) => {
                const on = (e: Event) => {
                    listener(e);
                    resolve(true);
                };
                ;(window as any).addEventListener(tipo, on, { once: true });
                setTimeout(() => {
                    resolve(false);
                }, timeout);
            });
            return disparado;
        },
        { timeout },
    );
}

/**
 * Pausa controlada.
 * Proporciona una alternativa tipada a setTimeout puro para migración gradual.
 */
export function pausa(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Espera a que un componente termine su renderizado.
 * Útil después de operaciones async que trigger re-renders.
 */
export async function esperarRenderizado(
    callback: () => boolean | HTMLElement | null,
): Promise<HTMLElement | null> {
    return waitFor(() => {
        const resultado = callback();
        if (!resultado) throw new Error("Renderizado no completado");
        // Retornamos el elemento si es HTMLElement, o null si es boolean false
        return (resultado as HTMLElement | null);
    });
}

/**
 * Espera a que cambie un valor.
 * Útil para estado que se actualiza async.
 */
export async function esperarCambio(
    valorAnterior: unknown,
    valorActual: (v: unknown) => boolean,
): Promise<unknown> {
    return waitFor(() => {
        if (!valorActual(valorAnterior)) {
            throw new Error("Cambio no detectado");
        }
        return valorAnterior;
    });
}

/**
 * Espera a que un elemento desaparezca del DOM.
 * Útil para limpiar estado entre tests.
 */
export async function esperarDesaparicion(
    selector: string,
): Promise<void> {
    return waitFor(() => {
        const elemento = document.querySelector(selector);
        if (elemento) {
            throw new Error("Aún visible");
        }
    });
}

/**
 * Espera a que un elemento tenga o elimine una clase CSS.
 */
export async function esperarClase(
    elemento: Element,
    clases: string | string[],
    action: "existir" | "eliminar",
): Promise<void> {
    const listaClases = Array.isArray(clases) ? clases : Array.from(new Set(clases.split(" ")));

    return waitFor(() => {
        const tieneClase = listaClases.some((clase) =>
            (elemento as HTMLElement).classList.contains(clase),
        );

        if (action === "existir" && !tieneClase) {
            throw new Error("Clase no encontrada");
        }
        if (action === "eliminar" && tieneClase) {
            throw new Error("Clase aún presente");
        }
    });
}

/**
 * Espera a que un elemento tenga una propiedad específica.
 */
export async function esperarPropiedad(
    elemento: HTMLElement,
    prop: string,
    valor: unknown,
): Promise<void> {
    return waitFor(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if ((elemento as any)[prop] !== valor) {
            throw new Error(`Propiedad ${prop} no alcanzó el valor esperado`);
        }
    });
}

/**
 * Espera a que una llamada a API complete o esté disponible.
 */
export async function esperarApi(
    condicion: () => Promise<boolean>,
): Promise<void> {
    return waitFor(async () => {
        const resultado = await condicion();
        if (!resultado) {
            throw new Error("API no disponible");
        }
    });
}

/**
 * Espera a que un elemento en el DOM global tenga un estado específico.
 * Útil para estados almacenados en atributos data-*.
 */
export async function esperarEstadoGlobal(
    selector: string,
    property: string,
    expectedValue: unknown,
): Promise<void> {
    return waitFor(() => {
        const elemento = document.querySelector(selector);
        if (!elemento) throw new Error("Elemento no encontrado");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if ((elemento as any)[property] !== expectedValue) {
            throw new Error(`Propiedad ${property} no alcanzó el valor esperado`);
        }
    });
}