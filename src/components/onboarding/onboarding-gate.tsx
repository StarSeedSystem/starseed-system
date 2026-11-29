"use client";

/**
 * OnboardingGate — portero de primera ejecución y lanzador de la guía con
 * Astraura. Tras auth.getUser(), decide si mostrar el wizard:
 *
 *   • No hay usuario           → no renderiza nada (AuthGate cubre la app).
 *   • Hay usuario SIN perfil   → muestra el wizard (creación de cuenta guiada,
 *                                 incluye invitados/anónimos sin correo).
 *   • Hay usuario con perfil    → solo si el onboarding no está completado.
 *
 * Así, tras registrarse, entrar por primera vez o explorar como invitado, la
 * guía dinámica arranca sola: el usuario solo acepta permisos y elige opciones.
 *
 * Es seguro montarlo una sola vez globalmente (el orquestador lo coloca en
 * (app)/layout.tsx). Escucha el evento `window` "starseed:open-onboarding" para
 * reabrir la guía en cualquier momento (lo dispara, p.ej., "Explorar sin cuenta").
 *
 * Fail-open: ante cualquier error de red/SSR no bloquea la app (no muestra nada).
 *
 * (2026-09-25) La «neurona nueva con cuenta ya iniciada» ya NO la abre este portero: la
 * decide y la abre el orquestador del primer arranque (`primer-arranque.tsx`), que mira si
 * este dispositivo está de verdad en `neuron_devices` y coordina el turno con el resto de
 * ventanas. Así no se abren dos ventanas de neurona a la vez.
 */

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { etapaActual } from "@/lib/onboarding/director-rito";
import { cerradaEnEsteAparato, debeAbrirseSola, finalizadaEnEsteAparato, recordarFinalizacionLocal } from "@/lib/onboarding/cerrar-bienvenida";
import OnboardingWizard from "@/components/onboarding/onboarding-wizard";

export function OnboardingGate() {
  const [ready, setReady] = useState(false);
  const [show, setShow] = useState(false);
  const pathname = usePathname();
  const enBienvenida = (pathname || "").startsWith("/bienvenida");

  const check = useCallback(async () => {
    try {
      const sb = createClient();
      const { data } = await sb.auth.getUser();
      const user = data?.user ?? null;
      if (!user) {
        setShow(false);
        setReady(true);
        return;
      }

      // ¿Ya tiene perfil en la red? Tres respuestas: true, false y null (= no se pudo leer: nube en
      // pausa, sin red, error). (FON1129) «No sé» ya NO se confunde con «no tiene».
      let hasProfile: boolean | null = null;
      try {
        const { data: prof, error } = await sb
          .from("profiles")
          .select("handle")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!error) hasProfile = !!(prof && (prof as { handle?: string }).handle);
      } catch {
        hasProfile = null;
      }

      // ── (Adenda 205) El rito empieza DESPUÉS del registro ──────────────
      // Antes bastaba con tener sesión sin perfil, así que la guía se abría
      // sola a cualquier sesión anónima —incluida la que crea «Explorar sin
      // cuenta»— y aparecía antes de que la persona hubiera puesto su correo
      // y contraseña. Ahora solo arranca sola para una cuenta REAL (con
      // correo). El invitado sigue pudiendo abrirla a mano: el botón dispara
      // `starseed:open-onboarding`, que la muestra igual.
      const esAnonimo =
        !!(user as { is_anonymous?: boolean }).is_anonymous || !user.email;
      if (esAnonimo) {
        setShow(false);
        setReady(true);
        return;
      }

      // (Ola 247 · 2026-09-05) Solo arranca sola cuando el director del rito está
      // en «bienvenida» (la marca de recién registrado es legada y queda dentro de
      // `iniciarRito`; la máquina de estados es la fuente única). Quien únicamente
      // inicia sesión no se encuentra la guía encima: la abre a mano desde
      // /bienvenida o Ajustes.
      const enBienvenidaRito = etapaActual() === "bienvenida";

      // (Adenda 209) Cuenta real con sesión y sin identidad = acaba de nacer: la guía
      // arranca sola sin depender de que la marca de sesión sobreviva a las recargas.
      // (Ola 221) `skipped` cuenta como «pospuesto»: no se reabre solo aunque
      // la marca de recién registrado siga viva en la pestaña.
      // (DSB1010 · 2026-10-10) Lo pospuesto o completado EN LA CUENTA manda también sin
      // perfil: antes quien cerraba la bienvenida sin @handle la veía en cada página de cada
      // medio. Cuenta YA iniciada en un dispositivo nuevo: sus ajustes de neurona los abre
      // el orquestador del primer arranque (ver cabecera).
      // (FON1129) Estado de la bienvenida en la cuenta, leído sin enmascarar errores: con la nube en
      // pausa (402/503) o sin red `error` viene lleno y el estado queda DESCONOCIDO (null), no «sin empezar».
      // Sin fila Y sin error = cuenta que de verdad nunca empezó.
      let estado: { completed: boolean; skipped: boolean } | null = null;
      try {
        const { data: fila, error } = await sb
          .from("onboarding_state")
          .select("completed,skipped")
          .eq("owner", user.id)
          .maybeSingle();
        if (!error) {
          const f = (fila ?? {}) as { completed?: boolean; skipped?: boolean };
          estado = { completed: f.completed === true, skipped: f.skipped === true };
        }
      } catch { estado = null; }
      let cerradaLocal = false, completadaLocal = false;
      try {
        cerradaLocal = cerradaEnEsteAparato(user.id, window.localStorage);
        completadaLocal = finalizadaEnEsteAparato(user.id, window.localStorage);
        // Si la nube dice «completada», se apunta aquí: la próxima pausa de la nube no la reabre.
        if (estado?.completed) recordarFinalizacionLocal(user.id, window.localStorage);
      } catch { /* sin storage */ }
      setShow(debeAbrirseSola({ tienePerfil: hasProfile, estado, ritoEnBienvenida: enBienvenidaRito, cerradaLocal, completadaLocal }));
    } catch {
      setShow(false);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    void check();

    // Reabrir bajo demanda desde cualquier parte de la app (y desde el acceso
    // como invitado, que dispara este evento al crear la sesión anónima).
    const onOpen = () => setShow(true);
    window.addEventListener("starseed:open-onboarding", onOpen);

    // Cuando cambie la sesión (login / signup / invitado / logout) reevaluamos.
    let unsub: (() => void) | undefined;
    try {
      const sb = createClient();
      const { data: sub } = sb.auth.onAuthStateChange(() => { void check(); });
      unsub = () => sub.subscription.unsubscribe();
    } catch { /* fail-open */ }

    return () => {
      window.removeEventListener("starseed:open-onboarding", onOpen);
      unsub?.();
    };
  }, [check]);

  if (!ready) return null;
  // (Adenda 200) `/bienvenida` YA renderiza el wizard por sí misma: si el
  // portero montara otro encima aparecerían dos guías superpuestas, cada una en
  // su propio paso. El portero se calla en esa ruta.
  if (enBienvenida) return null;
  if (show) return <OnboardingWizard onClose={() => setShow(false)} />;
  return null;
}

export default OnboardingGate;
