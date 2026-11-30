"use client";

/**
 * PanelAlmacenes — Cerebros › Almacenes: panel principal de medios, modalidades,
 * sincronía, carpetas, oferta y mapa de copias.
 *
 * Contrato: architecture/almacenes-cerebros.md y la petición de Maggasukha del 25-11.
 * Cada medio como tarjeta con su medidor (usado, libre, salud, velocidad, en línea),
 * modalidad por medio y por carpeta (arrastrar carpetas a un medio), ajustes de
 * sincronía, oferta a la malla, mapa de copias con avisos de copia única, y
 * preferencias.
 */

import { useCallback, useState } from "react";
import { Folder, HardDrive, Plus, Search, Settings, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  Almacen,
  ContenidoResumido,
  CopiaUbicacion,
  ModalidadAlmacen,
  MapaUbicacionesCerebro,
  TipoAlmacen,
  actualizarEstadoEnLinea,
  crearAlmacen,
  crearOfertaAlmacen,
  esDiscoSistema,
  esFundamental,
  formatearBytes,
  nombreModalidad,
  nombreTipoAlmacen,
  obtenerEstadoCarpeta,
  obtenerResumenCerebro,
  registrarUbicacion,
  type MedidasAlmacen,
  type OfertaCapacidadAlmacen,
  validarReglaDosCopias,
} from "@/lib/almacenes";
import { AjustesSincronia } from "./ajustes-sincronia";
import { MapaCopias, filasMapaCopias, ubicarCarpeta } from "./mapa-copias";
import { OfertaCapas } from "./oferta-capas";
import { TarjetaAlmacen, CarpetaDeTarjeta } from "./tarjeta-almacen";
import { PlanSincronia, planPorDefecto } from "@/lib/almacenes/sincronia";

const GB = BigInt(1_073_741_824);

export interface PanelAlmacenesProps {
  /** Almacenes detectados en esta neurona. */
  almacenes: Almacen[];
  /** Mapa de ubicaciones de carpetas por cerebro. */
  mapaUbicaciones: MapaUbicacionesCerebro;
  /** Planes de sincronía por almacén (idVolumen -> plan). */
  planesSincronia: Record<string, PlanSincronia>;
  /** Ofertas de capacidad por almacén (idVolumen -> oferta). */
  ofertas: Record<string, OfertaCapacidadAlmacen>;
  /** Contenido resumido por almacén (para avisos de copia única). */
  contenidos?: Record<string, ContenidoResumido>;
  /** ID de la neurona actual. */
  neuronaId: string;
  /** Si hay una neurona reconocida del dueño (para "aceptar sin preguntar"). */
  neuronaReconocida?: boolean;
  /** Callbacks de mutación. */
  onAlmacenesChange: (almacenes: Almacen[]) => void;
  onMapaChange: (mapa: MapaUbicacionesCerebro) => void;
  onPlanChange: (almacenId: string, plan: PlanSincronia) => void;
  onOfertaChange: (almacenId: string, oferta: OfertaCapacidadAlmacen) => void;
  onEscanearContenido?: (almacenId: string) => Promise<ContenidoResumido>;
  onFormatear?: (almacenId: string, formato: string, etiqueta: string, confirmacion: string) => Promise<{ ok: boolean; error?: string }>;
  onRenombrar?: (almacenId: string, nuevoNombre: string) => Promise<{ ok: boolean; error?: string }>;
  onMontar?: (almacenId: string) => Promise<{ ok: boolean; error?: string }>;
  onDesmontar?: (almacenId: string) => Promise<{ ok: boolean; error?: string }>;
}

function initialMedidas(): MedidasAlmacen {
  return {
    totalBytes: BigInt(0),
    libreBytes: BigInt(0),
    velocidadLecturaMbps: 0,
    velocidadEscrituraMbps: 0,
    salud: "desconocida",
    sistemaArchivos: "desconocido",
    enLinea: false,
    neuronaId: "",
  };
}

function PanelAlmacenes({
  almacenes: almacenesIniciales,
  mapaUbicaciones: mapaInicial,
  planesSincronia: planesIniciales,
  ofertas: ofertasIniciales,
  contenidos: contenidosIniciales = {},
  neuronaId,
  neuronaReconocida = false,
  onAlmacenesChange,
  onMapaChange,
  onPlanChange,
  onOfertaChange,
  onEscanearContenido,
  onFormatear,
  onRenombrar,
  onMontar,
  onDesmontar,
}: PanelAlmacenesProps) {
  const [almacenes, setAlmacenes] = useState<Almacen[]>(almacenesIniciales);
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>(mapaInicial);
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>(planesIniciales);
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>(ofertasIniciales);
  const [contenidos, setContenidos] = useState<Record<string, ContenidoResumido>>(contenidosIniciales);
  const [busqueda, setBusqueda] = useState("");
  const [carpetaArrastrada, setCarpetaArrastrada] = useState<{ cerebroId: string; ruta: string } | null>(null);
  const [dialogoFormatear, setDialogoFormatear] = useState<{ almacen: Almacen; sistema: "linux" | "macos" | "windows" | "android" } | null>(null);

  const almacenFiltrados = almacenes.filter((a) =>
    a.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    a.idVolumen.toLowerCase().includes(busqueda.toLowerCase()) ||
    nombreTipoAlmacen(a.tipo).toLowerCase().includes(busqueda.toLowerCase())
  );

  const handleAlmacenChange = useCallback((nuevosAlmacenes: Almacen[]) => {
    setAlmacenes(nuevosAlmacenes);
    onAlmacenesChange(nuevosAlmacenes);
  }, [onAlmacenesChange]);

  const handleMapaChange = useCallback((nuevoMapa: MapaUbicacionesCerebro) => {
    setMapa(nuevoMapa);
    onMapaChange(nuevoMapa);
  }, [onMapaChange]);

  const handlePlanChange = useCallback((almacenId: string, plan: PlanSincronia) => {
    setPlanes((prev) => ({ ...prev, [almacenId]: plan }));
    onPlanChange(almacenId, plan);
  }, [onPlanChange]);

  const handleOfertaChange = useCallback((almacenId: string, oferta: OfertaCapacidadAlmacen) => {
    setOfertas((prev) => ({ ...prev, [almacenId]: oferta }));
    onOfertaChange(almacenId, oferta);
  }, [onOfertaChange]);

  const handleModalidadAlmacen = useCallback((almacenId: string, modalidad: ModalidadAlmacen) => {
    handleAlmacenChange(
      almacenes.map((a) => (a.idVolumen === almacenId ? { ...a, modalidad } : a))
    );
  }, [almacenes, handleAlmacenChange]);

  const handleModalidadCarpeta = useCallback((ruta: string, modalidad: ModalidadAlmacen) => {
    for (const cerebroId of Object.keys(mapa)) {
      if (mapa[cerebroId]?.carpetas[ruta]) {
        const nuevoMapa = registrarUbicacion(mapa, cerebroId, ruta, {
          ...mapa[cerebroId].carpetas[ruta].copias[0],
          modalidad,
          esFundamental: esFundamental(modalidad),
        });
        handleMapaChange(nuevoMapa);
        break;
      }
    }
  }, [mapa, handleMapaChange]);

  const handleSoltarCarpeta = useCallback(
    (almacen: Almacen, cerebroId: string, ruta: string) => {
      if (esDiscoSistema(almacen)) return;
      const nuevoMapa = ubicarCarpeta(mapa, cerebroId, ruta, almacen);
      handleMapaChange(nuevoMapa);
      setCarpetaArrastrada(null);
    },
    [mapa, handleMapaChange]
  );

  const handleDragStart = useCallback((e: React.DragEvent, cerebroId: string, ruta: string) => {
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", JSON.stringify({ cerebroId, ruta }));
    setCarpetaArrastrada({ cerebroId, ruta });
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, almacen: Almacen) => {
      e.preventDefault();
      try {
        const data = JSON.parse(e.dataTransfer.getData("text/plain")) as { cerebroId: string; ruta: string };
        if (data.cerebroId && data.ruta) {
          handleSoltarCarpeta(almacen, data.cerebroId, data.ruta);
        }
      } catch {
        // Ignorar datos inválidos
      }
      setCarpetaArrastrada(null);
    },
    [handleSoltarCarpeta]
  );

  const handleDragEnd = useCallback(() => {
    setCarpetaArrastrada(null);
  }, []);

  const obtenerCerebrosDisponibles = useCallback((): string[] => {
    const cerebros = new Set<string>();
    for (const almacen of almacenes) {
      if (almacen.carpetas) {
        for (const cerebroId of Object.values(almacen.carpetas)) {
          cerebros.add(cerebroId);
        }
      }
    }
    for (const cerebroId of Object.keys(mapa)) {
      cerebros.add(cerebroId);
    }
    return Array.from(cerebros).sort();
  }, [almacenes, mapa]);

  const obtenerCarpetasDisponibles = useCallback(
    (cerebroId: string): string[] => {
      const carpetaSet = new Set<string>();
      if (mapa[cerebroId]) {
        for (const ruta of Object.keys(mapa[cerebroId].carpetas)) {
          carpetaSet.add(ruta);
        }
      }
      for (const almacen of almacenes) {
        if (almacen.carpetas) {
          for (const [ruta, cid] of Object.entries(almacen.carpetas)) {
            if (cid === cerebroId) carpetaSet.add(ruta);
          }
        }
      }
      return Array.from(carpetaSet).sort();
    },
    [almacenes, mapa]
  );

  const handleEscanear = useCallback(
    async (almacenId: string) => {
      if (!onEscanearContenido) return;
      try {
        const contenido = await onEscanearContenido(almacenId);
        setContenidos((prev) => ({ ...prev, [almacenId]: contenido }));
      } catch (error) {
        console.error("Error escaneando contenido:", error);
      }
    },
    [onEscanearContenido]
  );

  const handleAbrirFormatear = useCallback((almacen: Almacen, sistema: "linux" | "macos" | "windows" | "android") => {
    if (esDiscoSistema(almacen)) return;
    setDialogoFormatear({ almacen, sistema });
  }, []);

  const tarjetasAlmacenes = almacenFiltrados.map((almacen) => {
    const carpetasTarjeta: CarpetaDeTarjeta[] = [];
    for (const [cerebroId, cerebro] of Object.entries(mapa)) {
      for (const [ruta, carpeta] of Object.entries(cerebro.carpetas)) {
        const copiaEnEsteAlmacen = carpeta.copias.find((c) => c.almacenId === almacen.idVolumen);
        if (copiaEnEsteAlmacen) {
          carpetasTarjeta.push({
            ruta,
            almacenId: almacen.idVolumen,
            modalidad: copiaEnEsteAlmacen.modalidad as ModalidadAlmacen,
          });
        }
      }
    }

    const plan = planes[almacen.idVolumen] ?? planPorDefecto(almacen.idVolumen);
    const oferta = ofertas[almacen.idVolumen] ?? crearOfertaAlmacen({ cuentaId: neuronaId, activa: false });
    const contenido = contenidos[almacen.idVolumen];
    const libreBytes = Number(almacen.medidas.libreBytes);

    return (
      <TarjetaAlmacen
        key={almacen.idVolumen}
        almacen={almacen}
        carpetas={carpetasTarjeta}
        oferta={oferta}
        sincronia={
          <AjustesSincronia
            plan={plan}
            onPlan={(p) => handlePlanChange(almacen.idVolumen, p)}
            neuronaReconocida={neuronaReconocida}
          />
        }
        onModalidad={(m) => handleModalidadAlmacen(almacen.idVolumen, m)}
        onCarpeta={handleModalidadCarpeta}
        onOferta={(o) => handleOfertaChange(almacen.idVolumen, o)}
      />
    );
  });

  const cerebrosDisponibles = obtenerCerebrosDisponibles();

  return (
    <div className="space-y-6" data-testid="panel-almacenes">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-violet-50">Almacenes</h1>
          <p className="text-sm text-white/50">
            Medios detectados, modalidades, sincronía, mapa de copias y oferta a la malla.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64 max-w-[30%]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/30" aria-hidden="true" />
            <Input
              placeholder="Buscar medio…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-9 border-white/15 bg-black/20 text-white"
              aria-label="Buscar almacén"
            />
          </div>
          <Button variant="outline" size="sm" className="cursor-pointer gap-1.5">
            <Upload className="h-4 w-4" aria-hidden="true" />
            Escanear medios
          </Button>
        </div>
      </div>

      <Tabs defaultValue="medios" className="space-y-4">
        <TabsList className="grid w-full grid-cols-4 bg-white/5 border border-white/10">
          <TabsTrigger value="medios" className="cursor-pointer">Medios ({almacenFiltrados.length})</TabsTrigger>
          <TabsTrigger value="mapa" className="cursor-pointer">
            Mapa de copias {(() => {
              const avisos = validarReglaDosCopias(mapa).incumplimientos.length;
              return avisos > 0 ? `· ${avisos} avisos` : "";
            })()}
          </TabsTrigger>
          <TabsTrigger value="sincronia" className="cursor-pointer">Sincronía</TabsTrigger>
          <TabsTrigger value="oferta" className="cursor-pointer">Oferta a la malla</TabsTrigger>
        </TabsList>

        <TabsContent value="medios" className="space-y-4">
          {almacenFiltrados.length === 0 ? (
            <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm text-center py-12">
              <CardContent>
                <HardDrive className="h-12 w-12 mx-auto text-white/30" aria-hidden="true" />
                <p className="mt-3 text-white/60">
                  {busqueda ? "No hay medios que coincidan con la búsqueda." : "No hay medios detectados. Conecta un USB, disco o configura una neurona/nodo."}
                </p>
                {!busqueda && (
                  <Button variant="outline" size="sm" className="mt-4 cursor-pointer mx-auto gap-1.5">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Añadir medio manual
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{tarjetasAlmacenes}</div>
          )}

          <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="text-base text-violet-50">Añadir carpeta a un medio</CardTitle>
              <CardDescription className="text-white/55">
                Arrastra una carpeta disponible a la tarjeta de un medio para asignarla.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {cerebrosDisponibles.length === 0 ? (
                <p className="text-sm text-white/50">No hay cerebros ni carpetas registradas aún.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {cerebrosDisponibles.map((cerebroId) => {
                    const carpetas = obtenerCarpetasDisponibles(cerebroId);
                    return (
                      <div key={cerebroId} className="space-y-2 rounded-md border border-white/10 bg-black/15 p-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
                          <Folder className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                          <span>{cerebroId}</span>
                          <Badge variant="outline" className="text-[11px] border-white/20 text-white/60">
                            {carpetas.length} {carpetas.length === 1 ? "carpeta" : "carpetas"}
                          </Badge>
                        </div>
                        {carpetas.length === 0 ? (
                          <p className="text-[11px] text-white/40">Sin carpetas registradas</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {carpetas.map((ruta) => (
                              <div
                                key={ruta}
                                className="cursor-grab rounded bg-white/5 px-2 py-1 text-[11px] font-mono text-white/70 hover:bg-white/10 active:cursor-grabbing"
                                draggable
                                onDragStart={(e) => handleDragStart(e, cerebroId, ruta)}
                                onDragEnd={handleDragEnd}
                              >
                                {ruta}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mapa" className="space-y-4">
          <MapaCopias mapa={mapa} />
        </TabsContent>

        <TabsContent value="sincronia" className="space-y-4">
          {almacenFiltrados.length === 0 ? (
            <p className="text-white/50 text-center py-8">No hay medios para configurar sincronía.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {almacenFiltrados.map((almacen) => {
                const plan = planes[almacen.idVolumen] ?? planPorDefecto(almacen.idVolumen);
                return (
                  <Card key={almacen.idVolumen} className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
                    <CardHeader>
                      <CardTitle className="text-base text-violet-50 flex items-center gap-2">
                        <HardDrive className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                        {almacen.nombre}
                      </CardTitle>
                      <CardDescription className="text-white/55">{nombreTipoAlmacen(almacen.tipo)}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <AjustesSincronia
                        plan={plan}
                        onPlan={(p) => handlePlanChange(almacen.idVolumen, p)}
                        neuronaReconocida={neuronaReconocida}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="oferta" className="space-y-4">
          {almacenFiltrados.length === 0 ? (
            <p className="text-white/50 text-center py-8">No hay medios para ofrecer a la malla.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {almacenFiltrados.map((almacen) => {
                if (esDiscoSistema(almacen)) return null;
                const oferta = ofertas[almacen.idVolumen] ?? crearOfertaAlmacen({ cuentaId: neuronaId, activa: false });
                const libreBytes = Number(almacen.medidas.libreBytes);
                return (
                  <Card key={almacen.idVolumen} className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
                    <CardHeader>
                      <CardTitle className="text-base text-violet-50 flex items-center gap-2">
                        <HardDrive className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                        {almacen.nombre}
                      </CardTitle>
                      <CardDescription className="text-white/55">
                        Libre: {formatearBytes(almacen.medidas.libreBytes)} · {nombreTipoAlmacen(almacen.tipo)}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <OfertaCapas
                        oferta={oferta}
                        onOferta={(o) => handleOfertaChange(almacen.idVolumen, o)}
                        libreBytes={libreBytes}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {dialogoFormatear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={() => setDialogoFormatear(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-formatear"
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            {/*
              FormatearDialogo se importaría aquí dinámicamente para evitar
              dependencia circular. Por ahora renderizamos un placeholder.
            */}
            <Card className="bg-background/40 backdrop-blur-sm border-[#39FF14]/20">
              <CardHeader>
                <CardTitle id="titulo-formatear" className="text-base flex items-center justify-between">
                  Formatear «{dialogoFormatear.almacen.nombre}»
                  <Button variant="ghost" size="icon" className="cursor-pointer" onClick={() => setDialogoFormatear(null)}>
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-center">
                <p className="text-sm text-white/70">
                  El diálogo de formateo se cargará aquí. Sistema: {dialogoFormatear.sistema.toUpperCase()}
                </p>
                <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setDialogoFormatear(null)}>
                  Cerrar
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

export { PanelAlmacenes };