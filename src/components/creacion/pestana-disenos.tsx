"use client";

import { useMemo, useState } from "react";
import { Palette, Plus, Copy, ExternalLink, Trash2, Edit, Share2, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { listarDisenos, guardarDiseno, borrarDiseno, type DisenoCreacion, type TokensDiseno } from "@/lib/creacion/disenos-almacen";
import { applyThemeTokens } from "@/lib/design/theme-engine";
import { SaveToLibrary } from "@/components/library/save-to-library";
import { useMyLibraryDestinations } from "@/lib/library/entity-library";

type FiltroVisibilidad = "todos" | "privadas" | "publicas" | "malla";
type FiltroOrigen = "todos" | "propias" | "biblioteca" | "variaciones";

export function PestanaDisenos() {
  const [disenos, setDisenos] = useState<DisenoCreacion[]>([]);
  const [filtroVisibilidad, setFiltroVisibilidad] = useState<FiltroVisibilidad>("todos");
  const [filtroOrigen, setFiltroOrigen] = useState<FiltroOrigen>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [disenoEditando, setDisenoEditando] = useState<DisenoCreacion | null>(null);
  const [disenoDuplicando, setDisenoDuplicando] = useState<DisenoCreacion | null>(null);
  const [mostrarDialogoNuevo, setMostrarDialogoNuevo] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const { toast } = useToast();

  const cargarDisenos = () => {
    const propios = listarDisenos();
    setDisenos(propios);
  };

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
    const resultado = borrarDiseno(diseno.id);
    if (resultado.ok) {
      cargarDisenos();
      toast({ title: "Diseño borrado", description: diseno.nombre });
    } else {
      toast({ title: "Error", description: resultado.motivo, variant: "destructive" });
    }
  };

  const handleCrear = () => {
    if (!nuevoNombre.trim()) return;
    const nuevo: DisenoCreacion = {
      id: `propia-${Date.now().toString(36)}`,
      nombre: nuevoNombre.trim(),
      descripcion: "",
      autor: "usuario",
      version: "1.0.0",
      origen: "cuenta",
      visibilidad: "privada",
      tokens: { vars: { "--background": "hsl(0 0% 100%)" }, materialClass: "origami-paper" },
      fechaCreacion: Date.now(),
      fechaActualizacion: Date.now(),
    };
    const resultado = guardarDiseno(nuevo);
    if (resultado.ok) {
      setMostrarDialogoNuevo(false);
      setNuevoNombre("");
      cargarDisenos();
      toast({ title: "Diseño creado", description: nuevoNombre.trim() });
    } else {
      toast({ title: "Error", description: resultado.motivo, variant: "destructive" });
    }
  };

  const handleAplicar = (diseno: DisenoCreacion) => {
    applyThemeTokens(diseno.tokens);
    toast({ title: "Tema aplicado", description: "Cambia el aspecto de toda StarSeed OS.", duration: 5000 });
  };

  const { destinations } = useMyLibraryDestinations();
  const selfRef = destinations[0]?.ref;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Diseños de Creación</h2>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setMostrarDialogoNuevo(true)}>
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
                    <Button variant="ghost" size="sm">
                      <ExternalLink className="h-4 w-4" />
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
                    <DropdownMenuItem onClick={() => handleBorrar(diseno)} disabled>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Borrar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardTitle>
              <Badge variant={diseno.visibilidad === "publica" ? "default" : "secondary"}>
                {diseno.visibilidad}
              </Badge>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-2">{diseno.descripcion}</p>
              <div className="text-xs text-muted-foreground">
                Autor: {diseno.autor} • v{diseno.version}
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
          <p>No hay diseños que coincidan con los filtros.</p>
        </div>
      )}

      <Dialog open={mostrarDialogoNuevo} onOpenChange={setMostrarDialogoNuevo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo diseño</DialogTitle>
            <DialogDescription>Crear un nuevo diseño para el Centro de Creación.</DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Nombre del diseño"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMostrarDialogoNuevo(false)}>Cancelar</Button>
            <Button onClick={handleCrear}>Crear</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}