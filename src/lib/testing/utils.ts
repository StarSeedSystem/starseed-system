import { waitFor as TLWaitFor, screen } from "@testing-library/react";

/**
 * Espera a que una condición observable se cumpla en pruebas de onboarding.
 * Reemplaza los temporizadores estáticos (`await new Promise(r => setTimeout(r, X))`)
 * con esperas basadas en condiciones observables (p.ej., aparición de elementos, cambio de estado).
 *
 * @param condition Función que devuelve un valor cuando la condición está satisfecha, o lanza error/null/undefined si no
 * @param options Opciones para @testing-library/react's waitFor
 * @returns Promise que se resuelve con el valor cuando la condición se cumple
 *
 * @example
 * await esperar(() => screen.getByRole("button", { name: "Empezar" }));
 * await esperar(() => { if (profileSaved) return true; throw new Error("no listo"); });
 */
export async function esperar<T>(
  condition: () => T,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<T> {
  return await TLWaitFor(condition, options);
}

/**
 * Espera a que un elemento del DOM aparezca y lo devuelve.
 *
 * @param getByFn Función de testing-library para encontrar el elemento (ej. screen.getByRole, screen.getByTestId)
 * @param options Opciones para @testing-library/react's waitFor
 * @returns El elemento encontrado
 *
 * @example
 * const button = await esperarElemento(() => screen.getByRole("button", { name: "Empezar" }));
 * const dialog = await esperarElemento(() => screen.getByTestId("ventana-bienvenida"));
 */
export async function esperarElemento<TElement extends Element = Element>(
  getByFn: () => TElement,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<TElement> {
  return await TLWaitFor(getByFn, options);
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
 * await esperarEstado(() => handleState, "ok");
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
 * Espera a que una promesa se resuelva y devuelve su resultado.
 * Útil para operaciones asíncronas en tests que no dependen de tiempos fijos.
 *
 * @param promiseFn Función que devuelve una promesa o valor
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
  let result: T | undefined;
  await TLWaitFor(
    async () => {
      result = await promiseFn();
    },
    options,
  );
  return result!;
}

/**
 * Espera a que un elemento desaparezca del DOM.
 *
 * @param queryFn Función de testing-library para buscar el elemento (ej. screen.queryByRole, screen.queryByTestId)
 * @param options Opciones para @testing-library/react's waitFor
 *
 * @example
 * await esperarDesaparicion(() => screen.queryByTestId("loading"));
 * await esperarDesaparicion(() => screen.queryByRole("dialog"));
 */
export async function esperarDesaparicion<TElement extends Element = Element>(
  queryFn: () => TElement | null,
  options?: Parameters<typeof TLWaitFor>[1],
): Promise<void> {
  await TLWaitFor(
    () => {
      const element = queryFn();
      if (element !== null) {
        throw new Error("Elemento todavía presente");
      }
    },
    options,
  );
}
