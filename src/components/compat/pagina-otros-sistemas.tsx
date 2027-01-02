"use client";

/*
 * Página «Programas de otros sistemas» (CMP1223A): elige un archivo, mira de qué formas se puede abrir aquí y ábrelo.
 */

import * as React from "react";
import { Boxes, Download, ExternalLink, FileUp, Play, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { abrirConForma, clasePrograma, formasDeAbrir, sistemaDelAparato } from "@/lib/compat";
import type { ArchivoCompat, FormaDeAbrir, ResultadoAbrir } from "@/lib/compat";

const ETIQUETA: Record<FormaDeAbrir["estado"], { texto: string; clase: string }> = {
  listo: { texto: "Listo", clase: "border-emerald-400/40 text-emerald-300" },
  instalable: { texto: "Se puede instalar", clase: "border-amber-400/40 text-amber-300" },
  "en-otra-neurona": { texto: "En otro aparato tuyo", clase: "border-sky-400/40 text-sky-300" },
  "no-posible": { texto: "No se puede", clase: "border-white/20 text-white/60" },
};

const EJEMPLO = `# Un guion de Python corriendo en el Linux integrado de StarSeed OS
import platform
quien = input("¿Cómo te llamas? ")
print("Hola,", quien, "desde", platform.system(), platform.machine())
open("saludo.txt", "w").write("Hola, " + quien + "\\n")
`;

function descargar(a: ArchivoCompat) {
  if (!a.blob) return;
  const url = URL.createObjectURL(a.blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = a.nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function PaginaOtrosSistemas() {
  const [archivo, setArchivo] = React.useState<File | null>(null);
  const [formas, setFormas] = React.useState<FormaDeAbrir[] | null>(null);
  const [resultado, setResultado] = React.useState<ResultadoAbrir | null>(null);
  const [abriendo, setAbriendo] = React.useState(false);
  const selector = React.useRef<HTMLInputElement>(null);

  const elegir = React.useCallback(async (f: File) => {
    setArchivo(f);
    setFormas(null);
    setResultado(null);
    setFormas(await formasDeAbrir({ nombre: f.name, mime: f.type, tamano: f.size, sistema: sistemaDelAparato() }));
  }, []);

  const abrir = async (forma: FormaDeAbrir, f: File) => {
    setAbriendo(true);
    setResultado(null);
    setResultado(await abrirConForma(forma, { nombre: f.name, blob: f }));
    setAbriendo(false);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-32 sm:p-8" data-testid="pagina-otros-sistemas">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Boxes className="h-6 w-6 text-[#10B981]" aria-hidden />Programas de otros sistemas</h1>
        <p className="text-sm text-muted-foreground">Elige un programa hecho para otro sistema. StarSeed OS te dice si puede abrirlo en este aparato y cómo. Tu archivo original no se toca.</p>
      </header>

      <div
        className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/20 bg-white/5 p-8 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void elegir(f); }}
      >
        <input ref={selector} type="file" className="hidden" data-testid="otros-sistemas-archivo" onChange={(e) => { const f = e.target.files?.[0]; if (f) void elegir(f); e.target.value = ""; }} />
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" className="cursor-pointer" onClick={() => selector.current?.click()}><FileUp className="mr-2 h-4 w-4" aria-hidden />Elegir archivo</Button>
          <Button type="button" variant="outline" className="cursor-pointer" onClick={() => void elegir(new File([EJEMPLO], "ejemplo.py", { type: "text/x-python" }))}><Terminal className="mr-2 h-4 w-4" aria-hidden />Probar con un ejemplo</Button>
        </div>
        <p className="text-xs text-muted-foreground">O suéltalo aquí. Programas de Linux, Windows y Android, apps de iPhone (.ipa, o el xtool.yml de un proyecto), guiones de terminal y de Python, y sistemas enteros (.iso, .img, .qcow2, .vdi, .vhd, .ova).</p>
      </div>

      {archivo && formas && (
        <section className="space-y-3" aria-label="Formas de abrirlo">
          <h2 className="break-words text-lg font-medium">{archivo.name}</h2>
          {formas.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {clasePrograma(archivo.name, archivo.type) ? "Este programa es de este mismo sistema: ábrelo como siempre." : "No parece un programa de otro sistema que StarSeed OS conozca."}
            </p>
          )}
          {formas.map((f) => (
            <div key={`${f.motor}-${f.titulo}`} className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{f.titulo}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs ${ETIQUETA[f.estado].clase}`}>{ETIQUETA[f.estado].texto}</span>
                </div>
                <p className="text-sm text-muted-foreground">{f.motivo}</p>
                {f.orden && <p className="text-xs text-muted-foreground">En la terminal: <code className="select-all break-all rounded bg-black/40 px-1.5 py-0.5">{f.orden}</code></p>}
              </div>
              {f.estado === "listo" && <Button type="button" className="shrink-0 cursor-pointer" disabled={abriendo} onClick={() => void abrir(f, archivo)}><Play className="mr-2 h-4 w-4" aria-hidden />Abrir</Button>}
              {f.estado === "instalable" && f.enlace && (
                <Button asChild variant="outline" className="shrink-0 cursor-pointer"><a href={f.enlace} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden />Página oficial</a></Button>
              )}
            </div>
          ))}
        </section>
      )}

      {resultado && (
        <section className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-4 text-sm" aria-live="polite" data-testid="otros-sistemas-resultado">
          <p className="font-medium">{resultado.ok ? "El programa terminó bien." : "El programa no terminó bien."}</p>
          {resultado.motivo && <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{resultado.motivo}</pre>}
          {resultado.cambiados?.map((c) => (
            <div key={c.ruta ?? c.nombre} className="flex flex-wrap items-center justify-between gap-2">
              <span className="break-all">{c.nombre}{c.ruta ? ` · guardado en ${c.ruta}` : ""}</span>
              {c.blob && <Button type="button" size="sm" variant="outline" className="cursor-pointer" onClick={() => descargar(c)}><Download className="mr-2 h-4 w-4" aria-hidden />Guardar</Button>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
