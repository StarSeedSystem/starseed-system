"use client";

// src/components/creacion/vista-proyecto.tsx
// Vista detallada de un proyecto: áreas con sus pizarras, vínculos, participantes,
// fechas e hitos, diseño, «Abrir como página/app».

import { useEffect, useState } from "react";
import { type Proyecto } from "@/lib/creacion/proyectos-almacen";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import { FolderKanban, Users, Link2, Calendar, Target, LayoutDashboard, ExternalLink, Sparkles, Send, Eye, Edit, Plus, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface VistaProyectoProps {
    proyectoId: string;
}

function formatearFecha(fecha: string): string {
    try {
        return new Date(fecha).toLocaleDateString("es-ES", {
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    } catch {
        return fecha;
    }
}

function obtenerIniciales(nombre: string): string {
    return nombre
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
}

export function VistaProyecto({ proyectoId }: VistaProyectoProps) {
    const [proyecto, setProyecto] = useState<Proyecto | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const { toast } = useToast();

    useEffect(() => {
        const cargar = async () => {
            setCargando(true);
            try {
                const res = await fetch(`/api/creacion/proyectos?proyectoId=${proyectoId}`);
                const datos = await res.json();
                if (!datos.ok) throw new Error(datos.error || "Error al cargar");
                setProyecto(datos.data?.[0] ?? null);
            } catch (e) {
                setError(e instanceof Error ? e.message : "Error desconocido");
            } finally {
                setCargando(false);
            }
        };
        cargar();
    }, [proyectoId]);

    if (cargando) {
        return (
            <div className="flex items-center justify-center min-h-[300px]">
                <div className="text-white/60">Cargando proyecto...</div>
            </div>
        );
    }

    if (error || !proyecto) {
        return (
            <div className="text-center py-12 text-rose-400">
                <FolderKanban className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>{error || "Proyecto no encontrado"}</p>
            </div>
        );
    }

    const esDueno = false; // TODO: obtener del usuario actual

    return (
        <div className="space-y-6">
            {/* Cabecera del proyecto */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                        <FolderKanban className="w-7 h-7 text-emerald-300" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold">{proyecto.nombre}</h1>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-white/60">
                            <Badge variant={proyecto.visibilidad === "publica" ? "default" : proyecto.visibilidad === "compartida" ? "secondary" : "outline"}>
                                {proyecto.visibilidad}
                            </Badge>
                            <Badge variant="outline">{proyecto.tipo}</Badge>
                            <span>v{proyecto.version}</span>
                            <span>•</span>
                            <span>Actualizado: {formatearFecha(proyecto.actualizadoEn)}</span>
                        </div>
                        {proyecto.descripcion && <p className="mt-2 text-white/70 max-w-2xl">{proyecto.descripcion}</p>}
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm">
                        <Eye className="h-4 w-4 mr-1" />
                        Ver
                    </Button>
                    {esDueno && (
                        <Button size="sm">
                            <Edit className="h-4 w-4 mr-1" />
                            Editar
                        </Button>
                    )}
                    <Button variant="outline" size="sm">
                        <ExternalLink className="h-4 w-4 mr-1" />
                        Abrir como página/app
                    </Button>
                </div>
            </div>

            {/* Pestañas de contenido */}
            <Tabs defaultValue="areas" className="w-full">
                <TabsList className="grid w-full grid-cols-5">
                    <TabsTrigger value="areas">Áreas y pizarras</TabsTrigger>
                    <TabsTrigger value="vinculos">Vínculos</TabsTrigger>
                    <TabsTrigger value="participantes">Participantes</TabsTrigger>
                    <TabsTrigger value="hitos">Fechas e hitos</TabsTrigger>
                    <TabsTrigger value="diseno">Diseño</TabsTrigger>
                </TabsList>

                {/* Áreas de trabajo con pizarras */}
                <TabsContent value="areas" className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                            <Sparkles className="h-5 w-5 text-emerald-300" />
                            Áreas de trabajo
                        </h3>
                        <Button size="sm">
                            <Plus className="h-4 w-4 mr-1" />
                            Añadir área
                        </Button>
                    </div>
                    {proyecto.areasTrabajo?.length === 0 ? (
                        <Card className="border-dashed border-white/10">
                            <CardContent className="py-12 text-center">
                                <LayoutDashboard className="h-12 w-12 mx-auto mb-4 text-white/30" />
                                <p className="text-white/50">No hay áreas de trabajo. Crea una para organizar pizarras, documentos o escenas.</p>
                                <Button className="mt-4" size="sm">
                                    <Plus className="h-4 w-4 mr-1" />
                                    Crear primera área
                                </Button>
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {proyecto.areasTrabajo.map((area) => (
                                <Card key={area.id} className="hover:shadow-lg transition-shadow">
                                    <CardHeader>
                                        <CardTitle className="flex items-center justify-between">
                                            <span className="flex items-center gap-2">
                                                {area.tipo === "pizarra" && <LayoutDashboard className="h-4 w-4 text-emerald-300" />}
                                                {area.tipo === "documento" && <FolderKanban className="h-4 w-4 text-sky-300" />}
                                                {area.tipo === "tabla" && <Target className="h-4 w-4 text-amber-300" />}
                                                {area.tipo === "escena" && <Sparkles className="h-4 w-4 text-fuchsia-300" />}
                                                {area.nombre}
                                            </span>
                                            <Badge variant="outline" className="text-xs">{area.tipo}</Badge>
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent>
                                        <p className="text-sm text-white/50 mb-2">
                                            {area.referenciaId ? `Ref: ${area.referenciaId}` : "Sin referencia vinculada"}
                                        </p>
                                        <Button size="sm" className="w-full">
                                            Abrir {area.tipo}
                                        </Button>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}
                </TabsContent>

                {/* Vínculos */}
                <TabsContent value="vinculos" className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                            <Link2 className="h-5 w-5 text-emerald-300" />
                            Vínculos del proyecto
                        </h3>
                        <Button size="sm">
                            <Plus className="h-4 w-4 mr-1" />
                            Añadir vínculo
                        </Button>
                    </div>
                    <Card>
                        <CardContent className="pt-6">
                            <p className="text-center text-white/50">Gestión de vínculos en desarrollo.</p>
                            <p className="text-xs text-white/40 mt-1">Páginas, mensajes, publicaciones, apps, archivos, bibliotecas, carpetas, canales, estaciones, cerebros, nodos, neuronas.</p>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Participantes */}
                <TabsContent value="participantes" className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                            <Users className="h-5 w-5 text-emerald-300" />
                            Participantes
                        </h3>
                        <Button size="sm">
                            <Plus className="h-4 w-4 mr-1" />
                            Invitar
                        </Button>
                    </div>
                    <div className="space-y-2">
                        {proyecto.participantes?.length === 0 ? (
                            <Card>
                                <CardContent className="py-8 text-center">
                                    <Users className="h-12 w-12 mx-auto mb-4 text-white/30" />
                                    <p className="text-white/50">No hay participantes adicionales.</p>
                                    <p className="text-xs text-white/40 mt-1">El dueño tiene acceso completo automáticamente.</p>
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-2">
                                {proyecto.participantes.map((p) => (
                                    <Card key={p.userId}>
                                        <CardContent className="py-3 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                                                    <span className="text-xs font-medium text-emerald-300">{obtenerIniciales(p.userId)}</span>
                                                </div>
                                                <div>
                                                    <p className="font-medium">{p.userId}</p>
                                                    <p className="text-xs text-white/50">Rol: {p.rol} • Añadido: {formatearFecha(p.agregadoEn)}</p>
                                                </div>
                                            </div>
                                            <Badge variant="outline">{p.rol}</Badge>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Permisos */}
                    <div className="pt-4 border-t border-white/10">
                        <h4 className="text-sm font-semibold text-white/70 mb-3">Permisos</h4>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {[
                                { key: "lectura", label: "Lectura", icon: <Eye className="h-4 w-4" /> },
                                { key: "escritura", label: "Escritura", icon: <Edit className="h-4 w-4" /> },
                                { key: "admin", label: "Admin", icon: <Users className="h-4 w-4" /> },
                            ].map((perm) => (
                                <Card key={perm.key}>
                                    <CardContent className="py-3">
                                        <div className="flex items-center gap-2 text-white/70 mb-2">
                                            {perm.icon}
                                            <span className="font-medium">{perm.label}</span>
                                        </div>
                                        <p className="text-xs text-white/50">
                                            {proyecto.permisos?.[perm.key as keyof typeof proyecto.permisos]?.length ?? 0} usuarios
                                        </p>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                </TabsContent>

                {/* Fechas e hitos */}
                <TabsContent value="hitos" className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                            <Calendar className="h-5 w-5 text-emerald-300" />
                            Fechas e hitos
                        </h3>
                        <Button size="sm">
                            <Plus className="h-4 w-4 mr-1" />
                            Añadir hito
                        </Button>
                    </div>
                    {proyecto.hitos?.length === 0 ? (
                        <Card className="border-dashed border-white/10">
                            <CardContent className="py-12 text-center">
                                <Calendar className="h-12 w-12 mx-auto mb-4 text-white/30" />
                                <p className="text-white/50">No hay hitos definidos.</p>
                                <p className="text-xs text-white/40 mt-1">Los hitos se sincronizan con el calendario del OS (capa «proyectos»).</p>
                                <Button className="mt-4" size="sm">
                                    <Plus className="h-4 w-4 mr-1" />
                                    Crear primer hito
                                </Button>
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="space-y-2">
                            {proyecto.hitos
                                .slice()
                                .sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha))
                                .map((hito) => (
                                    <Card key={hito.id}>
                                        <CardContent className="py-3 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", hito.completado ? "bg-emerald-500/20 border border-emerald-400/30" : "bg-white/10 border border-white/10")}>
                                                    {hito.completado ? (
                                                        <Target className="h-5 w-5 text-emerald-300" />
                                                    ) : (
                                                        <Calendar className="h-5 w-5 text-white/50" />
                                                    )}
                                                </div>
                                                <div>
                                                    <p className={cn("font-medium", hito.completado ? "line-through text-white/40" : "")}>{hito.titulo}</p>
                                                    <p className="text-xs text-white/50">{formatearFecha(hito.fecha)}</p>
                                                    {hito.descripcion && <p className="text-xs text-white/40">{hito.descripcion}</p>}
                                                </div>
                                            </div>
                                            <Badge variant={hito.completado ? "default" : "outline"}>
                                                {hito.completado ? "Completado" : "Pendiente"}
                                            </Badge>
                                        </CardContent>
                                    </Card>
                                ))}
                        </div>
                    )}
                </TabsContent>

                {/* Diseño */}
                <TabsContent value="diseno" className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                            <Sparkles className="h-5 w-5 text-emerald-300" />
                            Diseño vinculado
                        </h3>
                    </div>
                    {proyecto.disenoVinculado ? (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center justify-between">
                                    <span className="flex items-center gap-2">
                                        <Sparkles className="h-4 w-4 text-emerald-300" />
                                        {proyecto.disenoVinculado}
                                    </span>
                                    <Button size="sm" variant="outline">
                                        <ExternalLink className="h-4 w-4 mr-1" />
                                        Ver diseño
                                    </Button>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-sm text-white/50">Este diseño se aplica como tema del proyecto o de sus páginas.</p>
                                <Button className="mt-2" size="sm">
                                    <Sparkles className="h-4 w-4 mr-1" />
                                    Aplicar como tema
                                </Button>
                            </CardContent>
                        </Card>
                    ) : (
                        <Card className="border-dashed border-white/10">
                            <CardContent className="py-12 text-center">
                                <Sparkles className="h-12 w-12 mx-auto mb-4 text-white/30" />
                                <p className="text-white/50">No hay diseño vinculado.</p>
                                <p className="text-xs text-white/40 mt-1">Vincula un diseño desde la pestaña «Diseños» del Centro de Creación.</p>
                                <Button className="mt-4" size="sm">
                                    <Plus className="h-4 w-4 mr-1" />
                                    Vincular diseño
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>
            </Tabs>
        </div>
    );
}