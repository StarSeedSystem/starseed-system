"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Plus,
  Minus,
  Wifi,
  Cpu,
  HardDrive,
  Network,
  Zap,
  AlertTriangle,
  CheckCircle2,
  Settings2,
  Share2,
  Layers,
  Database,
  Server,
  Globe,
  Lock,
  Unlock,
  Eye,
  EyeOff,
} from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type CapaOferta = {
  id: string;
  tipo: "almacenamiento" | "internet" | "procesamiento";
  habilitada: boolean;
  nombre: string;
  descripcion: string;
  capacidad: {
    almacenamiento?: { totalGb: number; disponibleGb: number };
    internet?: { subidaMbps: number; bajadaMbps: number; cupoMensualGb: number };
    procesamiento?: { nucleos: number; memoriaGb: number; gpu: boolean };
  };
  precio: { tipo: "gratis" | "reciprocidad" | "creditos"; valor: number };
  visibilidad: "privada" | "grupo" | "comunidad" | "publica";
  reglas: {
    soloNeuronasConocidas: boolean;
    requiereAprobacion: boolean;
    maxConexionesSimultaneas: number;
  };
  estado: "activa" | "pausada" | "agotada" | "error";
  metricas: { usadasHoy: number; limiteDiario: number; uptime: number };
};

const TIPOS_CAPA = [
  {
    id: "almacenamiento",
    label: "Almacenamiento",
    icon: HardDrive,
    color: "violet",
    campos: [
      { key: "totalGb", label: "Capacidad total (GB)", type: "number", placeholder: "500" },
      { key: "disponibleGb", label: "Disponible para la malla (GB)", type: "number", placeholder: "100" },
    ],
  },
  {
    id: "internet",
    label: "Internet compartido",
    icon: Globe,
    color: "cyan",
    campos: [
      { key: "subidaMbps", label: "Subida (Mbps)", type: "number", placeholder: "50" },
      { key: "bajadaMbps", label: "Bajada (Mbps)", type: "number", placeholder: "200" },
      { key: "cupoMensualGb", label: "Cupo mensual (GB)", type: "number", placeholder: "500" },
    ],
  },
  {
    id: "procesamiento",
    label: "Procesamiento",
    icon: Cpu,
    color: "amber",
    campos: [
      { key: "nucleos", label: "Núcleos CPU", type: "number", placeholder: "8" },
      { key: "memoriaGb", label: "Memoria (GB)", type: "number", placeholder: "16" },
      { key: "gpu", label: "GPU disponible", type: "checkbox", placeholder: "" },
    ],
  },
] as const;

export default function OfertaCapasPanel() {
  const confirm = useConfirm();
  const [userId, setUserId] = useState<string | null>(null);
  const [capas, setCapas] = useState<CapaOferta[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newTipo, setNewTipo] = useState<"almacenamiento" | "internet" | "procesamiento">("almacenamiento");
  const [newNombre, setNewNombre] = useState("");
  const [newCampos, setNewCampos] = useState<Record<string, string>>({});
  const [newVisibilidad, setNewVisibilidad] = useState<CapaOferta["visibilidad"]>("privada");
  const [newPrecioTipo, setNewPrecioTipo] = useState<CapaOferta["precio"]["tipo"]>("reciprocidad");
  const [newPrecioValor, setNewPrecioValor] = useState(0);
  const [editId, setEditId] = useState<string | null>(null);
  const [editData, setEditData] = useState<Partial<CapaOferta>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sb = createClient();
      const { data: au } = await sb.auth.getUser();
      const uid = au?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        const { data } = await sb
          .from("oferta_capas")
          .select("*")
          .eq("owner", uid)
          .order("created_at", { ascending: false });
        setCapas((data as CapaOferta[]) ?? []);
      }
    } catch {
      /* */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tipoDef = TIPOS_CAPA.find((t) => t.id === newTipo);

  async function toggleCapa(c: CapaOferta) {
    const nextEstado: CapaOferta["estado"] = c.habilitada ? "pausada" : "activa";
    const next = { ...c, habilitada: !c.habilitada, estado: nextEstado };
    await saveCapa(next);
    setCapas((prev) => prev.map((x) => (x.id === c.id ? next : x)));
    toast.success(c.habilitada ? "Capa pausada" : "Capa activada");
  }

  async function saveCapa(capa: CapaOferta) {
    try {
      const sb = createClient();
      const { data: au } = await sb.auth.getUser();
      const uid = au?.user?.id;
      if (!uid) return;
      await sb.from("oferta_capas").upsert({ ...capa, owner: uid, updated_at: new Date().toISOString() }, { onConflict: "id" });
    } catch {
      /* */
    }
  }

  async function removeCapa(c: CapaOferta) {
    if (!(await confirm({ title: "Eliminar oferta", description: `¿Quitar la oferta «${c.nombre}»?`, destructive: true }))) return;
    try {
      const sb = createClient();
      const { data: au } = await sb.auth.getUser();
      const uid = au?.user?.id;
      if (!uid) return;
      await sb.from("oferta_capas").delete().eq("id", c.id).eq("owner", uid);
      setCapas((prev) => prev.filter((x) => x.id !== c.id));
      toast.success("Oferta eliminada");
    } catch {
      toast.error("No se pudo eliminar");
    }
  }

  function startEdit(c: CapaOferta) {
    setEditId(c.id);
    setEditData({ habilitada: c.habilitada, visibilidad: c.visibilidad, precio: c.precio, reglas: c.reglas });
  }

  async function saveEdit(c: CapaOferta) {
    const next = { ...c, ...editData };
    await saveCapa(next);
    setCapas((prev) => prev.map((x) => (x.id === c.id ? next : x)));
    setEditId(null);
    toast.success("Oferta actualizada");
  }

  async function addCapa() {
    if (!newNombre.trim()) {
      toast.error("Ponle un nombre a la oferta");
      return;
    }
    const tipoDef = TIPOS_CAPA.find((t) => t.id === newTipo);
    const capacidad: CapaOferta["capacidad"] = {};
    if (newTipo === "almacenamiento") {
      capacidad.almacenamiento = { totalGb: Number(newCampos.totalGb) || 0, disponibleGb: Number(newCampos.disponibleGb) || 0 };
    } else if (newTipo === "internet") {
      capacidad.internet = { subidaMbps: Number(newCampos.subidaMbps) || 0, bajadaMbps: Number(newCampos.bajadaMbps) || 0, cupoMensualGb: Number(newCampos.cupoMensualGb) || 0 };
    } else {
      capacidad.procesamiento = { nucleos: Number(newCampos.nucleos) || 0, memoriaGb: Number(newCampos.memoriaGb) || 0, gpu: newCampos.gpu === "true" };
    }
    const nueva: CapaOferta = {
      id: crypto.randomUUID(),
      tipo: newTipo,
      habilitada: true,
      nombre: newNombre.trim(),
      descripcion: "",
      capacidad,
      precio: { tipo: newPrecioTipo, valor: newPrecioValor },
      visibilidad: newVisibilidad,
      reglas: { soloNeuronasConocidas: true, requiereAprobacion: true, maxConexionesSimultaneas: 3 },
      estado: "activa",
      metricas: { usadasHoy: 0, limiteDiario: 10, uptime: 100 },
    };
    await saveCapa(nueva);
    setAdding(false);
    setNewNombre("");
    setNewCampos({});
    setNewTipo("almacenamiento");
    setNewVisibilidad("privada");
    setNewPrecioTipo("reciprocidad");
    setNewPrecioValor(0);
    await load();
    toast.success("Oferta creada");
  }

  if (!userId && !loading) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-white/60">
        Inicia sesión para ofrecer capacidad a la malla.
      </div>
    );
  }

  const activas = capas.filter((c) => c.habilitada).length;

  return (
    <div className="space-y-6 p-1">
      <div className="rounded-xl border border-violet-500/20 bg-violet-950/20 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-violet-500 to-fuchsia-600">
            <Layers className="h-5 w-5 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-violet-50">Oferta de capas a la malla</span>
            <span className="text-[11px] text-violet-300/70">
              Comparte almacenamiento, internet o procesamiento con la red P2P. Reciprocidad: quien ofrece gana cupo.
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="border-emerald-400/40 text-emerald-300">
              <CheckCircle2 className="mr-1 h-2.5 w-2.5" /> {activas} activas
            </Badge>
            <Badge variant="outline" className="border-amber-400/40 text-amber-300">
              {capas.length - activas} pausadas
            </Badge>
            <Button size="sm" className="gap-2 bg-violet-600 text-white hover:bg-violet-500" onClick={() => setAdding(!adding)}>
              <Plus className="h-4 w-4" /> Nueva oferta
            </Button>
          </div>
        </div>
      </div>

      {adding && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-950/10 p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TIPOS_CAPA.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setNewTipo(t.id);
                  setNewNombre((n) => n || t.label);
                }}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left text-xs",
                  newTipo === t.id ? `border-${t.color}-400/60 bg-${t.color}-500/15 text-${t.color}-50` : "border-white/10 text-white/60 hover:text-white/90",
                )}
              >
                <t.icon className="mr-1.5 h-4 w-4" /> {t.label}
              </button>
            ))}
          </div>
          <Input value={newNombre} onChange={(e) => setNewNombre(e.target.value)} placeholder="Nombre de la oferta" className="border-white/15 bg-black/30 text-white placeholder:text-white/30" />
          {tipoDef && (
            <div className="space-y-2">
              {tipoDef.campos.map((f) => (
                <Input
                  key={f.key}
                  type={f.type === "number" ? "number" : f.type === "checkbox" ? "checkbox" : "text"}
                  value={newCampos[f.key] ?? ""}
                  onChange={(e) => setNewCampos((prev) => ({ ...prev, [f.key]: e.target.type === "checkbox" ? String(e.target.checked) : e.target.value }))}
                  placeholder={f.label}
                  className={cn("border-white/15 bg-black/30 text-white placeholder:text-white/30", f.type === "checkbox" && "w-auto h-4")}
                />
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-white/60">Visibilidad</Label>
              <select value={newVisibilidad} onChange={(e) => setNewVisibilidad(e.target.value as CapaOferta["visibilidad"])} className="w-full h-9 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
                <option value="privada">Privada (solo mis neuronas)</option>
                <option value="grupo">Grupo</option>
                <option value="comunidad">Comunidad</option>
                <option value="publica">Pública</option>
              </select>
            </div>
            <div>
              <Label className="text-xs text-white/60">Modelo de precio</Label>
              <select value={newPrecioTipo} onChange={(e) => setNewPrecioTipo(e.target.value as CapaOferta["precio"]["tipo"])} className="w-full h-9 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
                <option value="gratis">Gratis</option>
                <option value="reciprocidad">Reciprocidad (gana cupo)</option>
                <option value="creditos">Créditos</option>
              </select>
            </div>
          </div>
          {newPrecioTipo === "creditos" && (
            <Input type="number" value={newPrecioValor} onChange={(e) => setNewPrecioValor(Number(e.target.value))} placeholder="Créditos por unidad" className="border-white/15 bg-black/30 text-white placeholder:text-white/30" />
          )}
          <div className="flex gap-2">
            <Button size="sm" className="gap-2 bg-violet-600 text-white hover:bg-violet-500" onClick={addCapa}>
              <Save className="h-4 w-4" /> Crear oferta
            </Button>
            <Button size="sm" variant="ghost" className="text-white/60" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {capas.length === 0 && !adding && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-white/50">
          No tienes ofertas activas. Crea una para compartir capacidad con la malla y ganar cupo recíproco.
        </div>
      )}

      <div className="space-y-3">
        {capas.map((c) => {
          const tipoDef = TIPOS_CAPA.find((t) => t.id === c.tipo);
          const editing = editId === c.id;
          const Icon = tipoDef?.icon ?? HardDrive;
          const color = tipoDef?.color ?? "violet";
          return (
            <div key={c.id} className={cn("rounded-xl border p-4 transition-colors", editing ? "border-violet-400/40 bg-violet-950/10" : "border-white/10 bg-white/5 hover:border-white/20")}>
              <div className="flex flex-wrap items-start gap-3">
                <div className={cn("flex h-10 w-10 items-center justify-center rounded-lg", `bg-${color}-500/20 text-${color}-400`)}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-white">{c.nombre}</span>
                    <Badge variant="outline" className={cn("border-white/15 text-[9px] text-white/50", `text-${color}-300 border-${color}-400/30`)}>
                      {tipoDef?.label ?? c.tipo}
                    </Badge>
                    <Badge variant="outline" className={cn("text-[9px]", c.habilitada ? "border-emerald-400/40 text-emerald-300" : "border-amber-400/40 text-amber-300")}>
                      {c.habilitada ? "Activa" : "Pausada"}
                    </Badge>
                    <Badge variant="outline" className="border-cyan-400/40 text-[9px] text-cyan-300">
                      <Share2 className="mr-1 h-2.5 w-2.5" /> {c.visibilidad}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-white/50 line-clamp-2">{c.descripcion || "Sin descripción"}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                    {c.tipo === "almacenamiento" && c.capacidad.almacenamiento && (
                      <>
                        <HardDrive className="h-3 w-3 text-white/40" />
                        <span>{c.capacidad.almacenamiento.disponibleGb} GB / {c.capacidad.almacenamiento.totalGb} GB disponibles</span>
                      </>
                    )}
                    {c.tipo === "internet" && c.capacidad.internet && (
                      <>
                        <Wifi className="h-3 w-3 text-white/40" />
                        <span>↑{c.capacidad.internet.subidaMbps} Mbps ↓{c.capacidad.internet.bajadaMbps} Mbps · {c.capacidad.internet.cupoMensualGb} GB/mes</span>
                      </>
                    )}
                    {c.tipo === "procesamiento" && c.capacidad.procesamiento && (
                      <>
                        <Cpu className="h-3 w-3 text-white/40" />
                        <span>{c.capacidad.procesamiento.nucleos} núcleos · {c.capacidad.procesamiento.memoriaGb} GB RAM {c.capacidad.procesamiento.gpu ? "· GPU" : ""}</span>
                      </>
                    )}
                    <span className="text-white/30">·</span>
                    <span className={cn(c.precio.tipo === "gratis" ? "text-emerald-300" : c.precio.tipo === "reciprocidad" ? "text-cyan-300" : "text-amber-300")}>
                      {c.precio.tipo === "gratis" ? "Gratis" : c.precio.tipo === "reciprocidad" ? "Reciprocidad" : `${c.precio.valor} créditos`}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Switch checked={c.habilitada} onCheckedChange={() => toggleCapa(c)} />
                  <div className="flex gap-1">
                    <button onClick={() => (editing ? setEditId(null) : startEdit(c))} className="text-white/30 hover:text-violet-300 p-1">
                      <Settings2 className="h-4 w-4" />
                    </button>
                    <button onClick={() => removeCapa(c)} className="text-white/30 hover:text-red-400 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {editing && (
                <div className="mt-4 space-y-3 pt-3 border-t border-white/10">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-white/60">Visibilidad</Label>
                      <select value={editData.visibilidad ?? c.visibilidad} onChange={(e) => setEditData((d) => ({ ...d, visibilidad: e.target.value as CapaOferta["visibilidad"] }))} className="w-full h-9 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
                        <option value="privada">Privada</option>
                        <option value="grupo">Grupo</option>
                        <option value="comunidad">Comunidad</option>
                        <option value="publica">Pública</option>
                      </select>
                    </div>
                    <div>
                      <Label className="text-xs text-white/60">Precio</Label>
                      <select value={editData.precio?.tipo ?? c.precio.tipo} onChange={(e) => setEditData((d) => ({ ...d, precio: { ...c.precio, tipo: e.target.value as CapaOferta["precio"]["tipo"] } }))} className="w-full h-9 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
                        <option value="gratis">Gratis</option>
                        <option value="reciprocidad">Reciprocidad</option>
                        <option value="creditos">Créditos</option>
                      </select>
                    </div>
                  </div>
                  {(editData.precio?.tipo ?? c.precio.tipo) === "creditos" && (
                    <Input type="number" value={editData.precio?.valor ?? c.precio.valor} onChange={(e) => setEditData((d) => ({ ...d, precio: { ...c.precio, valor: Number(e.target.value) } }))} className="border-white/15 bg-black/30 text-white" />
                  )}
                  <div className="flex flex-wrap gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-white/70">
                      <input type="checkbox" checked={editData.reglas?.soloNeuronasConocidas ?? c.reglas.soloNeuronasConocidas} onChange={(e) => setEditData((d) => ({ ...d, reglas: { ...c.reglas, soloNeuronasConocidas: e.target.checked } }))} className="rounded border-white/30" />
                      Solo neuronas conocidas
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-white/70">
                      <input type="checkbox" checked={editData.reglas?.requiereAprobacion ?? c.reglas.requiereAprobacion} onChange={(e) => setEditData((d) => ({ ...d, reglas: { ...c.reglas, requiereAprobacion: e.target.checked } }))} className="rounded border-white/30" />
                      Requiere aprobación
                    </label>
                    <div className="flex items-center gap-1.5">
                      <Label className="text-xs text-white/60">Max. conexiones</Label>
                      <Input type="number" min="1" max="20" value={editData.reglas?.maxConexionesSimultaneas ?? c.reglas.maxConexionesSimultaneas} onChange={(e) => setEditData((d) => ({ ...d, reglas: { ...c.reglas, maxConexionesSimultaneas: Number(e.target.value) } }))} className="w-20 border-white/15 bg-black/30 text-white" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" className="gap-1.5 bg-violet-600 text-white hover:bg-violet-500" onClick={() => saveEdit(c)}>
                      <Save className="h-3.5 w-3.5" /> Guardar
                    </Button>
                    <Button size="sm" variant="ghost" className="gap-1.5 text-white/60" onClick={() => setEditId(null)}>
                      <X className="h-3.5 w-3.5" /> Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-[11px] text-white/60">
        <p className="font-semibold text-white/80 mb-2">Cómo funciona la reciprocidad</p>
        <ul className="space-y-1 list-disc list-inside">
          <li>Ofreces capacidad (almacenamiento, internet, procesamiento) a la malla P2P.</li>
          <li>Quien usa tu capacidad gasta su cupo; tú ganas cupo recíproco en la malla.</li>
          <li>Las reglas de cupo las decide la asamblea de tu grupo/comunidad (PoliGenesis).</li>
          <li>Lo que se reparte se cifra en TU neurona antes de salir (AES-GCM, WebCrypto).</li>
          <li>Código de borrado Reed-Solomon (k de n): con k fragmentos se reconstruye.</li>
        </ul>
      </div>
    </div>
  );
}

function Trash2({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function Save({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

function X({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}