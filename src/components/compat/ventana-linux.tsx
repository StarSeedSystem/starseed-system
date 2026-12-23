"use client";

/*
 * Ventana del Linux integrado (CMP1223A): terminal del programa, su final y lo que cambió.
 * Los archivos que el programa cambie se devuelven al cerrar; el original no se toca nunca.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { BotonCerrar } from "@/components/ui/boton-cerrar";
// `Button` pide el contexto de apariencia, y esta ventana se monta fuera del árbol de la app: solo sus clases.
import { buttonVariants } from "@/components/ui/button";
import { arrancarLinux, nombreInterno, type LinuxIntegrado } from "@/lib/compat/motor-linux";
import { PANTALLA_VACIA, escribirEnPantalla } from "@/lib/compat/pantalla";
import type { ArchivoCompat, ResultadoAbrir } from "@/lib/compat/tipos";
import { acquireFullscreenModal } from "@/lib/ui/fullscreen-modal";

type Fase = { que: "arrancando" } | { que: "abierto" } | { que: "fin"; codigo: number } | { que: "error"; motivo: string };

/** Teclas que no son una letra, como las espera una terminal. */
const TECLAS: Record<string, string> = {
  Enter: "\n", Backspace: "\x7f", Tab: "\t", ArrowUp: "\x1b[A", ArrowDown: "\x1b[B", ArrowRight: "\x1b[C", ArrowLeft: "\x1b[D",
};

export function VentanaLinux({ nombre, datos, alCerrar }: { nombre: string; datos: Uint8Array; alCerrar: (r: ResultadoAbrir) => void }) {
  const [pantalla, setPantalla] = React.useState(PANTALLA_VACIA);
  const [fase, setFase] = React.useState<Fase>({ que: "arrancando" });
  const [cambiados, setCambiados] = React.useState<ArchivoCompat[]>([]);
  const [linea, setLinea] = React.useState("");
  const linux = React.useRef<LinuxIntegrado | null>(null);
  const fin = React.useRef<HTMLDivElement>(null);
  const entrada = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => acquireFullscreenModal(), []);

  React.useEffect(() => {
    let vivo = true;
    let motor: LinuxIntegrado | null = null;
    void (async () => {
      try {
        motor = await arrancarLinux({ onSalida: (t) => { if (vivo) setPantalla((p) => escribirEnPantalla(p, t)); } });
        if (!vivo) return void motor.parar();
        linux.current = motor;
        setFase({ que: "abierto" });
        const interno = nombreInterno(nombre);
        const r = await motor.abrir(interno, datos);
        const lista: ArchivoCompat[] = [];
        for (const n of r.cambiados) {
          const u = await motor.leer(n);
          lista.push({ nombre: n === interno ? nombre : (n.split("/").pop() ?? n), blob: new Blob([new Uint8Array(u)]) });
        }
        if (!vivo) return;
        setCambiados(lista);
        setFase({ que: "fin", codigo: r.codigo });
      } catch (e) {
        if (vivo) setFase({ que: "error", motivo: e instanceof Error ? e.message : "No se pudo abrir." });
      }
    })();
    return () => {
      vivo = false;
      void motor?.parar();
    };
  }, [nombre, datos]);

  React.useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [pantalla]);
  React.useEffect(() => { if (fase.que === "abierto") entrada.current?.focus(); }, [fase.que]);

  const cerrar = React.useCallback(() => {
    if (fase.que === "error") return alCerrar({ ok: false, motivo: fase.motivo });
    const extra = cambiados.length ? { cambiado: cambiados.find((c) => c.nombre === nombre) ?? cambiados[0], cambiados } : {};
    if (fase.que !== "fin") return alCerrar({ ok: false, motivo: "Cerraste la ventana antes de que terminara." });
    // La última línea de texto suele ser la explicación del error.
    const ultima = [...pantalla.lineas].reverse().find((l) => l.trim() && !l.startsWith("starseed:"));
    alCerrar(fase.codigo === 0 ? { ok: true, ...extra } : { ok: false, motivo: ultima ?? `El programa terminó con un error (código ${fase.codigo}).`, ...extra });
  }, [alCerrar, cambiados, fase, nombre, pantalla.lineas]);

  React.useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [cerrar]);

  // El teclado del teléfono no manda teclas sueltas fiables: se escribe la línea y se envía al pulsar Intro.
  const enviar = () => { linux.current?.teclear(`${linea}\n`); setLinea(""); };

  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label={`Linux integrado: ${nombre}`} data-testid="ventana-linux">
      <div className="ss-dialogo flex h-full max-h-[720px] w-full max-w-3xl flex-col gap-3 overflow-hidden rounded-2xl border border-white/10 bg-[#0A0F1D] p-4 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{nombre}</h2>
            <p className="text-xs text-white/70" aria-live="polite" data-testid="linux-fase">
              {fase.que === "arrancando" && <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" aria-hidden />Arrancando el Linux integrado…</span>}
              {fase.que === "abierto" && "En marcha, aislado y sin internet. Trabaja sobre una copia."}
              {fase.que === "fin" && (fase.codigo === 0 ? "Terminó bien." : `Terminó con un error (código ${fase.codigo}).`)}
              {fase.que === "error" && fase.motivo}
            </p>
          </div>
          <BotonCerrar onClick={cerrar} />
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/60 p-3" onClick={() => entrada.current?.focus()}>
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5" data-testid="linux-pantalla">{pantalla.lineas.join("\n")}</pre>
          <div ref={fin} />
        </div>

        {(fase.que === "abierto" || fase.que === "fin") && (
          <div className="flex gap-2">
            <input
              ref={entrada} value={linea} onChange={(e) => setLinea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); enviar(); return; }
                if (e.ctrlKey && /^[cd]$/i.test(e.key) && !window.getSelection()?.toString()) {
                  e.preventDefault();
                  linux.current?.teclear(e.key.toLowerCase() === "c" ? "\x03" : "\x04");
                  return;
                }
                if (!linea && TECLAS[e.key]) { e.preventDefault(); linux.current?.teclear(TECLAS[e.key]); }
              }}
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 font-mono text-sm outline-none focus:border-[#007FFF]"
              placeholder="Escribe aquí y pulsa Intro" aria-label="Escribir en el programa"
              autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
            />
            <button type="button" className={buttonVariants({ variant: "outline" })} onClick={() => linux.current?.teclear("\x03")}>Interrumpir</button>
          </div>
        )}

        {fase.que === "fin" && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span data-testid="linux-cambiados">{cambiados.length ? `Archivos nuevos o cambiados: ${cambiados.map((c) => c.nombre).join(", ")}` : "No cambió ningún archivo."}</span>
            <button type="button" className={buttonVariants()} onClick={cerrar}>{cambiados.length ? "Continuar" : "Cerrar"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
