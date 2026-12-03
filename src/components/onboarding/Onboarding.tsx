"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { AppearanceProvider } from "@/context/appearance-context";
import { PrimerArranque } from "@/components/onboarding/primer-arranque";
import { getOnboarding, saveOnboarding, OnboardingState } from "@/lib/onboarding/onboarding";
import { useAurora } from "@/components/aurora/aurora-provider";

/**
 * Onboarding principal — componente contenedor que maneja el estado de onboarding
 * usando condiciones observables en lugar de temporizadores estáticos.
 *
 * @example
 * <Onboarding />
 */
export default function Onboarding() {
  const router = useRouter();
  const pathname = usePathname();
  const aurora = useAurora();

  const [isOpen, setIsOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [onboardingData, setOnboardingData] = useState<Partial<OnboardingState>>({});

  // Cargar estado de onboarding al montar
  useEffect(() => {
    const cargarEstado = async () => {
      try {
        const estado = await getOnboarding();
        setOnboardingData(estado);
        setIsOpen(!estado.completed);
      } catch (error) {
        toast.error("No se pudo cargar el estado de onboarding");
      }
    };

    cargarEstado();
  }, []);

  // Guardar progreso cuando cambie el estado
  useEffect(() => {
    if (!isOpen || Object.keys(onboardingData).length === 0) return;

    const guardarProgreso = async () => {
      try {
        await saveOnboarding({
          steps: { ...(onboardingData.steps ?? {}), last: currentStep },
        } as Partial<OnboardingState>);
      } catch (error) {
        console.error("No se pudo guardar el progreso:", error);
      }
    };

    guardarProgreso();
  }, [isOpen, currentStep, onboardingData]);

  // Monitorear cambios de ruta para cerrar el onboarding cuando sea apropiado
  useEffect(() => {
    const handleRouteChange = async () => {
      if (pathname === "/escritorios" && isOpen) {
        setIsOpen(false);
        await saveOnboarding({ completed: true });
        toast.success("¡Onboarding completado!");
      }
    };

    handleRouteChange();
  }, [pathname, isOpen]);

  // Inicializar componentes de asistencia cuando se abra
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    const inicializarAsistencia = async () => {
      setIsLoading(true);
      try {
        // Esperar a que los componentes de asistencia estén listos
        await waitForAuroraReady(aurora, 5000);

        if (cancelled) return;

        // Iniciar narración de bienvenida si está habilitado
        if (aurora?.speak) {
          aurora.speak("Te damos la bienvenida a StarSeed. ¿Cómo prefieres empezar?");
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Error al inicializar asistencia:", error);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    inicializarAsistencia();

    return () => {
      cancelled = true;
    };
  }, [isOpen, aurora]);

  const closeOnboarding = useCallback(async () => {
    setIsOpen(false);
    await saveOnboarding({ completed: true });
    toast.success("¡Onboarding completado!");
  }, []);

  const nextStep = useCallback(async () => {
    if (currentStep < STEPS.length - 1) {
      const next = currentStep + 1;
      setCurrentStep(next);
      await saveOnboarding({ steps: { ...(onboardingData.steps ?? {}), last: next } } as Partial<OnboardingState>);
    }
  }, [currentStep, onboardingData]);

  const prevStep = useCallback(() => {
    setCurrentStep((currentStep) => Math.max(0, currentStep - 1));
  }, []);

  const skipOnboarding = useCallback(async () => {
    setIsOpen(false);
    await saveOnboarding({ skipped: true, skippedAt: new Date().toISOString() });
    toast.message("Onboarding pospuesto", {
      description: "Puedes retomar la guía más tarde desde la sección de Ajustes.",
    });
  }, []);

  return (
    <AppearanceProvider>
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-2xl bg-gray-900 p-6 shadow-xl">
              <h2 className="text-2xl font-bold text-white">Guía de StarSeed</h2>
              <p className="text-gray-400">Paso {currentStep + 1} de {STEPS.length}</p>

              {isLoading && (
                <div className="my-4 text-center">
                  <div className="inline-block h-8 w-8 text-gray-500">Cargando...</div>
                </div>
              )}

              {/* Contenido del paso */}
              <div className="my-4">
                {STEPS[currentStep]?.component?.() ?? null}
              </div>

              <div className="mt-6 flex justify-between">
                <button
                  onClick={prevStep}
                  disabled={currentStep === 0}
                  className="px-4 py-2 bg-gray-700 text-white rounded hover:bg-gray-600 disabled:opacity-50"
                >
                  Anterior
                </button>

                <button
                  onClick={nextStep}
                  disabled={isLoading}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-500 disabled:opacity-50"
                >
                  Siguiente
                </button>

                <button
                  onClick={skipOnboarding}
                  className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-500"
                >
                  Saltar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppearanceProvider>
  );
}

// Definición de pasos y sus componentes
const STEPS: Array<{ key: string; label: string; component: () => React.ReactNode }> = [
  { key: "welcome", label: "Bienvenida", component: WelcomeStep },
  { key: "profile", label: "Perfil", component: ProfileStep },
  { key: "recovery", label: "Recuperación", component: RecoveryStep },
  { key: "preferences", label: "Preferencias", component: PreferencesStep },
  { key: "neurons", label: "Neuronas", component: NeuronsStep },
  { key: "setup", label: "Configuración", component: SetupStep },
];

// Ejemplo de componentes de paso
function WelcomeStep(): React.ReactNode {
  return <div>Bienvenida al onboarding</div>;
}

function ProfileStep(): React.ReactNode {
  return <div>Configuración de perfil</div>;
}

function RecoveryStep(): React.ReactNode {
  return <div>Configuración de recuperación</div>;
}

function PreferencesStep(): React.ReactNode {
  return <div>Preferencias</div>;
}

function NeuronsStep(): React.ReactNode {
  return <div>Configuración de neuronas</div>;
}

function SetupStep(): React.ReactNode {
  return <div>Configuración final</div>;
}

/**
 * Espera a que Aurora esté lista para hablar.
 * Utiliza una condición observable en lugar de temporizadores estáticos.
 */
async function waitForAuroraReady(
  aurora: ReturnType<typeof useAurora> | undefined,
  timeoutMs: number
): Promise<void> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    if (aurora?.speak) {
      return;
    }
    // Pequeña pausa para no bloquear el hilo principal
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error("Aurora no está disponible");
}
