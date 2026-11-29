"use client";

/**
 * PanelAlmacenes — Cerebros › Almacenes.
 * Tarjetas por medio con medidor, modalidad, sincronía, oferta a la malla,
 * mapa de copias y preferencias. Datos simulados para montaje; el cableado
 * real entra en otra parte de la cadena.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  FolderSync,
  HardDrive,
  Link2,
  MapPin,
  Network,
  RefreshCw,
  Shield,
  Signal,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  ModalidadAlmacen,
  TipoAlmacen,
  formatearBytes,
  nombreModalidad,
  nombreTipoAlmacen,
  type Almacen,
  type SaludAlmacen,
} from "@/lib/almacenes";
import {
  AMBITOS_OFERTA,
  CUANDOS_OFERTA,
  crearOfertaAlmacen,
  etiquetaAmbito,
  type AmbitoOferta,
  type CuandoOferta,
  type OfertaCapacidadAlmacen,
} from "@/lib/almacenes/oferta";
import { planPorDefecto, type Cuando, type Direccion, type ModoCopia, type PlanSincronia } from "@/lib/almacenes/sincronia";
import {
  obtenerResumenCerebro,
  validarReglaDosCopias,
  type CopiaUbicacion,
  type MapaUbicacionesCerebro,
} from "@/lib/almacenes/ubicaciones";

export interface CarpetaAsignada {
  ruta: string;
  almacenId: string;
  modalidad: ModalidadAlmacen;
}

export interface PanelAlmacenesProps {
  almacenes?: Almacen[];
  mapa?: MapaUbicacionesCerebro;
  cerebroId?: string;
  carpetas?: CarpetaAsignada[];
}

const MODALIDADES: ModalidadAlmacen[] = [
  "cerebro-completo",
  "parte",
  "replica",
  "respaldo-vivo",
  "neurona-nodo",
  "secundario",
];

const DIRECCIONES: { id: Direccion; etiqueta: string }[] = [
  { id: "ambas", etiqueta: "Ambas direcciones" },
  { id: "enviar", etiqueta: "Solo enviar" },
  { id: "recibir", etiqueta: "Solo recibir" },
];

const CUANDOS: { id: Cuando; etiqueta: string }[] = [
  { id: "tiempo_real", etiqueta: "Tiempo real" },
  { id: "al_conectar", etiqueta: "Al conectarse" },
  { id: "programada", etiqueta: "Programada" },
  { id: "manual", etiqueta: "A mano" },
];

const MODOS_COPIA: { id: ModoCopia; etiqueta: string }[] = [
  { id: "respaldo_vivo", etiqueta: "Respaldo vivo" },
  { id: "replica_congelada", etiqueta: "Réplica congelada" },
];

function gb(bytes: bigint | number): string {
  const n = typeof bytes === "bigint" ? Number(bytes) : bytes;
  return `${(n / 1_073_741_824).toFixed(1)} GB`;
}

function pctUso(total: bigint, libre: bigint): number {
  const t = Number(total);
  const l = Number(libre);
  if (t <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((t - l) / t) * 100)));
}

function tonoSalud(salud: SaludAlmacen): string {
  if (salud === "excelente" || salud === "buena") return "text-emerald-300 border-emerald-500/40";
  if (salud === "regular") return "text-amber-300 border-amber-500/40";
  if (salud === "critica") return "text-red-300 border-red-500/40";
  return "text-white/60 border-white/20";
}

function etiquetaSalud(salud: SaludAlmacen): string {
  const map: Record<SaludAlmacen, string> = {
    excelente: "Excelente",
    buena: "Buena",
    regular: "Regular",
    critica: "Crítica",
    desconocida: "Sin datos",
  };
  return map[salud];
}

export function crearAlmacenesDemo(): Almacen[] {
  const ahora = "2026-11-25T10:00:00Z";
  return [
    {
      idVolumen: "vol-mac-ssd",
      numeroSerie: "SN-MAC-001",
      tipo: TipoAlmacen.DISCO_INTERNO,
      nombre: "SSD Mac",
      modalidad: ModalidadAlmacen.CEREBRO_COMPLETO,
      medidas: {
        totalBytes: BigInt(512_000_000_000),
        libreBytes: BigInt(188_000_000_000),
        velocidadLecturaMbps: 2800,
        velocidadEscrituraMbps: 2400,
        salud: "excelente",
        sistemaArchivos: "apfs",
        enLinea: true,
        neuronaId: "mac-alex",
      },
      rutaMontaje: "/",
      fechaDeteccion: ahora,
      fechaUltimaConexion: ahora,
    },
    {
      idVolumen: "vol-maggabox-hdd",
      numeroSerie: "S2QTJ9DB106437",
      tipo: TipoAlmacen.DISCO_INTERNO,
      nombre: "Disco Maggabox 500 GB",
      modalidad: ModalidadAlmacen.RESPALDO_VIVO,
      medidas: {
        totalBytes: BigInt(500_107_862_016),
        libreBytes: BigInt(421_000_000_000),
        velocidadLecturaMbps: 30,
        velocidadEscrituraMbps: 25,
        salud: "buena",
        sistemaArchivos: "btrfs",
        enLinea: true,
        neuronaId: "maggabox-a1",
      },
      rutaMontaje: "/srv/starseed-almacen",
      fechaDeteccion: ahora,
      fechaUltimaConexion: ahora,
    },
    {
      idVolumen: "vol-usb-alex",
      numeroSerie: "SN-USB-77",
      tipo: TipoAlmacen.EXTRAIBLE,
      nombre: "USB Copias",
      modalidad: ModalidadAlmacen.REPLICA,
      medidas: {
        totalBytes: BigInt(128_000_000_000),
        libreBytes: BigInt(46_000_000_000),
        velocidadLecturaMbps: 120,
        velocidadEscrituraMbps: 40,
        salud: "regular",
        sistemaArchivos: "exfat",
        enLinea: false,
        neuronaId: "mac-alex",
      },
      rutaMontaje: "/Volumes/USB-COPIAS",
      fechaDeteccion: ahora,
      fechaUltimaConexion: "2026-11-20T08:00:00Z",
    },
  ];
}

export function crearMapaDemo(almacenes: Almacen[]): MapaUbicacionesCerebro {
  const porId = new Map(almacenes.map((a) => [a.idVolumen, a]));
  const mac = porId.get("vol-mac-ssd");
  const hdd = porId.get("vol-maggabox-hdd");
  const usb = porId.get("vol-usb-alex");
  const ahora = "2026-11-25T10:00:00Z";
  const copias = (a: Almacen | undefined, ruta: string, modalidad: ModalidadAlmacen, fundamental: boolean): CopiaUbicacion[] =>
    a
      ? [{
          almacenId: a.idVolumen,
          almacenTipo: a.tipo,
          almacenNombre: a.nombre,
          modalidad,
          enLinea: a.medidas.enLinea,
          rutaEnAlmacen: ruta,
          esFundamental: fundamental,
        }]
      : [];

  return {
    "cerebro-principal": {
      cerebroId: "cerebro-principal",
      fechaActualizacion: ahora,
      carpetas: {
        "/memorias/fundamentales": {
          ruta: "/memorias/fundamentales",
          cerebroId: "cerebro-principal",
          copias: [
            ...copias(mac, "/memorias/fundamentales", "cerebro-completo", true),
            ...copias(hdd, "/respaldos/cerebro-principal/fundamentales", "respaldo-vivo", true),
          ],
        },
        "/memorias/diario": {
          ruta: "/memorias/diario",
          cerebroId: "cerebro-principal",
          copias: [
            ...copias(mac, "/memorias/diario", "parte", true),
          ],
        },
        "/proyectos/archivo": {
          ruta: "/proyectos/archivo",
          cerebroId: "cerebro-principal",
          copias: [
            ...copias(hdd, "/respaldos/cerebro-principal/archivo", "respaldo-vivo", true),
            ...copias(usb, "/archivo", "replica", false),
          ],
        },
      },
    },
  };
}

export function crearCarpetasDemo(): CarpetaAsignada[] {
  return [
    { ruta: "/memorias/fundamentales", almacenId: "vol-mac-ssd", modalidad: "cerebro-completo" },
    { ruta: "/memorias/diario", almacenId: "vol-mac-ssd", modalidad: "parte" },
    { ruta: "/respaldos", almacenId: "vol-maggabox-hdd", modalidad: "respaldo-vivo" },
    { ruta: "/desarrollo", almacenId: "vol-maggabox-hdd", modalidad: "secundario" },
  ];
}

function MedidorAlmacen({ almacen }: { almacen: Almacen }) {
  const uso = pctUso(almacen.medidas.totalBytes, almacen.medidas.libreBytes);
  const usado = Number(almacen.medidas.totalBytes - almacen.medidas.libreBytes);
  return (
    <div className="space-y-2" aria-label={`Medidor de ${almacen.nombre}`}>
      <div className="flex items-center justify-between text-xs text-white/70">
        <span>Usado {gb(usado)}</span>
        <span>Libre {formatearBytes(almacen.medidas.libreBytes)}</span>
      </div>
      <Progress value={uso} className="h-2 bg-white/10" />
      <div className="flex flex-wrap gap-2 text-[11px] text-white/60">
        <span>{uso}% ocupado</span>
        <span>·</span>
        <span>{almacen.medidas.velocidadLecturaMbps} MB/s lectura</span>
        <span>·</span>
        <span>{almacen.medidas.velocidadEscrituraMbps} MB/s escritura</span>
      </div>
    </div>
  );
}

function EtiquetaEnLinea({ enLinea }: { enLinea: boolean }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 text-[11px]",
        enLinea ? "border-emerald-500/40 text-emerald-300" : "border-white/20 text-white/60",
      )}
    >
      {enLinea ? <Wifi className="h-3 w-3" aria-hidden="true" /> : <WifiOff className="h-3 w-3" aria-hidden="true" />}
      {enLinea ? "En línea" : "Fuera de línea"}
    </Badge>
  );
}

interface TarjetaAlmacenProps {
  almacen: Almacen;
  carpetas: CarpetaAsignada[];
  plan: PlanSincronia;
  oferta: OfertaCapacidadAlmacen;
  onModalidad: (modalidad: ModalidadAlmacen) => void;
  onCarpeta: (ruta: string, modalidad: ModalidadAlmacen) => void;
  onPlan: (plan: PlanSincronia) => void;
  onOferta: (oferta: OfertaCapacidadAlmacen) => void;
}

function TarjetaAlmacen({ almacen, carpetas, plan, oferta, onModalidad, onCarpeta, onPlan, onOferta }: TarjetaAlmacenProps) {
  const carpetasDelAlmacen = carpetas.filter((c) => c.almacenId === almacen.idVolumen);
  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base text-violet-50">
              <HardDrive className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              {almacen.nombre}
            </CardTitle>
            <CardDescription className="text-white/55">
              {nombreTipoAlmacen(almacen.tipo)} · {almacen.medidas.sistemaArchivos.toUpperCase()} · {almacen.medidas.neuronaId}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <EtiquetaEnLinea enLinea={almacen.medidas.enLinea} />
            <Badge variant="outline" className={cn("text-[11px]", tonoSalud(almacen.medidas.salud))}>
              <Shield className="mr-1 h-3 w-3" aria-hidden="true" />
              Salud {etiquetaSalud(almacen.medidas.salud)}
            </Badge>
          </div>
        </div>
        <MedidorAlmacen almacen={almacen} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`modalidad-${almacen.idVolumen}`} className="text-xs text-white/70">Modalidad del medio</Label>
            <Select value={almacen.modalidad} onValueChange={(v) => onModalidad(v as ModalidadAlmacen)}>
              <SelectTrigger id={`modalidad-${almacen.idVolumen}`} className="cursor-pointer border-white/15 bg-black/20 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODALIDADES.map((m) => (
                  <SelectItem key={m} value={m} className="cursor-pointer">{nombreModalidad(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-md border border-white/10 bg-black/20 p-3 text-xs text-white/65">
            <div className="flex items-center gap-2 text-white/80"><Database className="h-3.5 w-3.5" aria-hidden="true" />Identidad estable</div>
            <p className="mt-1 font-mono text-[11px] text-white/55 break-all">{almacen.idVolumen}</p>
            <p className="font-mono text-[11px] text-white/45 break-all">N.º serie: {almacen.numeroSerie}</p>
          </div>
        </div>

        <Separator className="bg-white/10" />
        <CarpetasDelAlmacen almacen={almacen} carpetas={carpetasDelAlmacen} onCarpeta={onCarpeta} />
        <Separator className="bg-white/10" />
        <AjustesSincronia plan={plan} onPlan={onPlan} />
        <Separator className="bg-white/10" />
        <OfertaMalla oferta={oferta} onOferta={onOferta} />
      </CardContent>
    </Card>
  );
}

function CarpetasDelAlmacen({
  almacen,
  carpetas,
  onCarpeta,
}: {
  almacen: Almacen;
  carpetas: CarpetaAsignada[];
  onCarpeta: (ruta: string, modalidad: ModalidadAlmacen) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
        <FolderSync className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        Carpetas en este medio
      </div>
      {carpetas.length === 0 ? (
        <p className="text-xs text-white/50">No hay carpetas asignadas. Arrastra una carpeta a este medio desde el mapa (cableado en la parte 2).</p>
      ) : (
        <div className="space-y-2">
          {carpetas.map((carpeta) => (
            <div key={`${almacen.idVolumen}-${carpeta.ruta}`} className="flex flex-col gap-2 rounded-md border border-white/10 bg-black/15 p-2 sm:flex-row sm:items-center">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/70" title={carpeta.ruta}>{carpeta.ruta}</span>
              <Select value={carpeta.modalidad} onValueChange={(v) => onCarpeta(carpeta.ruta, v as ModalidadAlmacen)}>
                <SelectTrigger className="h-8 w-full cursor-pointer border-white/15 bg-black/20 text-xs text-white sm:w-[210px]" aria-label={`Modalidad de ${carpeta.ruta}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODALIDADES.map((m) => (
                    <SelectItem key={m} value={m} className="cursor-pointer">{nombreModalidad(m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AjustesSincronia({ plan, onPlan }: { plan: PlanSincronia; onPlan: (plan: PlanSincronia) => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
        <RefreshCw className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        Sincronía
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <CampoSelect label="Dirección" value={plan.direccion} opciones={DIRECCIONES} onChange={(v) => onPlan({ ...plan, direccion: v as Direccion })} />
        <CampoSelect label="Cuándo" value={plan.cuando} opciones={CUANDOS} onChange={(v) => onPlan({ ...plan, cuando: v as Cuando })} />
        <CampoSelect label="Modo" value={plan.modo} opciones={MODOS_COPIA} onChange={(v) => onPlan({ ...plan, modo: v as ModoCopia })} />
      </div>
      <div className="flex items-center justify-between rounded-md border border-white/10 bg-black/15 px-3 py-2">
        <div>
          <p className="text-xs text-white/80">Aceptar sin preguntar</p>
          <p className="text-[11px] text-white/45">Solo neuronas reconocidas. Apagado por defecto.</p>
        </div>
        <Switch
          checked={plan.aceptarSinPreguntar}
          onCheckedChange={(checked) => onPlan({ ...plan, aceptarSinPreguntar: checked })}
          aria-label="Aceptar sincronización sin preguntar"
        />
      </div>
    </div>
  );
}

function CampoSelect<T extends string>({
  label,
  value,
  opciones,
  onChange,
}: {
  label: string;
  value: T;
  opciones: { id: T; etiqueta: string }[];
  onChange: (v: string) => void;
}) {
  const id = `sel-${label.toLowerCase().replace(/\s+/g, "-")}-${value}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-white/70">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="cursor-pointer border-white/15 bg-black/20 text-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((o) => (
            <SelectItem key={o.id} value={o.id} className="cursor-pointer">{o.etiqueta}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function OfertaMalla({ oferta, onOferta }: { oferta: OfertaCapacidadAlmacen; onOferta: (o: OfertaCapacidadAlmacen) => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
          <Network className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Oferta a la malla
        </div>
        <Switch
          checked={oferta.activa}
          onCheckedChange={(activa) => onOferta(crearOfertaAlmacen({ ...oferta, activa }))}
          aria-label="Activar oferta de capacidad"
        />
      </div>
      <p className="text-[11px] text-white/50">Nace apagada. Ofrece capacidad cifrada; los fragmentos son opacos para quien los guarda.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs text-white/70">Ámbito</Label>
          <Select value={oferta.ambito} onValueChange={(v) => onOferta(crearOfertaAlmacen({ ...oferta, ambito: v as AmbitoOferta }))}>
            <SelectTrigger className="cursor-pointer border-white/15 bg-black/20 text-white" aria-label="Ámbito de oferta">
              <SelectValue>{etiquetaAmbito(oferta.ambito)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {AMBITOS_OFERTA.map((a) => (
                <SelectItem key={a} value={a} className="cursor-pointer">{etiquetaAmbito(a)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-white/70">Cuándo</Label>
          <Select value={oferta.cuando} onValueChange={(v) => onOferta(crearOfertaAlmacen({ ...oferta, cuando: v as CuandoOferta }))}>
            <SelectTrigger className="cursor-pointer border-white/15 bg-black/20 text-white" aria-label="Cuándo ofrecer capacidad">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CUANDOS_OFERTA.map((c) => (
                <SelectItem key={c} value={c} className="cursor-pointer">{c === "a-mano" ? "A mano" : c === "siempre" ? "Siempre" : "Ventana"}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="rounded-md border border-white/10 bg-black/15 px-3 py-2 text-xs text-white/65">
        Tope: {gb(oferta.topeBytes)} · Ofrecidos: {gb(oferta.bytesOfrecidos)}
      </div>
    </div>
  );
}

function MapaCopias({ mapa, cerebroId }: { mapa: MapaUbicacionesCerebro; cerebroId: string }) {
  const resumen = obtenerResumenCerebro(mapa, cerebroId);
  const validacion = validarReglaDosCopias(mapa);
  const cerebro = mapa[cerebroId];
  const carpetas = cerebro ? Object.values(cerebro.carpetas) : [];

  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base text-violet-50">
          <MapPin className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Mapa de copias
        </CardTitle>
        <CardDescription className="text-white/55">
          Cada carpeta fundamental debe tener al menos dos copias en medios distintos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <IndicadorMapa etiqueta="En línea" valor={resumen.carpetasEnLinea} tono="ok" />
          <IndicadorMapa etiqueta="Fuera de línea" valor={resumen.carpetasFueraDeLinea} tono="aviso" />
          <IndicadorMapa etiqueta="Avisos 2 copias" valor={resumen.incumplimientosDosCopias} tono={resumen.incumplimientosDosCopias > 0 ? "error" : "ok"} />
        </div>

        {validacion.incumplimientos.length > 0 && (
          <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-200">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Avisos de copia
            </div>
            {validacion.incumplimientos.map((inc) => (
              <p key={`${inc.ruta}-${inc.tipo}`} className="text-[11px] text-amber-100/85">{inc.mensaje}</p>
            ))}
          </div>
        )}

        <div className="space-y-2">
          {carpetas.map((carpeta) => {
            const enLinea = carpeta.copias.some((c) => c.enLinea);
            return (
              <div key={carpeta.ruta} className="rounded-md border border-white/10 bg-black/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-mono text-[11px] text-white/75" title={carpeta.ruta}>{carpeta.ruta}</span>
                  <EtiquetaEnLinea enLinea={enLinea} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {carpeta.copias.map((copia) => (
                    <Badge key={`${carpeta.ruta}-${copia.almacenId}-${copia.rutaEnAlmacen}`} variant="outline" className={cn("text-[11px]", copia.enLinea ? "border-cyan-500/30 text-cyan-100" : "border-white/20 text-white/55")}>
                      {copia.almacenNombre} · {nombreModalidad(copia.modalidad as ModalidadAlmacen)}
                    </Badge>
                  ))}
                </div>
              </div>
            );
          })}
          {carpetas.length === 0 && <p className="text-xs text-white/50">Aún no hay carpetas registradas en este cerebro.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function IndicadorMapa({ etiqueta, valor, tono }: { etiqueta: string; valor: number; tono: "ok" | "aviso" | "error" }) {
  const clase = tono === "error" ? "text-red-300" : tono === "aviso" ? "text-amber-300" : "text-emerald-300";
  return (
    <div className="rounded-md border border-white/10 bg-black/15 p-3">
      <p className="text-[11px] text-white/55">{etiqueta}</p>
      <p className={cn("text-lg font-semibold", clase)}>{valor}</p>
    </div>
  );
}

export function PanelAlmacenes({
  almacenes: almacenesIniciales,
  mapa: mapaInicial,
  cerebroId = "cerebro-principal",
  carpetas: carpetasIniciales,
}: PanelAlmacenesProps) {
  const demo = useMemo(() => crearAlmacenesDemo(), []);
  const [almacenes, setAlmacenes] = useState<Almacen[]>(almacenesIniciales ?? demo);
  const [carpetas, setCarpetas] = useState<CarpetaAsignada[]>(carpetasIniciales ?? crearCarpetasDemo());
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>(() => {
    const base = almacenesIniciales ?? demo;
    return Object.fromEntries(base.map((a) => [a.idVolumen, planPorDefecto(`plan-${a.idVolumen}`)]));
  });
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>(() => {
    const base = almacenesIniciales ?? demo;
    return Object.fromEntries(base.map((a) => [a.idVolumen, crearOfertaAlmacen({ cuentaId: "maggasukha", activa: false, ambito: "privada", cuando: "siempre", bytesOfrecidos: 10_000_000_000, topeBytes: 20_000_000_000 })]));
  });
  const mapa = useMemo(() => mapaInicial ?? crearMapaDemo(almacenes), [almacenes, mapaInicial]);

  const actualizaAlmacen = (idVolumen: string, cambio: Partial<Almacen>) => {
    setAlmacenes((prev) => prev.map((a) => (a.idVolumen === idVolumen ? { ...a, ...cambio } : a)));
  };
  const actualizaCarpeta = (almacenId: string, ruta: string, modalidad: ModalidadAlmacen) => {
    setCarpetas((prev) => prev.map((c) => (c.almacenId === almacenId && c.ruta === ruta ? { ...c, modalidad } : c)));
  };

  return (
    <section className="space-y-6" aria-label="Panel de almacenes de cerebros">
      <Card className="border-cyan-500/20 bg-cyan-950/15">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-violet-50">
            <Signal className="h-5 w-5 text-cyan-300" aria-hidden="true" />
            Almacenes de los cerebros
          </CardTitle>
          <CardDescription className="text-white/60">
            Cada medio es una tarjeta con su medidor, modalidad, sincronía, oferta a la malla y mapa de copias. Nada se borra sin confirmación local; los conflictos no pisan.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-xs text-white/65">
          <Badge variant="outline" className="border-cyan-500/30 text-cyan-100"><Shield className="mr-1 h-3 w-3" aria-hidden="true" />Cifrado en la neurona del dueño</Badge>
          <Badge variant="outline" className="border-cyan-500/30 text-cyan-100"><Link2 className="mr-1 h-3 w-3" aria-hidden="true" />Identidad por volumen + serie</Badge>
          <Badge variant="outline" className="border-cyan-500/30 text-cyan-100"><RefreshCw className="mr-1 h-3 w-3" aria-hidden="true" />Conflictos como variaciones</Badge>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {almacenes.map((almacen) => (
            <TarjetaAlmacen
              key={almacen.idVolumen}
              almacen={almacen}
              carpetas={carpetas}
              plan={planes[almacen.idVolumen] ?? planPorDefecto(`plan-${almacen.idVolumen}`)}
              oferta={ofertas[almacen.idVolumen] ?? crearOfertaAlmacen({ cuentaId: "maggasukha", activa: false })}
              onModalidad={(modalidad) => actualizaAlmacen(almacen.idVolumen, { modalidad })}
              onCarpeta={(ruta, modalidad) => actualizaCarpeta(almacen.idVolumen, ruta, modalidad)}
              onPlan={(plan) => setPlanes((prev) => ({ ...prev, [almacen.idVolumen]: plan }))}
              onOferta={(oferta) => setOfertas((prev) => ({ ...prev, [almacen.idVolumen]: oferta }))}
            />
          ))}
        </div>
        <div className="space-y-4">
          <MapaCopias mapa={mapa} cerebroId={cerebroId} />
          <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="text-sm text-violet-50">Preferencias</CardTitle>
              <CardDescription className="text-white/55">Comportamiento general de almacenes en esta neurona.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-white/70">
              <Preferencia etiqueta="Avisar si algo fundamental queda con una sola copia" activa />
              <Preferencia etiqueta="Pedir confirmación local antes de borrar" activa />
              <Preferencia etiqueta="Aceptar cambios remotos sin preguntar" />
              <p className="text-[11px] text-white/45">Las preferencias finas se cablean con el estado real en la parte 2.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

function Preferencia({ etiqueta, activa = false }: { etiqueta: string; activa?: boolean }) {
  const [valor, setValor] = useState(activa);
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-black/15 px-3 py-2">
      <span>{etiqueta}</span>
      <Switch checked={valor} onCheckedChange={setValor} aria-label={etiqueta} />
    </div>
  );
}

export default PanelAlmacenes;
