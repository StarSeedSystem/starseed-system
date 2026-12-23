"use client";

/**
 * Los temas de la persona (PRE1222): guardar el aspecto de ahora con nombre, usarlo, actualizarlo, compartirlo como
 * archivo o en la Biblioteca, e instalar los de otras personas. Están en todos sus aparatos: viajan con la cuenta.
 */
import { useRef, useState } from "react";
import { Download, FolderInput, MoreHorizontal, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { usePresetsInicio } from "@/hooks/use-presets-inicio";
import { downloadDesignFile, saveDesignToLibrary } from "@/lib/design/design-files";
import { PRESETS_INICIO, type PresetInicio } from "@/lib/estilos/presets-inicio";
import { temaAArchivo, type TemaPropio, type TemaRevisado } from "@/lib/estilos/tema-completo";
import { leerArchivoTema } from "@/lib/estilos/temas-archivo";
import { borrarTema, guardarTema } from "@/lib/estilos/temas-almacen";
import { useMyLibraryDestinations } from "@/lib/library/entity-library";
import { abrirGuia } from "@/lib/onboarding/guia-acceso";
import { AvisoInicio } from "./elegir-estilo";
import { RevisarTema } from "./revisar-tema";
import { TarjetaTema } from "./tarjeta-tema";

const BOTON = "min-h-11 cursor-pointer gap-2";

export function MisTemas() {
  const { elegido, propios, aplicar, ponerInicio, guardarActual } = usePresetsInicio();
  const biblioteca = useMyLibraryDestinations().destinations[0]?.ref ?? null;
  const archivo = useRef<HTMLInputElement>(null);
  const [guardando, setGuardando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [conInicio, setConInicio] = useState(true);
  const [revisado, setRevisado] = useState<TemaRevisado | null>(null);
  const [pendiente, setPendiente] = useState<string | null>(null);
  const enUso: PresetInicio | undefined = [...PRESETS_INICIO, ...propios].find((t) => t.id === elegido);

  const usar = (id: string): void => {
    if (id === elegido) return;
    setPendiente(aplicar(id).inicioAplicado ? null : id);
  };

  const guardar = (): void => {
    const r = guardarActual({ nombre: nombre.trim(), conInicio });
    if (!r.ok) { toast.error(r.motivo); return; }
    toast.success(`«${nombre.trim()}» guardado. ${biblioteca ? "Lo tendrás en todos tus aparatos." : "Está en este aparato; con tu cuenta lo tendrás en todos."}`);
    setGuardando(false);
    setNombre("");
  };

  const actualizar = (t: TemaPropio): void => {
    const r = guardarActual({ id: t.id, nombre: t.nombre, descripcion: t.descripcion, conInicio: t.inicio.length > 0 });
    if (r.ok) toast.success(`«${t.nombre}» lleva ahora tu aspecto actual.`, { action: { label: "Deshacer", onClick: () => { guardarTema(t); } } });
    else toast.error(r.motivo);
  };

  const borrar = (t: TemaPropio): void => {
    if (borrarTema(t.id)) toast.success(`«${t.nombre}» borrado de tus temas.`, { action: { label: "Deshacer", onClick: () => { guardarTema(t); } } });
  };

  const aBiblioteca = async (t: PresetInicio): Promise<void> => {
    if (!biblioteca) { toast.error("Inicia sesión para guardarlo en tu Biblioteca.", { action: { label: "Conoce StarSeed", onClick: () => abrirGuia({ desde: "aviso" }) } }); return; }
    const r = await saveDesignToLibrary(biblioteca, temaAArchivo(t));
    if (r.ok) toast.success(`«${t.nombre}» está en tu Biblioteca, en Diseños. Desde ahí puedes compartirlo.`);
    else toast.error("No se pudo guardar en tu Biblioteca.");
  };

  const abrirArchivo = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    const r = await leerArchivoTema(f);
    if (r.ok) setRevisado(r.revisado);
    else toast.error(r.motivo);
  };

  return (
    <section aria-labelledby="mis-temas" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="mis-temas" className="text-sm font-semibold text-foreground">Mis temas</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className={BOTON} onClick={() => archivo.current?.click()}><Upload className="h-4 w-4" aria-hidden /> Instalar desde archivo</Button>
          <Button type="button" size="sm" className={BOTON} onClick={() => setGuardando(true)}><Save className="h-4 w-4" aria-hidden /> Guardar mi aspecto de ahora</Button>
        </div>
        <input
          ref={archivo} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Archivo del tema"
          onChange={(e) => { void abrirArchivo(e.target.files?.[0]); e.target.value = ""; }}
        />
      </div>
      <p className="text-[13px] text-muted-foreground">
        Cambia lo que quieras del fondo, los widgets, los menús, los iconos o el cursor y guárdalo todo junto como un tema tuyo. Puedes compartirlo e instalar los de otras personas.
      </p>
      {propios.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {propios.map((t) => (
            <TarjetaTema
              key={t.id} id={t.id} nombre={t.nombre} para={t.autor ? `De ${t.autor}` : t.para} descripcion={t.descripcion} muestra={t.muestra} inicio={t.inicio}
              radio={t.config.styling.radius} dock={t.config.trinity.dockIconShape} elegido={elegido === t.id} tono="tema" onElegir={() => usar(t.id)}
              acciones={<MenuTema tema={t} onArchivo={() => downloadDesignFile(temaAArchivo(t))} onBiblioteca={() => void aBiblioteca(t)} onActualizar={() => actualizar(t)} onBorrar={() => borrar(t)} />}
            />
          ))}
        </ul>
      )}
      {enUso && !propios.some((t) => t.id === enUso.id) && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <span>Compartir «{enUso.nombre}», el que usas:</span>
          <Button type="button" variant="ghost" size="sm" className={BOTON} onClick={() => downloadDesignFile(temaAArchivo(enUso))}><Download className="h-4 w-4" aria-hidden /> Descargar archivo</Button>
          <Button type="button" variant="ghost" size="sm" className={BOTON} onClick={() => void aBiblioteca(enUso)}><FolderInput className="h-4 w-4" aria-hidden /> Guardar en mi Biblioteca</Button>
        </div>
      )}
      {pendiente && pendiente === elegido && <AvisoInicio tono="tema" onPoner={() => { ponerInicio(pendiente); setPendiente(null); }} />}

      <Dialog open={guardando} onOpenChange={setGuardando}>
        <DialogContent className="max-w-md">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) guardar(); }}>
            <DialogHeader>
              <DialogTitle>Guardar mi aspecto de ahora</DialogTitle>
              <DialogDescription>Guarda el fondo, los colores, la letra, los estilos, los iconos y el cursor que tienes puestos.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="nombre-tema">Nombre</Label>
              <Input id="nombre-tema" value={nombre} maxLength={60} autoFocus onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="tema-inicio" className="text-sm font-normal leading-snug">
                Incluir mis widgets de Inicio. Solo cuáles son y dónde están, nunca lo que has escrito en ellos.
              </Label>
              <Switch id="tema-inicio" checked={conInicio} onCheckedChange={setConInicio} />
            </div>
            <DialogFooter><Button type="submit" className={BOTON} disabled={!nombre.trim()}>Guardar tema</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <RevisarTema revisado={revisado} onCerrar={() => setRevisado(null)} />
    </section>
  );
}

function MenuTema({ tema, onArchivo, onBiblioteca, onActualizar, onBorrar }: {
  tema: TemaPropio; onArchivo: () => void; onBiblioteca: () => void; onActualizar: () => void; onBorrar: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 cursor-pointer" aria-label={`Opciones de ${tema.nombre}`}><MoreHorizontal className="h-4 w-4" aria-hidden /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11 cursor-pointer gap-2" onSelect={onArchivo}><Download className="h-4 w-4" aria-hidden /> Descargar para compartir</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 cursor-pointer gap-2" onSelect={onBiblioteca}><FolderInput className="h-4 w-4" aria-hidden /> Guardar en mi Biblioteca</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 cursor-pointer gap-2" onSelect={onActualizar}><RefreshCw className="h-4 w-4" aria-hidden /> Actualizar con mi aspecto de ahora</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 cursor-pointer gap-2 text-destructive" onSelect={onBorrar}><Trash2 className="h-4 w-4" aria-hidden /> Borrar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
