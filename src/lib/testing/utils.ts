import { waitFor as TLWaitFor } from "@testing-library/react";

/**
 * Espera a que una condición observable se cumpla en pruebas de onboarding.
 * Reemplaza los temporizadores estáticos (`await new Promise(r => setTimeout(r, X))`)
 * con esperas basadas en condiciones observables (p.ej., aparición de elementos, cambio de estado).
 *
 * @param condition Función que devuelve un valor cuando la condición está satisfecha, o lanza/retorna null/undefined si no
 * @param options Opciones para @testing-library/react's waitFor
 * @returns Promise que se resuelve con el valor cuando la condición se cumple
 *
 * @example
 * await esperarCondicion(() => {
 *   const el = screen.queryByRole("button", { name: "Continuar" });
 *   if (!el) throw new Error("No encontrado");
 *   return el;
 * });
 */
export async function esperarCondicion<T>(
  condition: () => T | null | undefined,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<T> {
  return await TLWaitFor(
    () => {
      const result = condition();
      if (result === null || result === undefined) {
        throw new Error("Condición no satisfecha aún");
      }
      return result;
    },
    options,
  );
}

/**
 * Espera a que un elemento del DOM aparezca y lo devuelve.
 *
 * @param getElement Función que encuentra el elemento (usar queries de testing-library)
 * @param options Opciones para @testing-library/react's waitFor
 * @returns El elemento encontrado
 *
 * @example
 * const button = await esperarElemento(() => screen.getByRole("button", { name: "Empezar" }));
 * const dialog = await esperarElemento(() => screen.findByRole("dialog"));
 */
export async function esperarElemento<TElement extends Element>(
  getElement: () => TElement | null | undefined,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<TElement> {
  return await TLWaitFor(
    () => {
      const element = getElement();
      if (!element) {
        throw new Error("Elemento no encontrado aún");
      }
      return element;
    },
    options,
  );
}

/**
 * Espera a que un valor de estado cambie a un valor específico.
 *
 * @param getState Función que devuelve el valor actual del estado
 * @param expectedValue El valor esperado
 * @param options Opciones para @testing-library/react's waitFor
 *
 * @example
 * await esperarEstado(() => profileSaved, true);
 * await esperarEstado(() => currentStep, 2);
 */
export async function esperarEstado<T>(
  getState: () => T,
  expectedValue: T,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<void> {
  await TLWaitFor(
    () => {
      const actual = getState();
      if (actual !== expectedValue) {
        throw new Error(`Estado no es ${expectedValue}. Actual: ${actual}`);
      }
    },
    options,
  );
}

/**
 * Espera a que una promesa se resuelva (útil para operaciones asíncronas en tests).
 * Nota: En tests, preferir `await act(async () => { await promise })` o `waitFor` con side effects observables.
 *
 * @param promiseFn Función que retorna la promesa a esperar
 * @param options Opciones para @testing-library/react's waitFor
 *
 * @example
 * await esperarPromesa(async () => {
 *   await guardarPerfil({ fullName: "Ana", handle: "ana" });
 *   return true;
 * });
 */
export async function esperarPromesa<T>(
  promiseFn: () => Promise<T>,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<T> {
  let resolved = false;
  let result: T;
  let error: Error | null = null;

  const promise = promiseFn().then(
    (r) => { resolved = true; result = r; },
    (e) => { resolved = true; error = e; },
  );

  await TLWaitFor(
    () => {
      if (!resolved) {
        throw new Error("Promesa no resuelta aún");
      }
      if (error) throw error;
      return result!;
    },
    options,
  );

  return result!;
}
