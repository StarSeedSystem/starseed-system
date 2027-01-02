"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  X,
  Minimize2,
  Maximize2,
  RotateCw,
  Home,
  Sparkles,
  Pencil,
  Hammer,
  Presentation,
  Send,
  Palette,
  Layout,
  Box,
  Table,
  FileText,
  FileSpreadsheet,
  RefreshCw,
  Share2,
  Cpu,
  Layers,
} from "lucide-react";
import { herramientas, rutaDe, type HerramientaCreacion } from "@/lib/creacion/registro";
import { abrirHerramientaCreacion, esEventoCreacion, extraerDatosEvento, EVENTO_CREACION_ABRIR } from "@/lib/creacion/ventanas";

interface VentanaFlotante {
  id: string;
  herramientaId: string;
  titulo: string;
  icono: React.ReactNode;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimizada: boolean;
  maximizada: boolean;
  ruta: string;
}

const ICONOS: Record<string, React.ReactNode> = {
  lienzo: <Sparkles className="size-4" />,
  editor: <Pencil className="size-4" />,
  fragua: <Hammer className="size-4" />,
  pizarras: <Presentation className="size-4" />,
  pizarra: <Presentation className="size-4" />,
  publicar: <Send className="size-4" />,
  estudio: <Palette className="size-4" />,
  "design-canvas": <Layout className="size-4" />,
  protomolecula: <Cpu className="size-4" />,
  escena: <Box className="size-4" />,
  tabla: <Table className="size-4" />,
  documento: <FileText className="size-4" />,
  presentacion: <FileSpreadsheet className="size-4" />,
  convertir: <RefreshCw className="size-4" />,
  "publicar-rapido": <Send className="size-4" />,
  publish: <Share2 className="size-4" />,
};

function obtenerIcono(id: string): React.ReactNode {
  if (id.startsWith("entidad-")) return <Layers className="size-4" />;
  return ICONOS[id] || <Sparkles className="size-4" />;
}

function obtenerTitulo(id: string): string {
  const herramienta = herramientas().find((h) => h.id === id);
  return herramienta?.nombre || id;
}

export function HostVentanasCreacion() {
  const router = useRouter();
  const [ventanas, setVentanas] = useState<VentanaFlotante[]>([]);
  const zIndexRef = useRef(100);
  const gesto = useRef<{ modo: "mover" | "tamano"; x: number; y: number; win: VentanaFlotante } | null>(null);

  const traerAlFrente = useCallback((id: string, restaurar = true) => {
    zIndexRef.current += 1;
    setVentanas((v) =>
      v.map((win) => (win.id === id ? { ...win, z: zIndexRef.current, minimizada: restaurar ? false : win.minimizada } : win))
    );
  }, []);

  const cerrarVentana = useCallback((id: string) => {
    setVentanas((v) => v.filter((win) => win.id !== id));
  }, []);

  const minimizarVentana = useCallback((id: string) => {
    setVentanas((v) =>
      v.map((win) => (win.id === id ? { ...win, minimizada: !win.minimizada } : win))
    );
  }, []);

  const maximizarVentana = useCallback((id: string) => {
    setVentanas((v) =>
      v.map((win) =>
        win.id === id ? { ...win, maximizada: !win.maximizada, minimizada: false } : win
      )
    );
  }, []);

  const volverAlCentro = useCallback((herramientaId: string) => {
    router.push(`/crear?h=${encodeURIComponent(herramientaId)}`);
  }, [router]);

  const abrirEnVentana = useCallback((herramientaId: string) => {
    const ruta = rutaDe(herramientaId) || `/crear?h=${herramientaId}`;
    const id = `ventana-${herramientaId}-${Date.now()}`;
    const nuevaVentana: VentanaFlotante = {
      id,
      herramientaId,
      titulo: obtenerTitulo(herramientaId),
      icono: obtenerIcono(herramientaId),
      x: window.innerWidth < 1000 ? 16 : 64 + (ventanas.length * 24) % 200,
      y: 80 + (ventanas.length * 24) % 150,
      w: Math.min(900, Math.max(280, window.innerWidth - 32)),
      h: Math.min(650, Math.max(240, window.innerHeight - 120)),
      z: ++zIndexRef.current,
      minimizada: false,
      maximizada: false,
      ruta,
    };
    setVentanas((v) => [...v, nuevaVentana]);
  }, [ventanas.length]);

  const navegarSinVentana = useCallback((herramientaId: string) => {
    router.push(`/crear?h=${encodeURIComponent(herramientaId)}`);
  }, [router]);

  useEffect(() => {
    const handler = (event: Event) => {
      if (!esEventoCreacion(event)) return;
      const datos = extraerDatosEvento(event);
      if (!datos) return;
      if (datos.ventana) {
        abrirEnVentana(datos.id);
      } else {
        navegarSinVentana(datos.id);
      }
    };
    window.addEventListener(EVENTO_CREACION_ABRIR, handler as EventListener);
    return () => window.removeEventListener(EVENTO_CREACION_ABRIR, handler as EventListener);
  }, [abrirEnVentana, navegarSinVentana]);

  // Captura del puntero: sin ella, al pasar por encima del marco la ventana se quedaba a medio camino.
  const empezarGesto = (e: React.PointerEvent<HTMLElement>, win: VentanaFlotante, modo: "mover" | "tamano") => {
    if (e.button !== 0 || win.maximizada || (e.target as HTMLElement).closest("button")) return;
    traerAlFrente(win.id, false);
    gesto.current = { modo, x: e.clientX, y: e.clientY, win };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const seguirGesto = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesto.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const cambio = g.modo === "mover"
      // La barra siempre queda a mano: no se puede perder la ventana fuera de la pantalla.
      ? { x: Math.min(window.innerWidth - 120, Math.max(120 - g.win.w, g.win.x + dx)), y: Math.min(window.innerHeight - 48, Math.max(0, g.win.y + dy)) }
      : { w: Math.max(280, g.win.w + dx), h: Math.max(240, g.win.h + dy) };
    setVentanas((v) => v.map((w) => (w.id === g.win.id ? { ...w, ...cambio } : w)));
  };
  const acabarGesto = () => { gesto.current = null; };
  const manejadores = { onPointerMove: seguirGesto, onPointerUp: acabarGesto, onPointerCancel: acabarGesto };

  return (
    <div className="fixed inset-0 pointer-events-none z-[90]">
      {/* Sin reordenar: mover un marco de sitio en la página lo recarga y se pierde lo escrito. El orden lo da zIndex. */}
      {ventanas.map((win) => (
          <div
            key={win.id}
            className={cn(
              "fixed pointer-events-auto bg-slate-950/95 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl",
              "flex flex-col overflow-hidden",
              win.maximizada && "inset-0 rounded-none"
            )}
            style={{
              left: win.maximizada ? 0 : win.x,
              top: win.maximizada ? 0 : win.y,
              width: win.maximizada ? "100vw" : win.minimizada ? 320 : win.w,
              height: win.maximizada ? "100dvh" : win.minimizada ? "auto" : win.h,
              zIndex: win.z,
            }}
            onPointerDownCapture={() => { if (win.z !== zIndexRef.current) traerAlFrente(win.id, false); }}
          >
            <div
              data-testid="barra-ventana"
              onPointerDown={(e) => empezarGesto(e, win, "mover")}
              {...manejadores}
              className={cn(
                "touch-none flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-fuchsia-500/10 to-cyan-500/10 border-b border-white/20 cursor-move select-none",
                "rounded-t-2xl",
                win.maximizada && "rounded-none"
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium text-white/90">
                {win.icono}
                <span className="truncate max-w-[200px]">{win.titulo}</span>
              </span>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); volverAlCentro(win.herramientaId); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Volver al centro de creación" aria-label="Volver al centro de creación"
                >
                  <Home className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); minimizarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title={win.minimizada ? "Restaurar" : "Minimizar"} aria-label={win.minimizada ? "Restaurar" : "Minimizar"}
                >
                  <Minimize2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); maximizarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title={win.maximizada ? "Restaurar" : "Maximizar"} aria-label={win.maximizada ? "Restaurar" : "Maximizar"}
                >
                  <Maximize2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); cerrarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer"
                  title="Cerrar" aria-label="Cerrar"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
            {/* Minimizar solo esconde: si se quitara el marco, se perdería lo que hubiera dentro. */}
              <div className={cn("flex-1 min-h-0 relative", win.minimizada && "hidden")}>
                <iframe
                  src={win.ruta}
                  title={win.titulo}
                  className="absolute inset-0 w-full h-full border-0 bg-transparent"
                  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-popups-to-escape-sandbox"
                  referrerPolicy="no-referrer"
                />
              </div>
            {!win.maximizada && !win.minimizada && (
              <div
                className="resize-handle touch-none absolute bottom-0 right-0 w-6 h-6 cursor-se-resize bg-gradient-to-tr from-transparent to-fuchsia-500/30 rounded-br-2xl"
                onPointerDown={(e) => empezarGesto(e, win, "tamano")}
                {...manejadores}
              />
            )}
          </div>
        ))}
    </div>
  );
}

export default HostVentanasCreacion;