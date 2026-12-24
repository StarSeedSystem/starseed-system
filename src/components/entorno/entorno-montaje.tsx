"use client";
/**
 * EntornoMontaje — Detección automática del entorno al abrir el OS en
 * CUALQUIER medio (navegador/PWA/app). Montado UNA vez en el layout raíz:
 * sondea medios (backend local/túnel/nube), registra la sesión viva para que
 * ESTE dispositivo la recuerde, y si hay OTRAS cuentas que ya usaron este
 * equipo sin sesión activa ahora, ofrece reanudarlas (la verificación sigue
 * siendo OTP del OS — aquí solo se SUGIERE el email, nunca credenciales).
 *
 * Todo es best-effort y defensivo: si algo falla, no se muestra nada y la
 * app carga exactamente igual que siempre.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { esAppNativa } from "@/lib/nativa/puente";
import { createClient } from "@/utils/supabase/client";
import { History, MonitorSmartphone, X } from "lucide-react";
import {
  detectarEntorno,
  sugerirEmail,
  ultimoEntorno,
  type SnapshotEntorno,
} from "@/lib/entorno/deteccion-entorno";

const SS_DESCARTADAS = "starseed.entorno.descartadas.v1";
const SS_LOCALDEV_CERRADO = "starseed.entorno.localdev.cerrado.v1";

function hace(ts: number): string {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 90) return `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 90) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

export function EntornoMontaje() {
  const router = useRouter();
  const pathname = usePathname();
  const [snap, setSnap] = useState<SnapshotEntorno | null>(null);
  const [descartadas, setDescartadas] = useState<string[]>([]);
  // (Adenda 188) El aviso "Modo local (dev)" ahora se puede CERRAR (X, recordado
  // en la sesión del navegador) y se quita solo al iniciar sesión o al entrar
  // al alta de cuenta (/login), donde sería redundante.
  const [cerradoLocal, setCerradoLocal] = useState(false);
  // (Adenda 179 · fix hidratación) SSR y primer render del cliente NO deben leer
  // `window`: se gatea con `mounted` para que ambos rindan null y el aviso local
  // aparezca solo tras montar (mismo patrón que el portal de voz #310).
  const [mounted, setMounted] = useState(false);
  // (2026-09-27) Sesión viva en ESTA ventana, leída del cliente de auth y no del
  // snapshot guardado: con el snapshot viejo de localStorage el aviso «Cuenta
  // detectada» seguía en pantalla DESPUÉS de iniciar sesión (Alex).
  const [conSesion, setConSesion] = useState(false);

  useEffect(() => {
    setMounted(true);
    setSnap(ultimoEntorno());
    try { setDescartadas(JSON.parse(sessionStorage.getItem(SS_DESCARTADAS) || "[]")); } catch { /* noop */ }
    try { setCerradoLocal(sessionStorage.getItem(SS_LOCALDEV_CERRADO) === "1"); } catch { /* noop */ }
    let vivo = true;
    const redetectar = () => {
      void detectarEntorno().then((s) => { if (vivo) setSnap(s); }).catch(() => { /* noop */ });
    };
    redetectar();
    // Al iniciarse una sesión (login o cuenta recién creada), los avisos sobran;
    // al cerrarla, se vuelve a mirar qué cuentas usaron este dispositivo.
    let unsub: (() => void) | undefined;
    try {
      const sb = createClient();
      void sb.auth.getSession().then(({ data }) => { if (vivo) setConSesion(!!data?.session?.user); }).catch(() => { /* noop */ });
      const { data: sub } = sb.auth.onAuthStateChange((ev, sesion) => {
        if (!vivo) return;
        setConSesion(!!sesion?.user);
        if (ev === "SIGNED_IN") setCerradoLocal(true);
        if (ev === "SIGNED_IN" || ev === "SIGNED_OUT") redetectar();
      });
      unsub = () => sub.subscription.unsubscribe();
    } catch { /* defensivo */ }
    return () => { vivo = false; unsub?.(); };
  }, []);

  const cerrarLocalDev = useCallback(() => {
    setCerradoLocal(true);
    try { sessionStorage.setItem(SS_LOCALDEV_CERRADO, "1"); } catch { /* noop */ }
  }, []);

  const descartar = useCallback((uid: string) => {
    setDescartadas((prev) => {
      const next = [...prev, uid];
      try { sessionStorage.setItem(SS_DESCARTADAS, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  // Solo con cuenta DETECTADA y SIN sesión activa: con sesión abierta el
  // cambio de cuenta sería ruido, no ayuda. (2026-09-27: la condición estaba en
  // el comentario pero no en el código.) En /login tampoco: allí el correo ya
  // llega relleno al formulario.
  const enLogin = !!pathname && pathname.startsWith("/login");
  const sinSesion = !conSesion && !snap?.sesionActual;
  const candidata = sinSesion && !enLogin
    ? snap?.otrasCuentas.find((c) => !descartadas.includes(c.user_id))
    : undefined;
  if (!candidata) {
    // (Adenda 179) En dev/local el navegador NO comparte la cookie de sesión del
    // dominio de producción (cookies por origen), así que el OS no reconoce tu
    // cuenta. En vez de aparecer como desconocido, ofrecemos iniciar sesión —
    // SIN tocar la auth del servidor (es un límite del navegador, no un bug).
    const esLocal = mounted && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
    const enAcceso = !!pathname && pathname.startsWith("/login");
    // La app instalada también sirve su página desde esta máquina: quien la usa no está «en desarrollo».
    const enApp = esLocal && esAppNativa();
    if (esLocal && sinSesion && !cerradoLocal && !enAcceso) {
      return (
        <div role="dialog" aria-label={enApp ? "Inicia sesión en la app" : "Sesión en modo local"} className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-[65] max-w-[92vw] sm:max-w-sm rounded-xl border border-white/10 bg-black/70 p-3 shadow-lg backdrop-blur-md">
          <button
            type="button"
            onClick={cerrarLocalDev}
            aria-label={enApp ? "Cerrar aviso de sesión" : "Cerrar aviso de modo local"}
            className="absolute right-1.5 top-1.5 grid h-6 w-6 cursor-pointer place-items-center rounded-md text-white/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.06]">
              <MonitorSmartphone className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-white/90">{enApp ? "Aún no has iniciado sesión" : "Modo local (dev)"}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-white/60">
                {enApp
                  ? "La app guarda su propia sesión, aparte de la del navegador. Entra con tu cuenta para reconocer esta neurona."
                  : "Aquí no llega tu sesión de producción (las cookies son por dominio). Inicia sesión con tu cuenta para reconocer esta neurona."}
              </p>
              <a href="/login" className="mt-2 inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20">Iniciar sesión</a>
            </div>
          </div>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      role="dialog"
      aria-label="Cuentas detectadas en este dispositivo"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-[65] max-w-[92vw] sm:max-w-sm rounded-xl border border-white/10 bg-black/70 backdrop-blur-md p-3 shadow-lg"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.06]">
          <MonitorSmartphone className="h-4 w-4 text-cyan-200" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-white">
            Cuenta detectada en este dispositivo
          </p>
          <p className="mt-0.5 truncate text-[11px] text-white/60">
            <History className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden="true" />
            {candidata.email || candidata.user_id.slice(0, 8)} · usada {hace(candidata.ts)} desde {candidata.medio}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (candidata.email) sugerirEmail(candidata.email);
                // Elegida la cuenta, el aviso ya cumplió: no debe quedarse encima del login.
                descartar(candidata.user_id);
                router.push("/login");
              }}
              className="cursor-pointer rounded-md border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20"
            >
              Continuar como {candidata.email?.split("@")[0] || "esa cuenta"}
            </button>
            <button
              type="button"
              onClick={() => descartar(candidata.user_id)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-white/70 transition-colors hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" /> Ahora no
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default EntornoMontaje;
