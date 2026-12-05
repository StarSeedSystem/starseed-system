"use client";

/**
 * Onboarding — cáscara observable del rito de primera ejecución.
 *
 * El estado del rito vive en la tabla `onboarding_state` (`completed`,
 * `skipped`, `skipped_at`). Esta pieza solo decide qué se ve a partir de ese
 * estado y expone la decisión en atributos observables (`data-rito`,
 * `data-fase`) para que las pruebas esperen una condición en vez de un tiempo.
 *
 * REGLA DEL RITO: lo pospuesto (`skipped`) y lo completado (`completed`) NO se
 * reabren solos; nunca se deja al usuario en bucle. Mientras el estado aún no
 * se conoce no se declara «pendiente».
 *
 * Es deliberadamente tonta —recibe estado y contenido por props— para que el
 * cableado con Supabase y el wizard viva en su propia tarea.
 */

import type { ReactNode } from "react";
import type { OnboardingState } from "@/lib/onboarding/onboarding";

/** Lo que la cáscara puede enseñar. */
export type FaseRito = "comprobando" | "pendiente" | "pospuesto" | "completado";

/** Estado de la cuenta → fase visible. Puro, sin React ni Supabase. */
export function faseDelRito(
  estado: Pick<OnboardingState, "completed" | "skipped"> | null | undefined,
): FaseRito {
  if (!estado) return "comprobando";
  if (estado.completed) return "completado";
  if (estado.skipped) return "pospuesto";
  return "pendiente";
}

export interface OnboardingProps {
  /** Estado leído de `onboarding_state`; `null`/`undefined` = aún leyendo. */
  estado: Pick<OnboardingState, "completed" | "skipped"> | null | undefined;
  /** Contenido del rito (el wizard) cuando está pendiente. */
  children: ReactNode;
  /** Posponer: quien cablea guarda `skipped` + `skipped_at`. */
  onSaltar?: () => void;
}

export function Onboarding({ estado, children, onSaltar }: OnboardingProps) {
  const fase = faseDelRito(estado);
  if (fase !== "pendiente") return null;
  return (
    <section
      data-rito="abierto"
      data-fase={fase}
      aria-label="Guía de StarSeed"
      className="flex flex-col gap-[21px]"
    >
      {children}
      {onSaltar ? (
        <button
          type="button"
          onClick={onSaltar}
          className="cursor-pointer self-start rounded-full px-5 py-2 text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground"
        >
          Saltar por ahora
        </button>
      ) : null}
    </section>
  );
}

export default Onboarding;
