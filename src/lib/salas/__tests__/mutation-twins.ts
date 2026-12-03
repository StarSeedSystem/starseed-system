import { vi } from "vitest";

type TestFn = () => Promise<void> | void;

interface MutationTwin {
  nombreFix: string;
  testOriginal: TestFn;
  fixDesactivado: boolean;
}

const mutationTwins: MutationTwin[] = [];

export function mutationTwin(nombreFix: string, testOriginal: TestFn): TestFn {
  const twin: MutationTwin = {
    nombreFix,
    testOriginal,
    fixDesactivado: false,
  };
  mutationTwins.push(twin);

  return async () => {
    if (twin.fixDesactivado) {
      try {
        await testOriginal();
        throw new Error(
          `MUTATION TWIN FALLÓ: test "${nombreFix}" pasó con el fix desactivado. El test no detecta la regresión.`
        );
      } catch (e) {
        if (e instanceof Error && e.message.includes("MUTATION TWIN FALLÓ")) {
          throw e;
        }
      }
    } else {
      await testOriginal();
    }
  };
}

export function desactivarFix(nombreFix: string): void {
  const twin = mutationTwins.find((t) => t.nombreFix === nombreFix);
  if (twin) {
    twin.fixDesactivado = true;
  }
}

export function activarFix(nombreFix: string): void {
  const twin = mutationTwins.find((t) => t.nombreFix === nombreFix);
  if (twin) {
    twin.fixDesactivado = false;
  }
}

export function desactivarTodosLosFixes(): void {
  mutationTwins.forEach((t) => (t.fixDesactivado = true));
}

export function activarTodosLosFixes(): void {
  mutationTwins.forEach((t) => (t.fixDesactivado = false));
}

export function obtenerEstadoMutationTwins(): MutationTwin[] {
  return mutationTwins.map((t) => ({ ...t }));
}

export function limpiarMutationTwins(): void {
  mutationTwins.length = 0;
}

export function verificarMutationTwins(): { pasado: string[]; fallado: string[] } {
  const pasado: string[] = [];
  const fallado: string[] = [];

  for (const twin of mutationTwins) {
    const previo = twin.fixDesactivado;
    twin.fixDesactivado = true;
    try {
      twin.testOriginal();
      fallado.push(twin.nombreFix);
    } catch {
      pasado.push(twin.nombreFix);
    } finally {
      twin.fixDesactivado = previo;
    }
  }

  return { pasado, fallado };
}

export function crearMockFix<T extends (...args: unknown[]) => unknown>(
  fnOriginal: T,
  nombreFix: string
): ((...args: unknown[]) => ReturnType<T>) & { __mutationTwin: { desactivar: () => void; activar: () => void } } {
  let desactivado = false;

  const mock = (...args: unknown[]) => {
    if (desactivado) {
      throw new Error(`Fix "${nombreFix}" desactivado para mutation twin`);
    }
    return fnOriginal(...args);
  };

  Object.defineProperty(mock, "__mutationTwin", {
    value: {
      desactivar: () => (desactivado = true),
      activar: () => (desactivado = false),
    },
    configurable: true,
  });

  return mock as ((...args: unknown[]) => ReturnType<T>) & { __mutationTwin: { desactivar: () => void; activar: () => void } };
}