"use client";

/**
 * FormatearDialogo — Almacenes: ventana para formatear, renombrar, montar y desmontar un medio.
 * Contrato: architecture/almacenes-cerebros.md §6 y la petición de Maggasukha del 25-11.
 *
 * Guardas innegociables:
 * - Nunca el disco del sistema.
 * - Resumen de contenido antes (qué hay y cuánto ocupa).
 * - Si el medio guarda la única copia de algo, no se borra sin confirmación consciente.
 * - Confirmación escrita con el nombre del medio EN ESA neurona.
 * - Una orden remota nunca formatea sola.
 * - Linux: udisks2 por D-Bus (zbus). macOS: diskutil. Windows: Format-Volume (UAC). Android: guía al ajuste del sistema.
 */

import { useCallback, useState } from "react";
import { AlertTriangle, HardDrive, Loader2, RotateCcw, Trash2, Unplug, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Almacen,
  ContenidoResumido,
  FormatoSistema,
  FORMATOS_POR_SISTEMA,
  SistemaObjetivo,
  esDiscoSistema,
  formatearBytes,
  formatosParaSistema,
  nombreModalidad,
  nombreTipoAlmacen,
  validarConfirmacionEscrita,
} from "@/lib/almacenes";

export interface FormatearDialogoProps {
  almacen: Almacen;
  sistema: SistemaObjetivo;
  contenido?: ContenidoResumido;
  onFormatear?: (formato: string, etiqueta: string, confirmacion: string) => Promise<{ ok: boolean; error?: string }>;
  onRenombrar?: (nuevoNombre: string) => Promise<{ ok: boolean; error?: string }>;
  onMontar?: () => Promise<{ ok: boolean; error?: string }>;
  onDesmontar?: () => Promise<{ ok: boolean; error?: string }>;
  onCerrar: () => void;
}

type Paso = "resumen" | "confirmar" | "formateando" | "resultado";

export function FormatearDialogo({
  almacen,
  sistema,
  contenido,
  onFormatear,
  onRenombrar,
  onMontar,
  onDesmontar,
  onCerrar,
}: FormatearDialogoProps) {
  const [paso, setPaso] = useState<Paso>("resumen");
  const [formatoElegido, setFormatoElegido] = useState<string>(() => formatosParaSistema(sistema)[0]?.id ?? "");
  const [etiqueta, setEtiqueta] = useState(almacen.nombre);
  const [confirmacionEscrita, setConfirmacionEscrita] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "exito" | "error" | "aviso"; texto: string } | null>(null);
  const [mostrarDetalles, setMostrarDetalles] = useState(false);

  const formatos = formatosParaSistema(sistema);
  const esSistema = esDiscoSistema(almacen);
  const tieneUnicaCopia = contenido?.avisoUnicaCopia ?? false;
  const formatoInicial = formatos[0]?.id ?? "";

  const resetear = useCallback(() => {
    setPaso("resumen");
    setFormatoElegido(formatoInicial);
    setEtiqueta(almacen.nombre);
    setConfirmacionEscrita("");
    setMensaje(null);
  }, [almacen.nombre, formatoInicial]);

  async function manejarFormatear() {
    if (!onFormatear || !formatoElegido || !confirmacionEscrita.trim()) return;
    if (!validarConfirmacionEscrita(almacen.nombre, confirmacionEscrita)) {
      setMensaje({ tipo: "error", texto: `La confirmación debe ser exactamente «${almacen.nombre}»` });
      return;
    }
    setOcupado(true);
    setMensaje(null);
    setPaso("formateando");
    try {
      const r = await onFormatear(formatoElegido, etiqueta.trim() || almacen.nombre, confirmacionEscrita.trim());
      if (r.ok) {
        setMensaje({ tipo: "exito", texto: `«${almacen.nombre}» formateado como ${formatoElegido.toUpperCase()}.` });
        setPaso("resultado");
      } else {
        setMensaje({ tipo: "error", texto: r.error ?? "No se pudo formatear el medio." });
        setPaso("confirmar");
      }
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "Error inesperado." });
      setPaso("confirmar");
    } finally {
      setOcupado(false);
    }
  }

  async function manejarRenombrar() {
    if (!onRenombrar || !etiqueta.trim() || etiqueta.trim() === almacen.nombre) return;
    setOcupado(true);
    setMensaje(null);
    try {
      const r = await onRenombrar(etiqueta.trim());
      if (r.ok) {
        setMensaje({ tipo: "exito", texto: `Renombrado a «${etiqueta.trim()}».` });
      } else {
        setMensaje({ tipo: "error", texto: r.error ?? "No se pudo renombrar." });
      }
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "Error inesperado." });
    } finally {
      setOcupado(false);
    }
  }

  async function manejarMontar() {
    if (!onMontar) return;
    setOcupado(true);
    setMensaje(null);
    try {
      const r = await onMontar();
      setMensaje(r.ok ? { tipo: "exito", texto: "Medio montado." } : { tipo: "error", texto: r.error ?? "No se pudo montar." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "Error inesperado." });
    } finally {
      setOcupado(false);
    }
  }

  async function manejarDesmontar() {
    if (!onDesmontar) return;
    setOcupado(true);
    setMensaje(null);
    try {
      const r = await onDesmontar();
      setMensaje(r.ok ? { tipo: "exito", texto: "Medio desmontado con seguridad." } : { tipo: "error", texto: r.error ?? "No se pudo desmontar." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "Error inesperado." });
    } finally {
      setOcupado(false);
    }
  }

  if (esSistema) {
    return (
      <Card className="bg-destructive/10 border-destructive/30" aria-labelledby="titulo-sistema">
        <CardHeader>
          <CardTitle id="titulo-sistema" className="text-base flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
            Disco del sistema — acción no permitida
          </CardTitle>
          <CardDescription>
            Este medio es el disco del sistema operativo. No se puede formatear, renombrar ni desmontar desde StarSeed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button variant="ghost" size="sm" className="cursor-pointer" onClick={onCerrar}>
            <X className="h-4 w-4" aria-hidden="true" /> Cerrar
          </Button>
        </CardContent>
      </Card>
    );
  }

  const formatosDisponibles = formatos.length > 0;
  const formatoSeleccionado = formatos.find((f) => f.id === formatoElegido);

  return (
    <Card
      className="bg-background/40 backdrop-blur-sm border-[#39FF14]/20"
      aria-labelledby="titulo-formatear"
      style={{ maxWidth: "520px" }}
    >
      <CardHeader className="pb-3">
        <CardTitle id="titulo-formatear" className="text-base flex items-center gap-2">
          <HardDrive className="h-4 w-4" aria-hidden="true" />
          {paso === "resumen" && "Formatear medio"}
          {paso === "confirmar" && "Confirmar formateo"}
          {paso === "formateando" && "Formateando…"}
          {paso === "resultado" && "Resultado"}
        </CardTitle>
        <CardDescription>
          {almacen.nombre} · {nombreTipoAlmacen(almacen.tipo)} · {formatearBytes(almacen.medidas.totalBytes)}
          {almacen.medidas.sistemaArchivos ? ` · ${almacen.medidas.sistemaArchivos.toUpperCase()}` : ""}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {mensaje && (
          <div
            className={cn(
              "text-xs p-2 rounded-md border",
              mensaje.tipo === "exito" && "bg-green-500/10 border-green-500/30 text-green-300",
              mensaje.tipo === "error" && "bg-destructive/10 border-destructive/30 text-destructive",
              mensaje.tipo === "aviso" && "bg-amber-500/10 border-amber-500/30 text-amber-300",
            )}
            role="status"
          >
            {mensaje.texto}
          </div>
        )}

        {/* Paso 1: Resumen del contenido */}
        {paso === "resumen" && (
          <div className="space-y-4">
            <div className="rounded-md border border-border/40 p-3 space-y-2">
              <p className="text-sm font-medium">Resumen del contenido</p>
              {contenido ? (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">Archivos totales:</span>
                      <span className="ml-2 font-mono">{contenido.totalArchivos.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Ocupado:</span>
                      <span className="ml-2 font-mono">{formatearBytes(contenido.totalBytes)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Libre:</span>
                      <span className="ml-2 font-mono">{formatearBytes(almacen.medidas.libreBytes)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Salud:</span>
                      <span className="ml-2 capitalize">{almacen.medidas.salud}</span>
                    </div>
                  </div>
                  {contenido.cerebrosParciales.length > 0 && (
                    <div>
                      <span className="text-muted-foreground text-xs">Cerebros con partes aquí:</span>
                      <p className="text-xs font-mono mt-0.5">{contenido.cerebrosParciales.join(", ")}</p>
                    </div>
                  )}
                  {tieneUnicaCopia && (
                    <div className="bg-amber-500/10 border-amber-500/30 border rounded-md p-2">
                      <p className="text-xs text-amber-300 flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        <strong>¡Atención!</strong> Este medio tiene la única copia de:{" "}
                        {contenido.unicaCopiaDe.join(", ")}. No se borrará sin tu confirmación escrita.
                      </p>
                    </div>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => setMostrarDetalles(!mostrarDetalles)}
                  >
                    {mostrarDetalles ? "Ocultar detalles" : "Ver desglose por tipo"}
                  </Button>
                  {mostrarDetalles && (
                    <div className="text-[10px] text-muted-foreground space-y-1 max-h-40 overflow-auto">
                      {Object.entries(contenido.porTipo).map(([tipo, data]) => (
                        <div key={tipo} className="flex justify-between">
                          <span>{tipo}</span>
                          <span>{data.count} · {formatearBytes(data.bytes)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Sin datos de contenido (el medio está vacío o no se ha escaneado).</p>
              )}
            </div>

            <Separator />

            <div className="space-y-3">
              <Label htmlFor="formato" className="text-sm font-medium">
                Formato de destino
              </Label>
              {formatosDisponibles ? (
                <Select value={formatoElegido || formatoInicial} onValueChange={setFormatoElegido}>
                  <SelectTrigger id="formato" aria-label="Formato de destino">
                    <SelectValue placeholder="Elige un formato" />
                  </SelectTrigger>
                  <SelectContent>
                    {formatos.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        <div className="space-y-0.5">
                          <span className="font-medium">{f.label}</span>
                          <span className="text-xs text-muted-foreground">{f.descripcion}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-sm text-destructive">
                  No hay formatos compatibles con {sistema.toUpperCase()} en esta versión.
                </p>
              )}

              <Label htmlFor="etiqueta" className="text-sm font-medium">
                Etiqueta del volumen (nombre)
              </Label>
              <Input
                id="etiqueta"
                value={etiqueta}
                onChange={(e) => setEtiqueta(e.target.value)}
                maxLength={32}
                placeholder="Nombre del volumen"
                aria-label="Etiqueta del volumen"
              />

              <Button
                size="sm"
                className="cursor-pointer w-full gap-1.5"
                disabled={ocupado || !formatosDisponibles}
                onClick={() => setPaso("confirmar")}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> Continuar a confirmación
              </Button>
            </div>
          </div>
        )}

        {/* Paso 2: Confirmación escrita */}
        {paso === "confirmar" && (
          <div className="space-y-4">
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <p className="text-sm font-medium text-amber-300 flex items-center gap-1">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Confirmación requerida
              </p>
              <p className="text-xs text-white/80">
                Escribe exactamente el nombre del medio para confirmar que entiendes que <strong>se borrará todo</strong>:
              </p>
              <p className="text-xs font-mono text-cyan-300 bg-background/30 px-2 py-1 rounded">{almacen.nombre}</p>
              {tieneUnicaCopia && (
                <p className="text-xs text-amber-300">
                  ⚠ Este medio tiene la <strong>única copia</strong> de: {contenido?.unicaCopiaDe.join(", ")}.
                </p>
              )}
            </div>

            <Label htmlFor="confirmacion" className="text-sm font-medium">
              Escribe «{almacen.nombre}» para confirmar
            </Label>
            <Input
              id="confirmacion"
              value={confirmacionEscrita}
              onChange={(e) => setConfirmacionEscrita(e.target.value)}
              placeholder="Escribe el nombre aquí"
              aria-label="Confirmación escrita del nombre del medio"
              autoFocus
            />

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="destructive"
                className="cursor-pointer flex-1 gap-1.5"
                disabled={ocupado || !validarConfirmacionEscrita(almacen.nombre, confirmacionEscrita)}
                onClick={manejarFormatear}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Formatear ahora
                {ocupado && <Loader2 className="h-4 w-4 animate-spin" aria-label="Formateando…" />}
              </Button>
              <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado} onClick={() => setPaso("resumen")}>
                Volver
              </Button>
            </div>
          </div>
        )}

        {/* Paso 3: Formateando */}
        {paso === "formateando" && (
          <div className="space-y-3 text-center py-4">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-cyan-300" aria-label="Formateando…" />
            <p className="text-sm">Formateando «{almacen.nombre}» como {formatoSeleccionado?.label.toUpperCase() ?? formatoElegido.toUpperCase()}…</p>
            <p className="text-xs text-muted-foreground">Esto puede tardar unos segundos. No desconectes el medio.</p>
          </div>
        )}

        {/* Paso 4: Resultado */}
        {paso === "resultado" && (
          <div className="space-y-3 text-center py-2">
            <div className="text-green-400 text-4xl" aria-hidden="true">✓</div>
            <p className="text-sm font-medium">Formateo completado</p>
            <p className="text-xs text-muted-foreground">
              «{almacen.nombre}» ahora es {formatoSeleccionado?.label.toUpperCase() ?? formatoElegido.toUpperCase()}.
            </p>
            <Button size="sm" className="cursor-pointer w-full" onClick={onCerrar}>
              Cerrar
            </Button>
          </div>
        )}

        {/* Acciones adicionales (renombrar, montar, desmontar) */}
        {paso === "resumen" && (
          <>
            <Separator />
            <div className="grid gap-2 sm:grid-cols-2">
              {onRenombrar && (
                <Button
                  variant="outline"
                  size="sm"
                  className="cursor-pointer gap-1.5"
                  disabled={ocupado}
                  onClick={manejarRenombrar}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Renombrar
                </Button>
              )}
              {onMontar && !almacen.medidas.enLinea && (
                <Button
                  variant="outline"
                  size="sm"
                  className="cursor-pointer gap-1.5"
                  disabled={ocupado}
                  onClick={manejarMontar}
                >
                  <HardDrive className="h-4 w-4" aria-hidden="true" /> Montar
                </Button>
              )}
              {onDesmontar && almacen.medidas.enLinea && (
                <Button
                  variant="outline"
                  size="sm"
                  className="cursor-pointer gap-1.5"
                  disabled={ocupado}
                  onClick={manejarDesmontar}
                >
                  <Unplug className="h-4 w-4" aria-hidden="true" /> Desmontar
                </Button>
              )}
            </div>
            <Button variant="ghost" size="sm" className="cursor-pointer w-full text-muted-foreground" onClick={onCerrar}>
              <X className="h-4 w-4" aria-hidden="true" /> Cerrar sin cambios
            </Button>
          </>
        )}

        {paso === "confirmar" && (
          <Button variant="ghost" size="sm" className="cursor-pointer w-full text-muted-foreground" onClick={onCerrar}>
            <X className="h-4 w-4" aria-hidden="true" /> Cancelar y cerrar
          </Button>
        )}
      </CardContent>
    </Card>
  );
}