"use client";

/**
 * AppGlobals — ventanas/efectos globales CURADOS del grupo (app), Adenda 129.
 * ============================================================================
 * Conjunto de bajo riesgo que activa lo que el usuario pidió, tras confirmar que el
 * grupo (app) no tenía layout (por eso estos globales estaban muertos):
 *   · AuroraIntro → AuroraSetupCenter: el modal «Configurar Neurona» (escucha
 *     `starseed:open-aurora-setup`). Antes NO se montaba → el botón «no hacía nada».
 *   · StartupUpdatesModal: la ventana de inicio/OmniVoice (novedades de modelos +
 *     el nuevo orden de preferencia de modelos IA de la Adenda 129).
 *   · ModelDownloadNotifier / NeuronActivityLogger: avisos de descarga y bitácora
 *     de neurona; inocuos y sin UI hasta que hay un evento.
 *
 * NO se monta aquí el conjunto COMPLETO de `app-providers.tsx` (AuthGate,
 * OnboardingGate, StoriesProvider, alarmas del Sincrómetro, toolbars de selección):
 * la revisión adversarial (Adenda 129) mostró que activarlos de golpe introduce
 * regresiones reales —AuthGate taparía contenido PÚBLICO (perfiles, gobernanza),
 * datos demo de historias, dos toolbars de selección solapadas—. Su activación
 * SEGURA (allowlist de rutas públicas, dedupe, coordinación de modales) queda para
 * una ola dedicada; `app-providers.tsx` se conserva como versión completa de referencia.
 *
 * Adenda 137 (a11y): el `<ConfirmProvider>` (useConfirm/usePrompt, reemplazo in-app de
 * window.confirm/alert/prompt) NO se monta aquí, sino en el layout RAÍZ (cubre TODO el
 * árbol —incluida la chrome global y la not-found—, no solo (app)). AppGlobals sigue
 * siendo HERMANO de `{children}` (no lo envuelve) para no reintroducir el React #310.
 */

import dynamic from "next/dynamic";
import { AuroraIntro } from "@/components/onboarding/aurora-intro";
import { AstrauraConfigDrawer } from "@/components/astraura/astraura-config-drawer";
import { ModelDownloadNotifier } from "@/components/neurons/model-download-notifier";
import { NeuronActivityLogger } from "@/components/neurons/neuron-activity-logger";
import { useEffect } from "react";
import { startAstraura158Feed } from "@/lib/astraura/astraura-158-feed";
// Ventana universal Astraura 1.58 (Ola 5 · Adenda 157): se monta UNA sola vez
// aquí (mismo patrón que el resto de globales de este archivo) para que
// CUALQUIER superficie del OS (orbe, Exocórtex, notificaciones, pestañas del
// Studio 1.58) pueda abrir la ventana de una entidad viva con
// `openAstraura158Window(...)` sin tener que montar nada por su cuenta.
import { Astraura158WindowHost } from "@/components/astraura/window/astraura-158-window-host";
// Genesis (/genesis) no monta nada de esto: ni el sondeo del feed 1.58 (401 antes
// de iniciar sesión), ni la intro, ni el registro de neuronas. Ahorra memoria para los agentes.
import { SoloFueraDeConsola } from "@/components/layout/solo-fuera-de-consola";
import { AcompanantePersonalidad } from "@/components/avatares/acompanante-personalidad";
import { InstalacionesPendientes } from "@/components/library/instalaciones-pendientes";
import { RegistroRecientesAccesos } from "@/components/widgets-libres/familias/accesos-registro";
import { MontajeIdioma } from "@/components/traduccion/montaje-idioma";
import VentanaNeuronaGlobal from "./layout-client-neurona";
import { LimiteDeFallo } from "@/components/sistema/limite-de-fallo"; // SEN1128
import { RegistroRutas } from "@/components/sistema/registro-rutas"; // SEN1128

// Entrada XR global (XR1010F · contrato starseed-xr §0.6 y §3 c): ligera y sin SSR.
// El motor 3D no se carga aquí: el botón navega a `/xr/os?modo=…` (XR1010G).
const EntradaGlobalXR = dynamic(
  () => import("@/components/xr/shell/entrada-global").then((modulo) => modulo.EntradaGlobalXR),
  { ssr: false },
);

// Menú del clic derecho sobre textos (TRD1020E): se monta UNA vez aquí para que
// el MISMO menú sirva a Traducir y a «Variaciones públicas», que solo registran entradas.
const MenuTexto = dynamic(() => import("@/components/traduccion/menu-texto").then((m) => m.MenuTexto), {
  ssr: false,
});

// Traducir por clic derecho (TRD1020G): registra en el menú de arriba «Traducir
// selección», «Traducir este párrafo», «Traducir toda la página» y «Ver original»,
// y enseña la ventanita de traducción y el aviso de progreso.
const TraducirTexto = dynamic(() => import("@/components/traduccion/traducir-texto").then((m) => m.TraducirTexto), {
  ssr: false,
});

// Variaciones públicas (Ola 1019V · architecture/variaciones-publicas.md): se montan UNA vez
// aquí para que el clic derecho de TODO el OS abra el menú propio si nadie más lo pide, y
// cualquier superficie abra la ventana de variaciones con `abrirVariaciones(clave)`.
const ClicDerechoGlobal = dynamic(
  () => import("@/components/variaciones/clic-derecho-global").then((m) => m.ClicDerechoGlobal),
  { ssr: false },
);
// Clic derecho del Centro de Creación (contrato §4.3): añade al menú del texto «Editar» (si es tuyo) o
// «Crear versión alternativa» privada o pública (si no lo es). Se monta UNA vez aquí.
const ClicDerechoCreacion = dynamic(
  () => import("@/components/creacion/clic-derecho-creacion").then((m) => m.ClicDerechoCreacion),
  { ssr: false },
);
// Ventanas flotantes del Centro de Creación (contrato §4.2): escucha `starseed:creacion:abrir`
// y abre la herramienta desde cualquier parte del OS con `abrirHerramientaCreacion(id, {ventana: true})`.
const HostVentanasCreacion = dynamic(() => import("@/components/creacion/host-ventanas-creacion"), {
  ssr: false,
});
// SEM1223: ventana «Dónde ejecutar…» de los menús del clic derecho.
const VentanaDondeEjecutar = dynamic(() => import("@/components/servidores-starseed/ventana-donde-ejecutar"), { ssr: false });
// SEM1224: lo que vive en un servidor StarSeed se mantiene al día. Sin nada alojado no pide nada.
const SincroniaServidores = dynamic(() => import("@/components/servidores-starseed/sincronia-servidores"), { ssr: false });
const VariacionesHost = dynamic(() => import("@/components/variaciones/variaciones-host").then((m) => m.VariacionesHost), {
  ssr: false,
});

/** (Ola 3 · Adenda 155) Sondeo del puente de eventos Astraura 1.58 → centro de
 * notificaciones del OS + siembra de personalidades/agentes 1.58. Singleton. */
function Astraura158FeedMount() {
  useEffect(() => startAstraura158Feed(), []);
  return null;
}

// AppGlobals es HERMANO de `{children}` (ver app/(app)/layout.tsx): NO envuelve a
// los children (eso reintroduce el React #310 y rompe el prerender de not-found).
// `<ConfirmProvider>` (Adenda 137) se monta en el layout, no aquí.
export default function AppGlobals() {
  return (
    <SoloFueraDeConsola>
      <AuroraIntro />
      {/* Entrada XR universal (XR1010F): flotante solo si hay VR/AR; navega a `/xr/os`. */}
      <EntradaGlobalXR />
      {/* Ola 0929 · F: cada ruta visitada alimenta «recientes» del widget de Accesos (local, sin red). */}
      <RegistroRecientesAccesos />
      {/* SEN1128: rutas visitadas (por sesión) para que la tarjeta de error ofrezca «Seguir sin esta página». */}
      <RegistroRutas />
      {/* (Adenda 193) StartupUpdatesModal se monta en el layout RAÍZ: aquí
          sería un SEGUNDO montaje (dos ventanas y dos helpers globales). */}
      {/* Drawer global de configuración de Astraura + OmniVoice (Adenda 132):
          se monta UNA vez y escucha `starseed:open-astraura-config`. */}
      <AstrauraConfigDrawer />
      <LimiteDeFallo seccion="global/descargas-modelos" variante="invisible"><ModelDownloadNotifier /></LimiteDeFallo>
      <NeuronActivityLogger />
      {/* Eventos de los procesos de fondo Astraura 1.58 (imaginación · enjambre ·
          director) → avisos del OS con deep-link al Studio (Adenda 155). */}
      <Astraura158FeedMount />
      {/* Anfitrión global de la ventana universal Astraura 1.58 (Ola 5 ·
          Adenda 157): escucha `starseed:astraura158-open-window` y monta
          `Astraura158Window` (superpuesta) por cada entidad abierta — así la
          orbe, el Exocórtex y cualquier pestaña abren la MISMA ventana con
          `openAstraura158Window({kind, id})` sin acoplarse entre sí. */}
      <LimiteDeFallo seccion="global/ventana-astraura" variante="invisible"><Astraura158WindowHost /></LimiteDeFallo>
      {/* Acompañante flotante en pantalla por personalidad (Ola 235 · M4):
          capa 2,5D que acompaña al usuario al charlar si está activado en ajustes. */}
      <LimiteDeFallo seccion="global/acompanante" variante="invisible"><AcompanantePersonalidad /></LimiteDeFallo>
      {/* (2026-09-25) Instalaciones pedidas desde otra neurona de la cuenta: tarjeta
          discreta «X pidió instalar Y aquí» con «Instalar aquí» / «Ahora no». Sin UI
          mientras no haya pedidos para este dispositivo. */}
      <LimiteDeFallo seccion="global/instalaciones-pendientes" variante="invisible"><InstalacionesPendientes /></LimiteDeFallo>
      {/* TRD1020E: menú global del clic derecho sobre textos. */}
      <MenuTexto />
       {/* TRD1020G: las cuatro entradas «Traducir…» del menú + ventanita y aviso de progreso. */}
       <TraducirTexto />
       <MontajeIdioma />
      {/* Ola 1019V: clic derecho global de variaciones + anfitrión de la ventana «Variaciones públicas». */}
      <ClicDerechoGlobal />
      <ClicDerechoCreacion />
      <VariacionesHost />
      <LimiteDeFallo seccion="global/ventanas-creacion" variante="invisible"><HostVentanasCreacion /></LimiteDeFallo>
      <LimiteDeFallo seccion="global/donde-ejecutar" variante="invisible"><VentanaDondeEjecutar /></LimiteDeFallo>
      <LimiteDeFallo seccion="global/sincronia-servidores" variante="invisible"><SincroniaServidores /></LimiteDeFallo>
      {/* NEU1126E (parte 2): la ventana de neurona («comparte neurona» / «aparato nuevo») en toda la
          app; antes solo existía dentro de Ajustes › Neuronas y por eso nunca salía. */}
      <LimiteDeFallo seccion="global/ventana-neurona" variante="invisible"><VentanaNeuronaGlobal /></LimiteDeFallo>
    </SoloFueraDeConsola>
  );
}
