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
  const dragRef = useRef<{ ventanaId: string; offsetX: number; offsetY: number } | null>(null);
  const resizeRef = useRef<{ ventanaId: string; startX: number; startY: number; startW: number; startH: number } | null>(null);

  const traerAlFrente = useCallback((id: string) => {
    zIndexRef.current += 1;
    setVentanas((v) =>
      v.map((win) => (win.id === id ? { ...win, z: zIndexRef.current, minimizada: false } : win))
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
    router.push(`/crear?h=${herramientaId}`);
  }, [router]);

  const abrirEnVentana = useCallback((herramientaId: string) => {
    const ruta = rutaDe(herramientaId) || `/crear?h=${herramientaId}`;
    const id = `ventana-${herramientaId}-${Date.now()}`;
    const nuevaVentana: VentanaFlotante = {
      id,
      herramientaId,
      titulo: obtenerTitulo(herramientaId),
      icono: obtenerIcono(herramientaId),
      x: 64 + (ventanas.length * 24) % 200,
      y: 80 + (ventanas.length * 24) % 150,
      w: 900,
      h: 650,
      z: ++zIndexRef.current,
      minimizada: false,
      maximizada: false,
      ruta,
    };
    setVentanas((v) => [...v, nuevaVentana]);
  }, [ventanas.length]);

  const navegarSinVentana = useCallback((herramientaId: string) => {
    router.push(`/crear?h=${herramientaId}`);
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

  const handleMouseDown = (e: React.MouseEvent, ventanaId: string) => {
    if ((e.target as HTMLElement).closest(".resize-handle")) return;
    if ((e.target as HTMLElement).closest(".window-header button")) return;
    const win = ventanas.find((v) => v.id === ventanaId);
    if (!win || win.minimizada || win.maximizada) return;
    traerAlFrente(ventanaId);
    dragRef.current = {
      ventanaId,
      offsetX: e.clientX - win.x,
      offsetY: e.clientY - win.y,
    };
    e.preventDefault();
  };

  const handleResizeMouseDown = (e: React.MouseEvent, ventanaId: string) => {
    const win = ventanas.find((v) => v.id === ventanaId);
    if (!win || win.minimizada || win.maximizada) return;
    traerAlFrente(ventanaId);
    resizeRef.current = {
      ventanaId,
      startX: e.clientX,
      startY: e.clientY,
      startW: win.w,
      startH: win.h,
    };
    e.preventDefault();
    e.stopPropagation();
  };

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (dragRef.current) {
        const win = ventanas.find((v) => v.id === dragRef.current!.ventanaId);
        if (win) {
          setVentanas((v) =>
            v.map((w) =>
              w.id === dragRef.current!.ventanaId
                ? { ...w, x: e.clientX - dragRef.current!.offsetX, y: e.clientY - dragRef.current!.offsetY }
                : w
            )
          );
        }
      }
      if (resizeRef.current) {
        const dx = e.clientX - resizeRef.current.startX;
        const dy = e.clientY - resizeRef.current.startY;
        setVentanas((v) =>
          v.map((w) =>
            w.id === resizeRef.current!.ventanaId
              ? { ...w, w: Math.max(400, resizeRef.current!.startW + dx), h: Math.max(300, resizeRef.current!.startH + dy) }
              : w
          )
        );
      }
    };
    const up = () => {
      dragRef.current = null;
      resizeRef.current = null;
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [ventanas]);

  return (
    <div className="fixed inset-0 pointer-events-none z-[90]">
      {ventanas
        .sort((a, b) => a.z - b.z)
        .map((win) => (
          <div
            key={win.id}
            className={cn(
              "fixed pointer-events-auto bg-white/95 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl transition-all duration-200",
              "flex flex-col overflow-hidden",
              win.minimizada && "h-auto min-w-[200px]",
              win.maximizada && "inset-0 rounded-none"
            )}
            style={{
              left: win.maximizada ? 0 : win.x,
              top: win.maximizada ? 0 : win.y,
              width: win.maximizada ? "100vw" : win.w,
              height: win.maximizada ? "100vh" : win.h,
              zIndex: win.z,
            }}
            onMouseDown={(e) => handleMouseDown(e, win.id)}
          >
            <div
              className={cn(
                "flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-fuchsia-500/10 to-cyan-500/10 border-b border-white/20 cursor-move select-none",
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
                  title="Volver al centro de creación"
                >
                  <Home className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); minimizarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title={win.minimizada ? "Restaurar" : "Minimizar"}
                >
                  <Minimize2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); maximizarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title={win.maximizada ? "Restaurar" : "Maximizar"}
                >
                  <Maximize2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); cerrarVentana(win.id); }}
                  className="grid size-7 place-items-center rounded-lg text-white/70 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer"
                  title="Cerrar"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
            {!win.minimizada && (
              <div className="flex-1 min-h-0 relative">
                <iframe
                  src={win.ruta}
                  title={win.titulo}
                  className="absolute inset-0 w-full h-full border-0 bg-transparent"
                  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-popups-to-escape-sandbox"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
            {!win.maximizada && !win.minimizada && (
              <div
                className="resize-handle absolute bottom-0 right-0 w-6 h-6 cursor-se-resize bg-gradient-to-tr from-transparent to-fuchsia-500/30 rounded-br-2xl"
                onMouseDown={(e) => handleResizeMouseDown(e, win.id)}
              />
            )}
          </div>
        ))}
    </div>
  );
}

export default HostVentanasCreacion;