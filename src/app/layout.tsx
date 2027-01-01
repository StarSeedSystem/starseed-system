import { EstilosMount } from "@/components/estilos/estilos-mount";
import { MontajeEstilos } from "@/components/estilos/montaje-estilos";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { AppearanceProvider } from "@/context/appearance-context";
// Adaptadores de variaciones públicas
import "@/lib/variaciones/adaptadores";
// Adenda 137 (a11y): proveedor LIGERO de diálogos in-app (useConfirm/usePrompt,
// reemplazo de window.confirm/alert/prompt). Va en el layout RAÍZ para cubrir TODO
// el árbol —incluida la chrome global (OmniDock, visores) y la página not-found—,
// no solo el grupo (app). Solo contexto + un AlertDialog reutilizable (sin peso).
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { LiquidGlass } from "@/components/ui/liquid-glass";
// Adenda 136 (rendimiento): WebGLBackground (three.js) y SplineDefaultBackground
// (@splinetool/react-spline + runtime) se cargan vía next/dynamic({ssr:false})
// para sacar three.js/Spline del chunk inicial de este layout raíz — se monta
// en TODAS las rutas (incluida /login). layout.tsx es un Server Component, así
// que el dynamic(...,{ssr:false}) vive en el wrapper cliente
// dynamic-heavy-backgrounds.tsx (Next 15 prohíbe ssr:false fuera de "use
// client"). Ambos siguen renderizándose igual, en el mismo sitio del árbol —
// solo cambia CUÁNDO se descarga su JS (cliente, tras hidratar).
import { SplineWatermarkCover } from "@/components/ui/SplineWatermarkCover";
import { LiquidPsychedelicBackground } from "@/components/ui/backgrounds/liquid-psychedelic-background";
import { MateriaVivaBackgroundHost } from "@/components/backgrounds/materia-viva-background";
import { LivingBackground } from "@/components/ui/backgrounds/living-background";
import { BackgroundLayerStack } from "@/components/ui/backgrounds/background-layer-stack";
import { CrystalFilters } from "@/components/ui/effects/CrystalFilters";
import { GlobalEnvironment } from "@/components/ui/global-environment";
import { PerimeterProvider } from "@/context/perimeter-context";
import { PerimeterInterface } from "@/components/layout/perimeter-interface";
import { TrinityEdgeAccess } from "@/components/layout/trinity-edge-access";
import { HistorialProvider } from "@/components/navegacion/historial-provider";
import { ZenithCurtain } from "@/components/layout/zenith-curtain";
import { SideCurtains } from "@/components/layout/side-curtains";
import { ControlPanelProvider } from "@/context/control-panel-context";
import { SidebarProvider } from "@/context/sidebar-context";
import { BoardProvider } from "@/context/board-context";
import { UserProvider } from "@/context/user-context";
import { NotificationsProvider } from "@/context/notifications-context";
import { AccountProvider } from "@/context/account-context";
import { GlobalEntityCreator } from "@/components/layout/global-entity-creator";
import { CalendarProvider } from "@/contexts/calendar-context";
import { StoriesProvider } from "@/contexts/stories-context";
import { AlarmScheduler, ActiveAlertModal } from "@/components/calendar";
import { HostVentanasCreacion } from "@/components/creacion/host-ventanas-creacion";

import { OmniDock } from "@/components/layout/omni-dock";
import { EntornoMontaje } from "@/components/entorno/entorno-montaje";
import { BloqueoMontaje } from "@/components/bloqueo/bloqueo-montaje";
import { SalvapantallasMontaje } from "@/components/salvapantallas/salvapantallas-montaje"; // SAL1224
import { SoloFueraDeConsola, SoloFueraDeMinima, SoloFueraDePortada } from "@/components/layout/solo-fuera-de-consola";
// Línea de carga global (2 px arriba): rutas y peticiones en vuelo, con umbral y
// animación solo en el compositor; adaptativa a reduced-motion / saveData / poca RAM.
import { IndicadorCargaGlobal } from "@/components/layout/indicador-carga-global";
import { BandaControl } from "@/components/control-remoto/banda-control"; // ORD1114P
import { AnfitrionControl } from "@/components/control-remoto/anfitrion-control"; // UNI1115M
import { LimiteDeFallo } from "@/components/sistema/limite-de-fallo"; // SEN1128
// Paleta de comandos global (Cmd/Ctrl+K): buscar y saltar a cualquier app o
// página del OS + acciones rápidas. Hermana de {children} (no lo envuelve,
// igual que el resto de la chrome global) para estar disponible en TODAS las
// rutas, igual que ConfirmProvider (Adenda 137). Ver command-palette.tsx.
import { CommandPalette } from "@/components/layout/command-palette";
// Aurora GLOBAL: provider + orbe viven en el layout RAÍZ para que el orbe (y el
// acceso al Menú StarSeed que ofrece) exista en TODAS las rutas — dashboard (main),
// login, onboarding… — y para que el ZenithCurtain (Exocórtex) quede DENTRO del
// árbol del provider. Ambos son defensivos sin sesión.
import { AuroraProvider } from "@/components/aurora/aurora-provider";
import { SystemSelectionProvider } from "@/components/system-selection-provider";
import { VoiceNeuronOnboardingLoader } from "@/components/aurora/voice-neuron-onboarding-loader";
// (loaders globales que NO deben ir en el Server Component layout.tsx: ver abajo)

import { AuroraWidget } from "@/components/aurora/aurora-widget";
import { CompaneroControl } from "@/components/aurora/control-directo/companero-control";
// Guía dinámica de bienvenida y ayuda (tour vivo de la interfaz). Global,
// defensiva y SSR-safe: arranca sola en la primera visita y se reabre con el
// evento 'starseed:open-guide' o el acceso flotante "Guía".
import { AuroraGuide } from "@/components/onboarding/aurora-guide";
import { OnboardingGate } from "@/components/onboarding/onboarding-gate";
import { StartupUpdatesModal } from "@/components/astraura/startup-updates-modal";
import VentanaPerfilInicial from "@/components/onboarding/ventana-perfil-inicial";
import { PrimerArranque } from "@/components/onboarding/primer-arranque";
import { CapaIdioma } from "@/components/idiomas/capa-idioma"; // IDI1115N
import { guionArranque, CSS_PENDIENTE } from "@/lib/idiomas/arranque"; // IDI1115N
import { CON_CATALOGO, IDIOMAS } from "@/lib/idiomas/idiomas"; // IDI1115N
import { CursorFxHost } from "@/components/desktop/cursor-fx";
import { PasoCursorHost } from "@/components/desktop/paso-cursor-host"; // CUR1221E
import { MausbotHostCliente } from "@/components/mausbot/mausbot-host-cliente";
import { PerfController, PerfHeavyOnly, PerfStaticBackdrop } from "@/components/perf/perf-gate";
import { PinnedWidgetOverlay } from "@/components/dashboard/widgets/pinned-widget-overlay";
import { MediaMiniDock } from "@/components/dashboard/apps/media/media-mini-dock";
// Botón universal «Entrar en VR/AR» (contrato starseed-xr §3 c, XR1010E). Va en
// el RAÍZ (su sitio según el enunciado) para ofrecer la entrada inmersiva desde
// cualquier ruta; el almacén XR (@react-three/xr) se importa DENTRO del clic
// (import perezoso) y el botón en sí no arrastra three. En rutas de consola no
// se monta. En pantallas sin XR pinta un aviso honesto o nada.
import { BotonEntradaXR } from "@/components/xr/shell/boton-entrada-xr";
import { SovereignSyncMount } from "@/components/system/sovereign-sync-mount";
// Motor de sincronización en TIEMPO REAL entre dispositivos de la cuenta
// (escritorios, memorias, chats de Aurora, ajustes…): src/lib/sync/realtime-sync.ts.
import { RealtimeSyncProvider } from "@/components/system/realtime-sync-provider";
// Malla de neuronas (Ola 366): detección/auto-vínculo WebRTC entre las neuronas
// de la cuenta + radar de neuronas cercanas de otras cuentas. Ver src/lib/network/malla-neuronas.ts.
import { MallaNeuronasMount } from "@/components/network/malla-neuronas-mount";
import { PresenciaNeuronasMount } from "@/components/neurons/presencia-neuronas-mount";
// (AN02) Motor de la retícula: se carga después del primer pintado y no arranca con la capa apagada.
import { MotorCristalMountDiferido } from "@/components/malla/motor-cristal-mount-diferido";
import { OmniAppHost } from "@/components/dashboard/apps/omnifrecuencias/omni-app-host";
// Estaciones EN VIVO (Omnifrecuencias/Audiomorphic): montaje diminuto; el motor, el minicontrol y el
// puente con la app oficial se cargan solo al sintonizar. SOP architecture/estaciones-en-vivo-parametricas.md.
import { EstacionVivoMontaje } from "@/components/estaciones/en-vivo/montaje-estacion-vivo";
import { AudiomorphicConfigHost } from "@/components/ui/backgrounds/audiomorphic-config-window";
import { RegisterSW } from "@/components/pwa/register-sw";
// Aviso de actualización del SHELL NATIVO (apps Tauri de escritorio/Android):
// no-op total sin window.__TAURI__ (navegador normal). Distinto del
// UpdateBanner (abajo) para contenido WEB, que register-sw ya aplica solo.
import { ActualizacionNativa } from "@/components/pwa/actualizacion-nativa";
// (APP1107A) «Sin conexión: trabajando en local»: pastilla diminuta; en la app nativa pregunta a su
// servidor local por la red (architecture/apps-autonomas-sin-internet.md).
import { AvisoSinConexion } from "@/components/nativa/aviso-sin-conexion";
import { LatidoWeb } from "@/components/nativa/latido-web"; // AUT1129
import { AvisoMigracionOrigen } from "@/components/nativa/aviso-migracion-origen";
import { AvisoCambioOrigen } from "@/components/nativa/aviso-cambio-origen";
import { AsistentePermisos } from "@/components/nativa/asistente-permisos";
// UpdateBanner: aviso de nuevo contenido web/PWA listo (service worker actualizado).
// Se muestra temporalmente antes de la recarga automática; sin él, la app se
// actualiza inmediatamente. Junto a AvisoActualizacion para notificar actualizaciones
// de todas las formas (web y nativas).
import { UpdateBanner } from "@/components/pwa/update-banner";
import { AvisoActualizacion } from "@/components/actualizaciones/aviso-actualizacion";
// Núcleo intocable (Ola 307): registra `validarUiSpec` + `validarContraInvariantes`
// en `@/lib/nucleo/paquete-sistema`. Sin este cableado, `revisar` falla CERRADO
// («nucleo-configurado») y ningún paquete compartido sería instalable.
import { ArranqueNucleo } from "@/components/system/arranque-nucleo";
// La orbe se carga sin SSR desde su envoltorio de cliente: aquí (componente de servidor) Next 15
// no admite `dynamic(..., { ssr: false })`.
import OrbeProtomolecula from "@/components/protomolecula/orbe-protomolecula-cliente";
import { A11yBoot } from "@/components/a11y/a11y-boot";
// Foco + anuncio aria-live al cambiar de ruta (SPA), para teclado/lector.
import { RouteFocus } from "@/components/a11y/route-focus";
// Entrada 3D de cada página + coreografía de logos y dock al navegar (sin
// envolver {children}: anima con la Web Animations API y no deja transform).
import { TransicionRutas } from "@/components/movimiento/transicion-rutas";
// MotionConfig raíz: framer-motion respeta prefers-reduced-motion en todo el árbol.
import { MotionConfig } from "framer-motion";
// Receptor global de "Solicitar archivo a esta neurona" (subida universal de
// archivos, Adenda 64 §9): escucha 'file-request' en el canal de cuenta y
// muestra el diálogo para elegir/subir. Sin UI hasta que llega una solicitud.
import { FileRequestListener } from "@/components/files/file-request-listener";
// Fragua de Widgets GLOBAL (Adenda 63 §2): escucha 'starseed:open-forge' y abre
// la MISMA Fragua del dashboard en CUALQUIER ruta (antes solo funcionaba dentro
// de /dashboard). Persiste los widgets forjados con el mismo mecanismo local +
// sync que el dashboard. Sin UI hasta que llega el evento.
import { GlobalForgeHost } from "@/components/creation/global-forge-host";
// Editor Universal GLOBAL (Adenda 71-ter · I3): escucha 'starseed:open-editor'
// (disparado desde el Centro de Creación de StarSeed) y abre la MISMA
// UniversalEditor en CUALQUIER ruta, aunque la ventana Exocórtex esté cerrada.
import { GlobalEditorHost } from "@/components/creation/global-editor-host";
// Alarmas propias del usuario (invitaciones a eventos, recordatorios…):
// @/lib/alarms/alarms.ts. Global (root), a diferencia del <AlarmScheduler/>
// del Sincrómetro (que vive solo dentro de (app), atado a CalendarProvider) —
// las alarmas deben sonar también desde /messages y /correos (fuera de (app)).
import { AlarmsEngine } from "@/components/alarms/alarms-engine";
import { MontajeGlobalMensajeria } from "@/components/mensajeria/montaje-global";
import { MontajeConsumo } from "@/components/consumo/montaje-consumo";
// Fondos animados del CATÁLOGO DE TEMAS (theme-engine.ts + theme-catalog.ts):
// matrix-rain/estrellas/gradiente-aurora/weather-live. Sin efecto salvo que
// un ThemePack del catálogo los active (data-ss-background en <html>).
// Adenda 136: ThemeBackgroundHost arrastra el módulo weather/NOAA (usado por
// el tema "climatico") — también se carga vía dynamic ssr:false, ver import
// de dynamic-heavy-backgrounds.tsx más abajo.
import {
  DynamicWebGLBackground,
  DynamicSplineDefaultBackground,
  DynamicThemeBackgroundHost,
} from "@/components/backgrounds/dynamic-heavy-backgrounds";
// Notificaciones y ventanas emergentes de las apps instaladas (Adenda 69 · J-1):
// el bridge PERSISTE las notificaciones de apps en el centro y valida los
// postMessage de iframes; el host pinta los popups apilables. Sin UI hasta que
// una app notifica/abre un popup.
import { AppNotifyBridge } from "@/components/notifications/app-notify-bridge";
import { AppPopupHost } from "@/components/notifications/app-popup-host";
// (NOT1108A) Avisos de mensajes nuevos: dentro del OS y del sistema; pulsar uno abre su chat. Sin UI.
import { AbrirConMount } from "@/components/abrir-con/abrir-con-mount"; // ABR1223
import { AvisosMensajesMount } from "@/components/notifications/avisos-mensajes-mount";
import { RegistroSenalesControlMount } from "@/components/notifications/registro-senales-control-mount"; // DIR1125N
// Auto-actualización de la Biblioteca (Adenda 69 · J-2): si está activada, aplica
// solas las actualizaciones de los paquetes instalados y avisa. Sin UI.
import { AutoUpdateWatcher } from "@/components/notifications/auto-update-watcher";
// Traducción de la página entera (TRD1020C · Ola 1020U): si el perfil eligió
// autotraducción «siempre» en el contexto «páginas», traduce el DOM visible con
// LibreTranslate de la neurona y sigue los textos nuevos. Sin UI; el original
// queda guardado y «Ver original» (TRD1020G) lo devuelve. GLOBAL — como los
// ajustes de lectura valen en cualquier ruta. Ver src/lib/traduccion/pagina.ts.
import { PaginaVivaMontaje } from "@/components/traduccion/pagina-viva-montaje";
// Guardia global de rechazos de promesas no capturadas (IMG-agentes-reimaginada: evitar-prom).
import { MontajeGuardianGlobal } from "@/components/observabilidad/montaje-guardian-global";

// (1106F) Las cinco fuentes se sirven desde el repo (next/font/local), no desde Google Fonts en cada
// build: Google empezó a dar URLs sin extensión (`fonts.gstatic.com/l/font?kit=…`) y next/font 15.5
// se caía con «Cannot read properties of null (reading '1')», al azar, en el CI y en el A1.
// Subconjunto latino, fuentes variables, licencia SIL OFL 1.1 (src/app/fonts/licencias/).
const fontInter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const fontRoboto = localFont({
  src: "./fonts/roboto-latin.woff2",
  weight: "400 700",
  variable: "--font-roboto",
  display: "swap",
});

const fontOutfit = localFont({
  src: "./fonts/outfit-latin.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  display: "swap",
});

const fontHeadline = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  weight: "300 700",
  variable: "--font-headline",
  display: "swap",
});

const fontCode = localFont({
  src: "./fonts/source-code-pro-latin.woff2",
  weight: "200 900",
  variable: "--font-code",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
  adjustFontFallback: false,
});


/** La dirección pública del OS (gratuita, en Vercel): base de los enlaces absolutos de las tarjetas al compartir. */
const URL_PUBLICA = process.env.NEXT_PUBLIC_SITE_URL || "https://starseed-os.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(URL_PUBLICA),
  title: "StarSeed System",
  description: "Sistema operativo social para la regeneración global",
  applicationName: "StarSeed OS",
  // Tarjeta al compartir el enlace (WhatsApp, Telegram, X, correo…): la imagen la genera `opengraph-image.tsx`.
  openGraph: {
    type: "website",
    siteName: "StarSeed OS",
    title: "StarSeed OS · sistema operativo social descentralizado",
    description: "Democracia directa, creación colectiva e inteligencia propia, abierta y gratuita.",
    url: "/",
    locale: "es_ES",
  },
  twitter: {
    card: "summary_large_image",
    title: "StarSeed OS · sistema operativo social descentralizado",
    description: "Democracia directa, creación colectiva e inteligencia propia, abierta y gratuita.",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "StarSeed",
  },
  icons: {
    icon: [
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/starseed-symbol-square.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon-48.png",
    apple: "/apple-icon.png",
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = {
  themeColor: "#0A0712",
  colorScheme: "dark",
  // viewportFit=cover habilita env(safe-area-inset-*) en toda la app —
  // lo usan los escritorios (barra superior/dock) en notch/isla dinámica.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Las variables de next/font (--font-inter, …) viven en <html>, no en <body>: AppearanceProvider
    // y theme-engine escriben `--font-body: var(--font-inter)` en el ELEMENTO RAÍZ, y un var() se
    // resuelve donde se declara. Con las variables en <body>, en <html> no existían, --font-body
    // quedaba inválida y TODO el OS se pintaba en Times (medido el 2026-09-28 en localhost:9002).
    <html
      lang="es"
      className={cn("dark", fontInter.variable, fontRoboto.variable, fontOutfit.variable, fontHeadline.variable, fontCode.variable)}
      suppressHydrationWarning
    >
      {/* IDI1115N: lang/dir y velo mínimo antes del primer pintado (contrato architecture/idiomas.md §6) */}
      <head>
        <style dangerouslySetInnerHTML={{ __html: CSS_PENDIENTE }} />
        <script dangerouslySetInnerHTML={{ __html: guionArranque(CON_CATALOGO, IDIOMAS.filter((i) => i.dir === "rtl").map((i) => i.codigo)) }} />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-background font-body antialiased"
      >
        {/* Salto de accesibilidad: PRIMER elemento focusable del documento.
            Invisible salvo con foco de teclado; lleva al landmark #main-content. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-lg focus:bg-background focus:px-4 focus:py-2 focus:text-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Saltar al contenido
        </a>
        {/* MotionConfig raíz: todas las animaciones de framer-motion respetan
            `prefers-reduced-motion` del SO (transform/layout se desactivan). */}
        <MotionConfig reducedMotion="user">
        {/* Registro del Service Worker (PWA): instalable + shell offline.
            Defensivo y sin UI; se omite en dev salvo NEXT_PUBLIC_ENABLE_SW=1. */}
        <RegisterSW />
        <ActualizacionNativa />
        <AvisoSinConexion />
        {/* (AUT1129) La página late hacia la app nativa: si muere o se cuelga, la app la recarga sola. */}
        <LatidoWeb />
        {/* (APP1107B · T4) La app de escritorio trajo (o no pudo traer) los datos de la versión anterior. */}
        <AvisoMigracionOrigen />
        {/* (CTL1119F) Vuelta al puerto principal tras rescate: aviso y botón para recrear clave del aparato. */}
        <AvisoCambioOrigen />
        <AsistentePermisos />
        <UpdateBanner />
        {/* Núcleo intocable cableado en el ARRANQUE: deja registrados los dos
            guardianes (UiSpec + invariantes) que revisan cualquier paquete
            compartido antes de instalarlo. Sin UI, idempotente, SSR-safe. */}
        <ArranqueNucleo />
        {/* Accesibilidad aplicada en el ARRANQUE (no solo al abrir el panel):
            contraste, movimiento reducido, texto grande, daltonismo, diana. */}
        <A11yBoot />
        {/* Foco y anuncio de cambio de ruta (SPA) para teclado/lector. */}
        <RouteFocus />
        {/* Transición entre páginas: solo tras navegar en el cliente (nunca en la
            primera carga) y nunca en las rutas de consola. */}
        <TransicionRutas />
        <ThemeProvider
          attribute="class"
          // Oscuro por defecto (Adenda 152): el OS está diseñado dark-first
          // (fondo Spline oscuro + cristal líquido) y el modo claro aún no está
          // barrido (≈515 componentes fijan colores oscuros a mano + falta un
          // fondo claro), así que "system" hacía que un usuario con el SO en claro
          // viera la UI incoherente. Con "dark" como default, quien no elige tema
          // recibe la experiencia diseñada y coherente. `light`/`grey`/`natural`/
          // `glass`/`system` SIGUEN siendo seleccionables (theme-selector) — el
          // modo claro a detalle queda como desarrollo futuro (ver claude/
          // pendiente-modo-claro-2026-08-05.md).
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <AppearanceProvider>
            {/* Transparencia y tonos elegidos por la persona (EST1222B); sin elección no pinta nada. */}
            <EstilosMount />
            <MontajeEstilos />
            <ConfirmProvider>
            <AccountProvider>
            <BoardProvider>
              <UserProvider>
                <NotificationsProvider>
                  <SidebarProvider>
                    <ControlPanelProvider>
                      <PerimeterProvider>
                        <HistorialProvider>
                        {/* Aurora envuelve TODO el árbol visible (incluido el
                            ZenithCurtain/Exocórtex) y monta su orbe universal. */}
                        <AuroraProvider>
                        {/* Rendimiento: fija data-perf y decide cuánto fondo montar.
                            En móviles/gama baja (eco) NO se montan las 6 capas
                            pesadas; queda el fondo estático cristalino StarSeed. */}
                        <PerfController />
                        {/* `data-fondo-os`: lo que el salvapantallas deja a la vista (SAL1224). Sin caja propia. */}
                        <div data-fondo-os className="contents">
                        <SoloFueraDeConsola>
                        <PerfStaticBackdrop />
                        <LiquidGlass /></SoloFueraDeConsola>
                        <PerfHeavyOnly>
                          <DynamicWebGLBackground />
                          <DynamicSplineDefaultBackground />
                          <LiquidPsychedelicBackground />
                          <MateriaVivaBackgroundHost />
                          <LivingBackground />
                          {/* Capas de fondo (Adenda 68 · D): pila ordenada por
                              encima del fondo base — color/degradado/imagen/
                              vídeo/Audiomorphic, con opacidad y mezcla propias.
                              Vacía por defecto ⇒ el OS arranca con UN solo fondo
                              y Audiomorphic NO se monta. */}
                          <BackgroundLayerStack />
                        </PerfHeavyOnly>
                        <SoloFueraDeConsola><CrystalFilters /></SoloFueraDeConsola>
                        <SoloFueraDeConsola><GlobalEnvironment /></SoloFueraDeConsola>
                        {/* Fondo del ThemePack activo (catálogo de temas), si define uno. */}
                        <SoloFueraDeConsola><DynamicThemeBackgroundHost /></SoloFueraDeConsola>
                        </div>
                        <SystemSelectionProvider>
                          {/* Landmark objetivo del salto de accesibilidad y del
                              enfoque por cambio de ruta (RouteFocus). display:contents
                              (clase `contents`) ⇒ no genera caja ni altera el layout
                              de las páginas; solo sirve de ancla de foco (tabIndex=-1). */}
                            <CalendarProvider>
                              <StoriesProvider>
                                <div id="main-content" tabIndex={-1} className="contents">
                                  {children}
                                  <HostVentanasCreacion />
                                </div>
                              </StoriesProvider>
                              <GlobalEntityCreator />
                              <AlarmScheduler />
                              <ActiveAlertModal />
                            </CalendarProvider>
                        </SystemSelectionProvider>
                        <ZenithCurtain />
                        <SideCurtains />
                        <IndicadorCargaGlobal />
                        {/* ORD1114P · banda de «Control entre mis neuronas» y del modo de pruebas de llamadas */}
                        <LimiteDeFallo seccion="global/banda-control" variante="invisible"><BandaControl /></LimiteDeFallo>
                        {/* UNI1115M · host de las ventanas de control remoto: montado una vez, sobrevive a los cambios de sección */}
                        <LimiteDeFallo seccion="global/anfitrion-control" variante="invisible"><AnfitrionControl /></LimiteDeFallo>

                        <SoloFueraDeMinima><OmniDock /></SoloFueraDeMinima>
                        {/* Detección automática de entorno: medios + cuentas de este
                            dispositivo, en cualquier ventana/medio donde se abra el OS. */}
                        <SoloFueraDeConsola><EntornoMontaje /></SoloFueraDeConsola>
                        {/* Pantalla de bloqueo de esta neurona (Ola 382): ligera; la pantalla se carga a demanda. */}
                        <BloqueoMontaje />
                        {/* SAL1224: salvapantallas y bloqueo automático; ligero, lo que se ve se carga a demanda. */}
                        <LimiteDeFallo seccion="global/salvapantallas" variante="invisible"><SalvapantallasMontaje /></LimiteDeFallo>
                        <SoloFueraDeConsola><PinnedWidgetOverlay /></SoloFueraDeConsola>
                        {/* Mini-reproductor global del media center (aparece al reproducir). */}
                        <SoloFueraDeConsola><MediaMiniDock /></SoloFueraDeConsola>
                        {/* Entrada XR universal (§3 c): flotante abajo a la derecha, en toda
                            ruta salvo consola. Sin XR muestra el aviso honesto de su aparato. */}
                        <SoloFueraDeConsola><BotonEntradaXR variante="flotante" /></SoloFueraDeConsola>
                        {/* Sincronización soberana: biblioteca/apps/dashboards ↔ Supabase (defensiva). */}
                        <SovereignSyncMount />
                        {/* Sincronización en TIEMPO REAL entre dispositivos de la cuenta (defensiva). */}
                        <RealtimeSyncProvider />
                        {/* Malla de neuronas (Ola 366): detecta las neuronas de la cuenta y las
                            auto-vincula por WebRTC sin botón + radar de neuronas cercanas de otras
                            cuentas. Excluida de /mando y /voces (máquinas de 8 GB, ver el componente). */}
                        <MallaNeuronasMount />
                        <MotorCristalMountDiferido />
                        <PresenciaNeuronasMount />
                        {/* App Omnifrecuencias en ventana del OS (escucha 'starseed:open-omnifrecuencias'). */}
                        <SoloFueraDeConsola><OmniAppHost /></SoloFueraDeConsola>
                        {/* Estación en vivo sonando en todo el OS + puente postMessage con la app oficial. */}
                        <SoloFueraDeConsola><EstacionVivoMontaje /></SoloFueraDeConsola>
                        {/* Ventana de configuración del fondo Audiomorphic (escucha 'starseed:open-audiomorphic-config'). */}
                        <SoloFueraDeConsola><AudiomorphicConfigHost /></SoloFueraDeConsola>
                        {/* Receptor de solicitudes de archivo entre neuronas de la cuenta (defensivo, sin UI hasta que llega una). */}
                        <FileRequestListener />
                        {/* Notificaciones/popups de apps (J-1): persiste avisos de apps en el centro + valida iframes; pinta popups apilables. */}
                        <AppNotifyBridge />
                        <AppPopupHost />
                        {/* ABR1223: archivos que llegan desde fuera («Abrir con», «Compartir») → /abrir-con. */}
                        <LimiteDeFallo seccion="global/abrir-con" variante="invisible"><AbrirConMount /></LimiteDeFallo>
                        <LimiteDeFallo seccion="global/avisos-mensajes" variante="invisible"><AvisosMensajesMount /></LimiteDeFallo>
                        {/* DIR1125N: señales y control remoto en el Centro de notificaciones, desde cualquier área. */}
                        <LimiteDeFallo seccion="global/registro-senales-control" variante="invisible"><RegistroSenalesControlMount /></LimiteDeFallo>
                        {/* Auto-actualización de la Biblioteca (J-2): aplica solas las actualizaciones si el usuario lo activó. */}
                        <AutoUpdateWatcher />
                        <PaginaVivaMontaje />
                        {/* Fragua de Widgets universal (escucha 'starseed:open-forge' fuera del dashboard). */}
                        <GlobalForgeHost />
                        {/* Editor Universal global (escucha 'starseed:open-editor' desde el Centro de Creación). */}
                        <GlobalEditorHost />
                        <SplineWatermarkCover />
                        <PerimeterInterface />
                        {/* Menú StarSeed móvil · Bloque 4 — asas de borde + deslizar desde
                            cada orilla para abrir los menús cardinales en táctil.
                            Decide por sí mismo si renderizarse (auto/on/off). */}
                        <SoloFueraDeMinima><TrinityEdgeAccess /></SoloFueraDeMinima>
                        {/* ORBE de Aurora: acceso universal a la voz + Menú
                             StarSeed centrado, presente en todas las rutas. */}
                         <SoloFueraDePortada><AuroraWidget /></SoloFueraDePortada>
                         {/* FOR1221A: control directo de Astraura (caja + compañero). Lo abren el orbe y el dock. */}
                         <SoloFueraDeMinima><LimiteDeFallo seccion="global/control-directo" variante="invisible"><CompaneroControl /></LimiteDeFallo></SoloFueraDeMinima>
                         {/* ORBE de Protomolécula: función universal de creación y edición */}
                         <SoloFueraDePortada><OrbeProtomolecula /></SoloFueraDePortada>
{/* Guía dinámica de bienvenida/ayuda: tour vivo que
                              presenta y resalta orbe, menús del Menú StarSeed, Escritorio,
                              Dashboard, Astraura, Perfil, Cerebros y Librería.
                              Arranca sola la primera vez; reabrible siempre. */}
                         <SoloFueraDeMinima tambienEnPortada><AuroraGuide /></SoloFueraDeMinima>
                        {/* Iniciación de cuentas nuevas + alta corta de neurona
                            (Adenda 188): global, en CUALQUIER medio/ruta — antes
                            vivía solo en (app) y el escritorio raíz se lo perdía. */}
                        <OnboardingGate />
                        {/* (2026-09-25) Primer arranque: sin sesión, la bienvenida con
                            «Iniciar sesión o crear cuenta» (a pantalla completa en la app
                            nativa/PWA, discreta en la web); con cuenta y neurona nueva,
                            los ajustes de esa neurona. Raíz y no (app): la app nativa
                            abre /escritorios, que vive en (main). */}
                        <SoloFueraDeConsola><SoloFueraDeMinima><PrimerArranque /></SoloFueraDeMinima></SoloFueraDeConsola>
                        <CapaIdioma />{/* IDI1115N */}
                        {/* (Adenda 193) Ventana «Sistemas de Astraura en esta
                            neurona»: GLOBAL, como el gate y la guía. Vivía solo
                            en (app) y el rito termina en /escritorios —grupo
                            (main)—, así que su turno del orden (rito → sistemas
                            → guía) no llegaba a existir en esa ruta. */}
                        <SoloFueraDeMinima><StartupUpdatesModal /></SoloFueraDeMinima>
                        {/* (Adenda 194) Ventana de perfil del rito: última
                            parada antes del recorrido, en cualquier ruta. */}
                        <SoloFueraDeMinima><VentanaPerfilInicial /></SoloFueraDeMinima>
                         {/* Cursor personalizado + animaciones de clic (config en
                             Apariencia → Cursor; 'starseed.cursorfx.v1'). Global. */}
                         <CursorFxHost />
                         {/* (CUR1221E) Cursor de otra neurona y paso por la orilla. */}
                         <LimiteDeFallo seccion="global/paso-cursor" variante="invisible"><PasoCursorHost /></LimiteDeFallo>
                         <MausbotHostCliente />
                         <AlarmsEngine />
                         <SoloFueraDeMinima><MontajeGlobalMensajeria /></SoloFueraDeMinima>
                        <MontajeConsumo />
                        <MontajeGuardianGlobal />
                        <CommandPalette />
                        <Toaster />
                        <Sonner />
                        {/* (AVS1106A) DENTRO de AppearanceProvider: su ventana usa Dialog y Button, que leen la
                            apariencia; fuera de él tumbaba las apps instaladas al abrirse. */}
                        <AvisoActualizacion />
                        </AuroraProvider>
                        </HistorialProvider>
                      </PerimeterProvider>
                    </ControlPanelProvider>
                  </SidebarProvider>
                </NotificationsProvider>
              </UserProvider>
            </BoardProvider>
            </AccountProvider>
            </ConfirmProvider>
          </AppearanceProvider>
        </ThemeProvider>
        </MotionConfig>
      </body>
    </html >
  );
}
