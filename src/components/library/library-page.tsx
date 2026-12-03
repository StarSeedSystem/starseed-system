"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { LibraryBuiltins } from "@/components/library/library-builtins";
import { LibraryStore } from "@/components/library/library-store";
import { LibraryProjects } from "@/components/library/library-projects";
import { LibraryExplorer } from "@/components/library/library-explorer";
import { useLibraryStore } from "@/lib/library/store";
import { LibraryItem } from "@/components/library/library-item";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";

const ESTADOS = [
  { label: "Todo", value: "all", className: "bg-secondary text-secondary-foreground" },
  { label: "En marcha", value: "en-trabajo", className: "bg-amber-500/20 text-amber-600" },
  { label: "Listo", value: "listo", className: "bg-emerald-500/20 text-emerald-600" },
  { label: "Pendiente", value: "en-espera", className: "bg-cyan-500/20 text-cyan-600" },
  { label: "Pausa", value: "pausa", className: "bg-red-500/20 text-red-600" },
] as const;

const CATEGORIAS = [
  { label: "IA", value: "ia", icon: "🧠" },
  { label: "Apps", value: "apps", icon: "📱" },
  { label: "Proyectos", value: "proyectos", icon: "📦" },
  { label: "Diseño", value: "diseno", icon: "🎨" },
] as const;

export function LibraryPage() {
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState<"all" | "en-trabajo" | "listo" | "en-espera" | "pausa">("all");
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>("all");
  const items = useLibraryStore((state) => state.items);
  const filtrarItems = useLibraryStore((state) => state.filtrarItems);

  const itemsFiltrados = useMemo(() => {
    return filtrarItems(busqueda, estadoFiltro, categoriaFiltro);
  }, [items, busqueda, estadoFiltro, categoriaFiltro, filtrarItems]);

  return (
    <div className="container mx-auto py-6 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Biblioteca</h1>
          <p className="text-muted-foreground">
            Tu biblioteca personal y el catálogo público del sistema
          </p>
        </div>
      </header>

      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar en la biblioteca..."
            className="pl-10"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
      </div>

      <Tabs defaultValue="tab-todo" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="tab-todo">Todo</TabsTrigger>
          <TabsTrigger value="tab-tienda">Tienda en vivo</TabsTrigger>
          <TabsTrigger value="tab-produccion">Producción StarSeed</TabsTrigger>
        </TabsList>

        <TabsContent value="tab-todo" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <LibraryBuiltins />
            <LibraryStore />
          </div>
        </TabsContent>

        <TabsContent value="tab-tienda" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <LibraryExplorer />
          </div>
        </TabsContent>

        <TabsContent value="tab-produccion" className="space-y-4">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {ESTADOS.map((estado) => (
                <Badge
                  key={estado.value}
                  variant={estado.value === estadoFiltro ? "default" : "outline"}
                  className={`cursor-pointer ${estado.className}`}
                  onClick={() => setEstadoFiltro(estado.value)}
                >
                  {estado.label}
                </Badge>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {itemsFiltrados.length > 0 ? (
                itemsFiltrados.map((item) => (
                  <LibraryItem key={item.id} item={item} />
                ))
              ) : (
                <p className="col-span-full text-center text-muted-foreground py-8">
                  No hay elementos que coincidan con tu búsqueda
                </p>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}