"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Palette, Plus, Copy, MoreVertical, Trash2, Edit, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { EVENTO_CAMBIO_DISENOS, listarDisenos, guardarDiseno, borrarDiseno, type DisenoCreacion } from "@/lib/creacion/disenos-almacen";
import { aplicarDisenoComoTema, COLORES_DISENO, hexAHsl, hslAHex, normalizarVars, varsIniciales } from "@/lib/creacion/disenos-tema";
import { SaveToLibrary } from "@/components/library/save-to-library";
import { Textarea } from "@/components/ui/textarea";

type FiltroVisibilidad = "todos" | "privadas" | "publicas" | "malla";
type FiltroOrigen = "todos" | "propias" | "biblioteca" | "variaciones";

const ETIQUETA_VIS: Record<DisenoCreacion["visibilidad"], string> = { privada: "Privado", publica: "Público", malla: "Malla" };

/** Nombre, descripción y colores de un diseño, con la muestra al lado. Nada se guarda hasta «Guardar». */
function EditorDiseno({ diseno, alGuardar, alCancelar }: { diseno: DisenoCreacion; alGuardar: (d: DisenoCreacion) => void; alCancelar: () => void }) {
  const [nombre, setNombre] = useState(diseno.nombre);
  const [descripcion, setDescripcion] = useState(diseno.descripcion);
  const [vars, setVars] = useState<Record<string, string>>(() => ({ ...varsIniciales(), ...normalizarVars(diseno.tokens.vars) }));
  const color = (v: string) => hslAHex(vars[v] ?? "") ?? "#000000";

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) alGuardar({ ...diseno, nombre: nombre.trim(), descripcion: descripcion.trim(), tokens: { ...diseno.tokens, vars } }); }}>
      <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del diseño" aria-label="Nombre del diseño" maxLength={80} />
      <Textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Descripción (opcional)" aria-label="Descripción del diseño" rows={2} maxLength={500} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          {COLORES_DISENO.map((c) => (
            <label key={c.variable} className="flex cursor-pointer items-center justify-between gap-3 text-sm">
              {c.nombre}
              <input type="color" value={color(c.variable)} onChange={(e) => { const h = hexAHsl(e.target.value); if (h) setVars((v) => ({ ...v, [c.variable]: h })); }} className="h-8 w-14 cursor-pointer rounded border border-white/20 bg-transparent" />
            </label>
          ))}
        </div>
        <div aria-label="Muestra" className="rounded-2xl border border-white/10 p-4" style={{ background: color("background"), color: color("foreground") }}>
          <div className="rounded-xl p-3" style={{ background: color("card") }}>
            <p className="font-semibold">{nombre || "Tu diseño"}</p>
            <p className="text-xs opacity-80">Así se verán los textos sobre una tarjeta.</p>
            <div className="mt-3 flex gap-2">
              <span className="h-6 w-16 rounded-lg" style={{ background: color("primary") }} />
              <span className="h-6 w-16 rounded-lg" style={{ background: color("accent") }} />
            </div>
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={alCancelar}>Cancelar</Button>
        <Button type="submit" disabled={!nombre.trim()}>Guardar</Button>
      </div>
    </form>
  );
}

export function PestanaDisenos() {
  const [disenos, setDisenos] = useState<DisenoCreacion[]>([]);
  const [filtroVisibilidad, setFiltroVisibilidad] = useState<FiltroVisibilidad>("todos");
  const [filtroOrigen, setFiltroOrigen] = useState<FiltroOrigen>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [disenoEditando, setDisenoEditando] = useState<DisenoCreacion | null>(null);
  const { toast } = useToast();

  const cargarDisenos = useCallback(() => setDisenos(listarDisenos()), []);
  useEffect(() => {
    cargarDisenos();
    // También al llegar los de otro aparato de la cuenta (`storage`).
    window.addEventListener(EVENTO_CAMBIO_DISENOS, cargarDisenos);
    window.addEventListener("storage", cargarDisenos);
    return () => {
      window.removeEventListener(EVENTO_CAMBIO_DISENOS, cargarDisenos);
      window.removeEventListener("storage", cargarDisenos);
    };
  }, [cargarDisenos]);

  const disenosFiltrados = useMemo(() => {
    let resultado = disenos;

    if (filtroVisibilidad !== "todos") {
      const vis = filtroVisibilidad === "privadas" ? "privada" :
                   filtroVisibilidad === "publicas" ? "publica" : "malla";
      resultado = resultado.filter(d => d.visibilidad === vis);
    }

    if (filtroOrigen !== "todos") {
      const origen = filtroOrigen === "propias" ? "cuenta" :
                     filtroOrigen === "biblioteca" ? "biblioteca" : "variacion";
      resultado = resultado.filter(d => d.origen === origen);
    }

    if (busqueda.trim()) {
      const q = busqueda.toLowerCase().trim();
      resultado = resultado.filter(d =>
        d.nombre.toLowerCase().includes(q) ||
        d.descripcion.toLowerCase().includes(q)
      );
    }

    return resultado;
  }, [disenos, filtroVisibilidad, filtroOrigen, busqueda]);

  const handleDuplicar = (diseno: DisenoCreacion) => {
    const nuevo: DisenoCreacion = {
      ...diseno,
      id: `copia-${Date.now()}`,
      nombre: `${diseno.nombre} (copia)`,
      autor: diseno.autor,
      origen: "cuenta",
      visibilidad: "privada",
      fechaCreacion: Date.now(),
      fechaActualizacion: Date.now(),
    };
    const resultado = guardarDiseno(nuevo);
    if (resultado.ok) {
      cargarDisenos();
      toast({ title: "Diseño duplicado", description: `${diseno.nombre} se ha guardado como privado` });
    } else {
      toast({ title: "Error", description: resultado.motivo, variant: "destructive" });
    }
  };

  const handleBorrar = (diseno: DisenoCreacion) => {
    if (!confirm(`¿Borrar el diseño «${diseno.nombre}»?`)) return;
    const resultado = borrarDiseno(diseno.id);
    if (resultado.ok) {
      cargarDisenos();
      toast({ title: "Diseño borrado", description: diseno.nombre });
    } else {
      toast({ title: "Error", description: resultado.motivo, variant: "destructive" });
    }
  };

  const handleNuevo = () => setDisenoEditando({
    id: `propia-${Date.now().toString(36)}`,
    nombre: "",
    descripcion: "",
    autor: "usuario",
    version: "1.0.0",
    origen: "cuenta",
    visibilidad: "privada",
    tokens: { vars: varsIniciales() },
    fechaCreacion: Date.now(),
    fechaActualizacion: Date.now(),
  });

  const handleGuardar = (diseno: DisenoCreacion) => {
    const resultado = guardarDiseno(diseno);
    if (resultado.ok) {
      setDisenoEditando(null);
      cargarDisenos();
      toast({ title: "Diseño guardado", description: diseno.nombre });
    } else {
      toast({ title: "No se pudo guardar", description: resultado.motivo, variant: "destructive" });
    }
  };

  const handleAplicar = (diseno: DisenoCreacion) => {
    toast(aplicarDisenoComoTema(diseno)
      ? { title: "Tema aplicado", description: "Cambia el aspecto de todo tu StarSeed OS. Lo quitas en Cuenta › Personalización.", duration: 5000 }
      : { title: "No se pudo aplicar el diseño", variant: "destructive" });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Diseños de Creación</h2>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleNuevo}>
            <Plus className="h-4 w-4 mr-2" />
            Nuevo diseño
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Input
          placeholder="Buscar diseños..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-64"
        />
        <Select value={filtroVisibilidad} onValueChange={(v) => setFiltroVisibilidad(v as FiltroVisibilidad)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Visibilidad" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="privadas">Privadas</SelectItem>
            <SelectItem value="publicas">Públicas</SelectItem>
            <SelectItem value="malla">Malla</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filtroOrigen} onValueChange={(v) => setFiltroOrigen(v as FiltroOrigen)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Origen" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="propias">Mis diseños</SelectItem>
            <SelectItem value="biblioteca">Biblioteca</SelectItem>
            <SelectItem value="variaciones">Variaciones</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {disenosFiltrados.map((diseno) => (
          <Card key={diseno.id} className="hover:shadow-lg transition-shadow">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  {diseno.nombre}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" aria-label={`Opciones de ${diseno.nombre}`}>
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onClick={() => setDisenoEditando(diseno)}>
                      <Edit className="h-4 w-4 mr-2" />
                      Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleDuplicar(diseno)}>
                      <Copy className="h-4 w-4 mr-2" />
                      Duplicar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleBorrar(diseno)}>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Borrar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardTitle>
              <Badge variant={diseno.visibilidad === "publica" ? "default" : "secondary"}>
                {ETIQUETA_VIS[diseno.visibilidad]}
              </Badge>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-2">{diseno.descripcion}</p>
              <div className="text-xs text-muted-foreground">
                {diseno.autor !== "usuario" && `Autor: ${diseno.autor} · `}v{diseno.version}
              </div>
              <div className="mt-2 flex gap-1" aria-hidden>
                {Object.values(normalizarVars(diseno.tokens.vars)).map(hslAHex).filter((c): c is string => !!c).slice(0, 6).map((c, i) => (
                  <span key={`${c}-${i}`} className="h-5 w-5 rounded-full border border-white/20" style={{ background: c }} />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => handleAplicar(diseno)} className="text-xs">
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  Aplicar como tema
                </Button>
                <SaveToLibrary
                  item={{
                    type: "file",
                    title: diseno.nombre,
                    mime: "application/json",
                    content: JSON.stringify(diseno, null, 2),
                    tags: ["diseno-creacion", diseno.origen],
                  }}
                  label="Guardar en biblioteca…"
                  className="text-xs h-7"
                />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {disenosFiltrados.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <Palette className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{disenos.length ? "No hay diseños que coincidan con los filtros." : "Aún no tienes diseños. Crea el primero con «Nuevo diseño»."}</p>
        </div>
      )}

      <Dialog open={disenoEditando !== null} onOpenChange={(abierto) => { if (!abierto) setDisenoEditando(null); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-auto">
          <DialogHeader>
            <DialogTitle>{disenoEditando?.nombre ? "Editar diseño" : "Nuevo diseño"}</DialogTitle>
            <DialogDescription>Elige los colores y mira el resultado en la muestra.</DialogDescription>
          </DialogHeader>
          {disenoEditando && <EditorDiseno key={disenoEditando.id} diseno={disenoEditando} alGuardar={handleGuardar} alCancelar={() => setDisenoEditando(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
