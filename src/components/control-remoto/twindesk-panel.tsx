"use client";

/**
 * TwinDeskPanel — Panel de control de TwinDesk (KVM unificado multiplataforma).
 * ===========================================================================
 * Integra https://github.com/InukaAsith/TwinDesk en StarSeed OS como núcleo de
 * la parte «control» y «malla»: un solo ratón y teclado para varios dispositivos,
 * portapapeles y archivos compartidos, pantallas remotas en ventanas locales.
 *
 * Diseño: Crystal Liquid Glass (cards border-white/10 bg-black/20, acentos
 * cian #00F0FF), iconos SIEMPRE Lucide, cursor-pointer, transiciones 200 ms.
 * SSR-safe. Nunca lanza ni descarga nada: solo muestra enlaces oficiales.
 */

import { useEffect, useState } from "react";
import {
  Cpu,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Monitor,
  MousePointer,
  Smartphone,
  Tablet,
  Tv,
  Wifi,
  CheckCircle,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  TWINDESK_PLATFORMS,
  TWINDESK_RELEASES_URL,
  TWINDESK_WEB_URL,
  detectTwinDeskPlatform,
  type TwinDeskPlatform,
  type TwinDeskPlatformInfo,
} from "@/lib/twindesk/platform";

const PLATFORM_ICONS: Record<TwinDeskPlatform, React.ComponentType<{ className?: string }>> = {
  macos: Monitor,
  windows: Cpu,
  linux: Cpu,
  android: Smartphone,
  ios: Tablet,
  web: Globe,
  tv: Tv,
  server: HardDrive,
};

function PlatformCard({ platform, currentPlatform }: { platform: TwinDeskPlatformInfo; currentPlatform: TwinDeskPlatform | null }) {
  const isCurrent = platform.id === currentPlatform;
  const statusIcon = platform.canRunNative
    ? <CheckCircle className="h-4 w-4 text-emerald-400" />
    : <AlertCircle className="h-4 w-4 text-amber-400" />;
  const Icon = PLATFORM_ICONS[platform.id];

  return (
    <Card
      className={cn(
        "border-white/10 bg-black/20 transition-all duration-200",
        isCurrent && "border-cyan-400/40 bg-cyan-500/5 ring-1 ring-cyan-400/20",
      )}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className={cn("flex-shrink-0 p-2 rounded-xl", isCurrent ? "bg-cyan-500/20" : "bg-white/5")}>
            <Icon className="h-5 w-5 text-cyan-300" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-medium text-white">{platform.label}</h4>
              {isCurrent && <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">Este dispositivo</span>}
              <span className="flex-shrink-0">{statusIcon}</span>
            </div>
            <p className="mt-1 text-sm text-white/60">{platform.description}</p>
            {platform.download && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  asChild
                  className="cursor-pointer gap-1.5 border-white/15 hover:border-cyan-400/40"
                >
                  <a
                    href={TWINDESK_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Download className="h-3.5 w-3.5" /> {platform.download.label}
                  </a>
                </Button>
                <span className="text-[11px] text-white/40">{platform.download.size}</span>
                <span className="text-[11px] text-white/30">·</span>
                <span className="text-[11px] text-white/40">{platform.download.requirement}</span>
              </div>
            )}
            {!platform.canRunNative && platform.id !== "web" && (
              <Button
                size="sm"
                variant="ghost"
                asChild
                className="mt-2 cursor-pointer gap-1.5 text-white/70 hover:text-cyan-300"
              >
                <a href={TWINDESK_WEB_URL} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir TwinDesk Web
                </a>
              </Button>
            )}
            {platform.download && (
              <p className="mt-2 text-[11px] text-amber-300/80 flex items-center gap-1">
                <AlertCircle className="h-3 w-3" /> {platform.download.note}
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function HowItWorks() {
  const steps = [
    { title: "Instala en cada dispositivo", desc: "Descarga TwinDesk desde GitHub Releases e instálalo en tu Mac, Windows, Linux y/o Android. En iOS/iPadOS usa TwinDesk Web (twindesk.local)." },
    { title: "Conecta a la misma red", desc: "Los dispositivos se descubren automáticamente en red local (mDNS/Bonjour). También funciona por Tailscale, Bluetooth o Wi-Fi Direct." },
    { title: "Mueve el ratón al borde", desc: "El cursor pasa al siguiente dispositivo como si fuera un solo escritorio extendido. Arrastras archivos entre ellos al instante." },
    { title: "Usa el teléfono como pantalla/cámara", desc: "Tu Android/iOS se vuelve una pantalla secundaria o cámara para videollamadas en el computador." },
    { title: "Plugins de IA (opcional)", desc: "La tienda de plugins de TwinDesk añade agentes que actúan en cualquier dispositivo de la malla. En StarSeed, conectan con Astraura." },
  ];

  return (
    <Card className="border-white/10 bg-black/20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MousePointer className="h-4 w-4 text-cyan-300" /> Cómo funciona TwinDesk en StarSeed OS
        </CardTitle>
        <CardDescription>
          TwinDesk es software GPL-3.0 independiente. StarSeed OS integra su descubrimiento, enlaces y estado en la malla,
          pero la app corre nativa en cada dispositivo. Nada se descarga ni ejecuta desde aquí.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-4">
          {steps.map((step, i) => (
            <div key={i} className="flex gap-3">
              <div className="flex-shrink-0 w-6 h-6 rounded-full bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 text-sm font-medium">
                {i + 1}
              </div>
              <div>
                <p className="font-medium text-white">{step.title}</p>
                <p className="text-sm text-white/60 mt-0.5">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function TwinDeskWebNotice() {
  return (
    <Card className="border-cyan-400/30 bg-cyan-500/5">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Globe className="h-5 w-5 text-cyan-300 mt-0.5 flex-shrink-0" />
          <div>
            <h4 className="font-medium text-cyan-200">TwinDesk Web — acceso universal</h4>
            <p className="text-sm text-white/70 mt-1">
              En dispositivos donde no quepa la app completa (iOS, Smart TV, servidor sin interfaz, navegador restringido),
              abre <code className="bg-white/5 px-1.5 py-0.5 rounded text-cyan-300 font-mono">{TWINDESK_WEB_URL}</code> en el navegador.
              Funciona como cliente ligero: controlas otros dispositivos, ves sus pantallas y usas portapapeles compartido.
            </p>
            <Button
              size="sm"
              variant="outline"
              asChild
              className="mt-3 cursor-pointer gap-1.5 border-cyan-400/40 text-cyan-300 hover:bg-cyan-500/10"
            >
              <a href={TWINDESK_WEB_URL} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" /> Probar TwinDesk Web
              </a>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function TwinDeskPanel() {
  const [currentPlatform, setCurrentPlatform] = useState<TwinDeskPlatform | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const detect = () => {
      const ua = navigator.userAgent.toLowerCase();
      const hasTouch = navigator.maxTouchPoints > 0;
      const hasFinePointer = window.matchMedia("(pointer:fine)").matches;
      const platform = detectTwinDeskPlatform(ua, hasTouch, hasFinePointer);

      setCurrentPlatform(platform);
      setChecking(false);
    };

    if (typeof window !== "undefined") {
      detect();
    }
  }, []);

  if (checking) {
    return (
      <div className="space-y-4">
        <Card className="border-white/10 bg-black/20">
          <CardContent className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-300" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <Card className="border-white/10 bg-black/20">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MousePointer className="h-4 w-4 text-cyan-300" /> TwinDesk — Control unificado de dispositivos
          </CardTitle>
          <CardDescription>
            Un solo ratón y teclado para todos tus dispositivos. Comparte portapapeles, archivos, notificaciones,
            llamadas y pantallas entre macOS, Windows, Linux, Android, iOS y navegador. Sin cuenta, sin nube, conexiones directas cifradas.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            asChild
            className="cursor-pointer gap-1.5 border-white/15 hover:border-cyan-400/40"
          >
            <a href={TWINDESK_RELEASES_URL} target="_blank" rel="noreferrer">
              <ExternalLink className="h-3.5 w-3.5" /> Ver releases en GitHub
            </a>
          </Button>
          <Button
            size="sm"
            variant="outline"
            asChild
            className="cursor-pointer gap-1.5 border-white/15 hover:border-emerald-400/40"
          >
            <a href={TWINDESK_WEB_URL} target="_blank" rel="noreferrer">
              <Globe className="h-3.5 w-3.5" /> TwinDesk Web (twindesk.local)
            </a>
          </Button>
          <span className="flex items-center text-xs text-white/40">
            Licencia GPL-3.0 · {TWINDESK_PLATFORMS.filter((p) => p.canRunNative).length} plataformas nativas
          </span>
        </CardContent>
      </Card>

      {/* Platform grid */}
      <Card className="border-white/10 bg-black/20">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Cpu className="h-4 w-4 text-cyan-300" /> Plataformas soportadas
          </CardTitle>
          <CardDescription>
            Detectado: <strong>{currentPlatform ? TWINDESK_PLATFORMS.find((p) => p.id === currentPlatform)?.label : "desconocido"}</strong>.
            Instala la app nativa donde sea posible; usa TwinDesk Web en el resto.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {TWINDESK_PLATFORMS.map((platform) => (
              <PlatformCard key={platform.id} platform={platform} currentPlatform={currentPlatform} />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* How it works */}
      <HowItWorks />

      {/* TwinDesk Web notice */}
      <TwinDeskWebNotice />

      {/* Integration with StarSeed malla */}
      <Card className="border-white/10 bg-black/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wifi className="h-4 w-4 text-cyan-300" /> Integración con la malla StarSeed
          </CardTitle>
          <CardDescription>
            TwinDesk usa su propio descubrimiento (mDNS/Bonjour). StarSeed OS expone el estado de la malla
            (neuronas online, radios Meshtastic, salud Wi-Fi) para que sepas qué dispositivos están accesibles.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-white/70">
          <p>• Los dispositivos con TwinDesk instalado aparecen en <strong>Señales → Red Mesh</strong> si usan radio LoRa, o en <strong>Hub → Conexiones</strong> para Wi-Fi/Bluetooth.</p>
          <p>• El elector de caminos (malla) elige el mejor carril: Wi-Fi directo → Bluetooth → red local → relé de cuenta → LoRa (solo órdenes/telemetría).</p>
          <p>• Los plugins de TwinDesk pueden invocar agentes de Astraura en cualquier neurona de la malla (requiere consentimiento).</p>
          <p>• Portapapeles y archivos viajan cifrados extremo a extremo por el carril elegido (nunca por servidores ajenos).</p>
        </CardContent>
      </Card>

      {/* License notice */}
      <Card className="border-amber-400/30 bg-amber-500/5">
        <CardContent className="p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-400 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-white/80">
            <p className="font-medium text-amber-200">Licencia GPL-3.0 — Obligaciones</p>
            <p className="mt-1">Si modificas y distribuyes el código de TwinDesk, debes compartir los cambios bajo la misma licencia. StarSeed OS solo enlaza a los releases oficiales; no incluye ni modifica el código de TwinDesk.</p>
            <p className="mt-1">Permisos necesarios: Accesibilidad en Android, red local en todos los sistemas. En macOS, concede Accesibilidad en Ajustes del Sistema tras la primera ejecución.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default TwinDeskPanel;