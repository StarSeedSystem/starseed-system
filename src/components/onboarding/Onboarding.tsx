"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { AppearanceProvider } from "@/context/appearance-context";
import { getOnboarding, saveOnboarding, type OnboardingState } from "@/lib/onboarding/onboarding";
import { useAurora } from "@/components/aurora/aurora-provider";

/**
 * Onboarding principal — componente contenedor que maneja el estado de onboarding
 * usando condiciones observables (React state/effects) en lugar de temporizadores estáticos.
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
    let mounted = true;
    const cargarEstado = async () => {
      try {
        const estado = await getOnboarding();
        if (mounted) {
          setOnboardingData(estado);
          setIsOpen(!estado.completed);
        }
      } catch (error) {
        if (mounted) {
          toast.error("No se pudo cargar el estado de onboarding");
        }
      }
    };

    cargarEstado();
    return () => { mounted = false; };
  }, []);

  // Guardar progreso cuando cambie el paso
  useEffect(() => {
    if (!isOpen) return;

    const guardarProgreso = async () => {
      try {
        await saveOnboarding({
          steps: { ...(onboardingData.steps ?? {}), last: currentStep },
        });
      } catch (error) {
        console.error("No se pudo guardar el progreso:", error);
      }
    };

    guardarProgreso();
  }, [isOpen, currentStep, onboardingData.steps]);

  // Monitorear cambios de ruta para cerrar el onboarding cuando sea apropiado
  useEffect(() => {
    if (pathname === "/escritorios" && isOpen) {
      setIsOpen(false);
      saveOnboarding({ completed: true }).then(() => {
        toast.success("¡Onboarding completado!");
      });
    }
  }, [pathname, isOpen]);

  // Inicializar componentes de asistencia cuando se abra
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const inicializarAsistencia = async () => {
      setIsLoading(true);
      try {
        // Esperar a que Aurora esté disponible usando un patrón observable (intervalo que se limpia)
        await new Promise<void>((resolve) => {
          const checkAurora = () => {
            if (!mounted) {
              intervalId && clearInterval(intervalId);
              resolve();
              return;
            }
            if (aurora?.speak) {
              intervalId && clearInterval(intervalId);
              resolve();
            }
          };

          checkAurora();
          if (!aurora?.speak) {
            intervalId = setInterval(checkAurora, 100);
            // Timeout de seguridad: 5 segundos
            setTimeout(() => {
              intervalId && clearInterval(intervalId);
              resolve();
            }, 5000);
          }
        });

        if (!mounted) return;

        // Iniciar narración de bienvenida si está habilitado
        if (aurora?.speak) {
          aurora.speak("Te damos la bienvenida a StarSeed. ¿Cómo prefieres empezar?");
        }
      } catch (error) {
        console.error("Error al inicializar asistencia:", error);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    inicializarAsistencia();
    return () => {
      mounted = false;
      intervalId && clearInterval(intervalId);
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
      await saveOnboarding({ steps: { ...(onboardingData.steps ?? {}), last: next } });
    }
  }, [currentStep, onboardingData.steps]);

  const prevStep = useCallback(() => {
    setCurrentStep((s) => Math.max(0, s - 1));
  }, []);

  const skipOnboarding = useCallback(async () => {
    setIsOpen(false);
    await saveOnboarding({ skipped: true, skippedAt: new Date().toISOString() });
    toast.message("Onboarding pospuesto", {
      description: "Puedes retomar la guía más tarde desde la sección de Ajustes.",
    });
  }, []);

  const StepComponent = STEPS[currentStep]?.component;

  return (
    <AppearanceProvider>
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" data-testid="onboarding-overlay">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-2xl bg-gray-900 p-6 shadow-xl">
              <h2 className="text-2xl font-bold text-white">Guía de StarSeed</h2>
              <p className="text-gray-400">Paso {currentStep + 1} de {STEPS.length}</p>

              {isLoading && (
                <div className="my-4 text-center">
                  <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-fuchsia-500 border-t-transparent" aria-label="Cargando" />
                </div>
              )}

              {/* Contenido del paso */}
              <div className="my-4" data-testid="onboarding-step-content">
                {StepComponent ? <StepComponent /> : null}
              </div>

              <div className="mt-6 flex justify-between">
                <button
                  onClick={prevStep}
                  disabled={currentStep === 0}
                  className="px-4 py-2 bg-gray-700 text-white rounded hover:bg-gray-600 disabled:opacity-50 cursor-pointer"
                >
                  Anterior
                </button>

                <button
                  onClick={nextStep}
                  disabled={isLoading}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  Siguiente
                </button>

                <button
                  onClick={skipOnboarding}
                  className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-500 cursor-pointer"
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
const STEPS: readonly { key: string; label: string; component: React.FC }[] = [
  { key: "welcome", label: "Bienvenida", component: WelcomeStep },
  { key: "profile", label: "Perfil", component: ProfileStep },
  { key: "recovery", label: "Recuperación", component: RecoveryStep },
  { key: "preferences", label: "Preferencias", component: PreferencesStep },
  { key: "neurons", label: "Neuronas", component: NeuronsStep },
  { key: "setup", label: "Configuración", component: SetupStep },
];

// Componentes de paso simples (placeholder - en producción usarían componentes reales)
function WelcomeStep() {
  return (
    <div className="space-y-4">
      <p className="text-white">Bienvenida a StarSeed OS. Esta guía te ayudará a configurar tu cuenta.</p>
      <p className="text-gray-400">Solo tienes que aceptar y elegir; nos encargamos del resto.</p>
    </div>
  );
}

function ProfileStep() {
  return <div className="text-white">Configuración de perfil: nombre y @handle único.</div>;
}

function RecoveryStep() {
  return <div className="text-white">Configuración de recuperación: correo externo y teléfono.</div>;
}

function PreferencesStep() {
  return <div className="text-white">Preferencias: notificaciones, tema, idioma.</div>;
}

function NeuronsStep() {
  return <div className="text-white">Configuración de neuronas: esta dispositivo y sus capacidades.</div>;
}

function SetupStep() {
  return <div className="text-white">Configuración final: revisión y confirmación.</div>;
}
