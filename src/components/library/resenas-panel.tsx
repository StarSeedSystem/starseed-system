"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Star, Pen, Trash2, MessageSquare, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { borrarResena as borrarLocal, getTodasLasResenas, type EstadisticasVersion, type ResenaConId } from "@/lib/library/resenas";
import {
  borrarComentario, comentar, editarComentario, estadisticas, leerComentarios, leerResenas,
  publicarResena, quitarResena, type ComentarioVersion, type Resultado,
} from "@/lib/library/resenas-nube";
import { uidActual } from "@/lib/consumo/usuario";
import { AvisoSesion } from "@/components/auth/aviso-sesion";

export interface ResenasPanelProps {
  /** Id del paquete/app. */
  paqueteId: string;
  /** Todas las versiones publicadas, de la más nueva a la más antigua: cualquiera se puede valorar. */
  versiones: string[];
  /** Versión instalada por el usuario actual (para preseleccionar). */
  versionInstalada?: string;
}

function StarsDisplay({ rating = 0, max = 5, interactive = false, onChange, disabled = false, className = "" }: {
  rating: number;
  max?: number;
  interactive?: boolean;
  onChange?: (stars: number) => void;
  disabled?: boolean;
  className?: string;
}) {
  const rounded = Math.round(rating);
  return (
    <div className={cn("flex items-center gap-0.5", className)} role={interactive ? "radiogroup" : "img"} aria-label={interactive ? "Valoración" : `${rating.toFixed(1)} de ${max} estrellas`}>
      {Array.from({ length: max }, (_, i) => i + 1).map((s) => (
        <button
          key={s}
          type="button"
          disabled={!interactive || disabled}
          onClick={() => interactive && onChange?.(s)}
          onKeyDown={(e) => {
            if (!interactive || disabled) return;
            if (e.key === "ArrowRight" && s < max) onChange?.(s + 1);
            if (e.key === "ArrowLeft" && s > 1) onChange?.(s - 1);
          }}
          className={cn(
            "p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            interactive && !disabled ? "hover:scale-110 cursor-pointer" : "cursor-default",
          )}
          aria-label={`${s} de ${max} estrellas`}
          aria-checked={interactive ? s === rounded : undefined}
        >
          <Star className={cn("w-5 h-5", s <= rounded ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
        </button>
      ))}
    </div>
  );
}

function StarDistributionBar({ stats }: { stats: EstadisticasVersion }) {
  const maxCount = Math.max(...Object.values(stats.distribucion), 1);
  return (
    <div className="space-y-1" role="img" aria-label={`Distribución de ${stats.total} valoraciones`}>
      {[5, 4, 3, 2, 1].map((estrellas) => {
        const count = stats.distribucion[estrellas] ?? 0;
        const percentage = maxCount > 0 ? (count / maxCount) * 100 : 0;
        return (
          <div key={estrellas} className="flex items-center gap-2 text-xs">
            <span className="w-6 text-right text-muted-foreground">{estrellas}</span>
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
            <div className="flex-1 h-2 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${percentage}%` }}
              />
            </div>
            <span className="w-10 text-right text-muted-foreground">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

function ResenaCard({
  resena,
  esMia,
  onEditar,
  onBorrar,
}: {
  resena: ResenaConId;
  esMia: boolean;
  onEditar: (resena: ResenaConId) => void;
  onBorrar: (resena: ResenaConId) => void;
}) {
  return (
    <article className="rounded-xl border border-white/10 bg-black/20 p-4">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <StarsDisplay rating={resena.estrellas} className="ml-1" />
            <span className="text-sm font-medium">{resena.autorLabel ?? "Usuario"}</span>
            <span className="text-xs text-muted-foreground">v{resena.version}</span>
            <time className="text-xs text-muted-foreground" dateTime={resena.fecha}>
              {new Date(resena.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}
            </time>
          </div>
          <p className="text-sm text-white/85 whitespace-pre-line">{resena.texto}</p>
        </div>
        {esMia && (
          <div className="flex flex-col gap-1 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onEditar(resena)}
              className="text-muted-foreground hover:text-white cursor-pointer"
              aria-label="Editar tu reseña"
            >
              <Pen className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onBorrar(resena)}
              className="text-muted-foreground hover:text-red-400 cursor-pointer"
              aria-label="Borrar tu reseña"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

function ComentarioCard({ comentario }: { comentario: ComentarioVersion }) {
  return (
    <article className="rounded-xl border border-white/10 bg-black/20 p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm font-medium">{comentario.authorLabel ?? "Usuario"}</span>
        <time className="text-xs text-muted-foreground" dateTime={comentario.createdAt}>
          {new Date(comentario.createdAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}
        </time>
        {comentario.editedAt && (
          <span className="text-xs text-muted-foreground">(editado)</span>
        )}
      </div>
      <p className="text-sm text-white/85 whitespace-pre-line">{comentario.body}</p>
    </article>
  );
}

function FormularioResena({
  resenaExistente,
  onSubmit,
  onCancel,
  disabled,
}: {
  resenaExistente?: ResenaConId;
  onSubmit: (estrellas: number, texto: string) => void;
  onCancel: () => void;
  disabled?: boolean;
}) {
  const [estrellas, setEstrellas] = useState(resenaExistente?.estrellas ?? 0);
  const [texto, setTexto] = useState(resenaExistente?.texto ?? "");
  const [touched, setTouched] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (estrellas === 0 || !texto.trim()) return;
    onSubmit(estrellas, texto.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label className="block text-sm font-medium mb-2">Tu valoración</Label>
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Elige tu valoración">
          {Array.from({ length: 5 }, (_, i) => i + 1).map((s) => (
            <button
              key={s}
              type="button"
              disabled={disabled}
              onClick={() => { setEstrellas(s); setTouched(true); }}
              onKeyDown={(e) => {
                if (disabled) return;
                if (e.key === "ArrowRight" && s < 5) { e.preventDefault(); setEstrellas(s + 1); }
                if (e.key === "ArrowLeft" && s > 1) { e.preventDefault(); setEstrellas(s - 1); }
              }}
              className={cn(
                "p-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer",
                !disabled ? "hover:scale-110" : "opacity-50",
              )}
              aria-label={`${s} de 5 estrellas`}
              aria-checked={s === estrellas}
            >
              <Star className={cn("w-6 h-6", s <= estrellas ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
            </button>
          ))}
        </div>
        {touched && estrellas === 0 && (
          <p className="mt-1 text-xs text-red-400" role="alert">Elige al menos una estrella</p>
        )}
      </div>

      <div>
        <Label className="block text-sm font-medium mb-2">Tu reseña</Label>
        <Textarea
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setTouched(true); }}
          placeholder={resenaExistente ? "Edita tu reseña…" : "Escribe tu opinión sobre esta versión…"}
          rows={4}
          disabled={disabled}
          className="bg-black/30 border-white/10 text-white placeholder:text-muted-foreground"
          aria-required="true"
        />
        {touched && !texto.trim() && (
          <p className="mt-1 text-xs text-red-400" role="alert">La reseña no puede estar vacía</p>
        )}
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={disabled || estrellas === 0 || !texto.trim()} className="cursor-pointer">
          {resenaExistente ? "Actualizar" : "Publicar"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} className="cursor-pointer">
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function ResenasPanel({ paqueteId, versiones, versionInstalada }: ResenasPanelProps) {
  const [versionSeleccionada, setVersionSeleccionada] = useState<string>(versionInstalada ?? versiones[0] ?? "todas");
  const [todas, setTodas] = useState<ResenaConId[]>([]);
  const [soloAqui, setSoloAqui] = useState<ResenaConId[]>([]);
  const [comments, setComments] = useState<ComentarioVersion[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [autorId, setAutorId] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    const r = await leerResenas(paqueteId);
    setCargando(false);
    if (!r.ok) { setError(`No se pudieron leer las reseñas: ${r.error}`); return; }
    setError(null);
    setTodas(r.valor);
    const publicadas = new Set(r.valor.map((x) => `${x.autorId}@${x.version}`));
    setSoloAqui(getTodasLasResenas(paqueteId).filter((x) => !publicadas.has(`${x.autorId}@${x.version}`)));
  }, [paqueteId]);

  const recargarComentarios = useCallback(async () => {
    if (versionSeleccionada === "todas") { setComments([]); return; }
    const r = await leerComentarios(paqueteId, versionSeleccionada);
    setCommentsLoading(false);
    if (r.ok) setComments(r.valor); else setError(`No se pudieron leer los comentarios: ${r.error}`);
  }, [paqueteId, versionSeleccionada]);

  useEffect(() => { void uidActual().then(setAutorId).catch(() => setAutorId(null)); }, []);
  useEffect(() => { setVersionSeleccionada(versionInstalada ?? versiones[0] ?? "todas"); setEscribiendo(false);
    // Solo al cambiar de ficha: `versiones` es una lista nueva en cada pintado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paqueteId, versionInstalada]);
  useEffect(() => { setCargando(true); void recargar(); }, [recargar]);
  useEffect(() => { setComments([]); setCommentsLoading(true); setEscribiendo(false); void recargarComentarios(); }, [recargarComentarios]);
  // Lo que otras personas publiquen se ve al volver a la ventana.
  useEffect(() => {
    const alVolver = () => { void recargar(); void recargarComentarios(); };
    window.addEventListener("focus", alVolver);
    return () => window.removeEventListener("focus", alVolver);
  }, [recargar, recargarComentarios]);

  const opciones = useMemo(() => [...new Set([...versiones, ...todas.map((r) => r.version)])], [versiones, todas]);
  const resenas = useMemo(
    () => (versionSeleccionada === "todas" ? todas : todas.filter((r) => r.version === versionSeleccionada)),
    [todas, versionSeleccionada],
  );
  const stats = useMemo(() => estadisticas(resenas, versionSeleccionada), [resenas, versionSeleccionada]);
  const miResena = versionSeleccionada === "todas" ? undefined : resenas.find((r) => r.autorId === autorId);
  const pendienteAqui = soloAqui.find((r) => r.autorId === autorId && r.version === versionSeleccionada);

  const aplicar = useCallback(async (accion: Promise<Resultado>, despues: () => Promise<void>): Promise<boolean> => {
    setGuardando(true);
    setError(null);
    const r = await accion;
    setGuardando(false);
    if (!r.ok) { setError(r.error); return false; }
    await despues();
    return true;
  }, []);

  const handleSubmit = async (estrellas: number, texto: string) => {
    if (await aplicar(publicarResena(paqueteId, versionSeleccionada, estrellas, texto), recargar)) setEscribiendo(false);
  };
  const handleEditar = (r: ResenaConId) => { setVersionSeleccionada(r.version); setEscribiendo(true); };
  const handleBorrar = async (r: ResenaConId) => {
    if (!confirm("¿Borrar tu reseña?")) return;
    if (await aplicar(quitarResena(paqueteId, r.version), recargar)) setEscribiendo(false);
  };
  const publicarPendiente = async (r: ResenaConId) => {
    if (await aplicar(publicarResena(paqueteId, r.version, r.estrellas, r.texto), async () => { borrarLocal(paqueteId, r.version, r.id); await recargar(); })) setEscribiendo(false);
  };

  return (
    <section className="space-y-6" aria-labelledby="resenas-heading">
      <h2 id="resenas-heading" className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
        <MessageSquare className="h-3.5 w-3.5" /> Valoraciones y comentarios
      </h2>

      {/* Selector de versión */}
      <div className="flex items-center gap-3">
        <Label htmlFor="version-select" className="text-sm font-medium shrink-0">Versión:</Label>
        <Select value={versionSeleccionada} onValueChange={setVersionSeleccionada}>
          <SelectTrigger id="version-select" className="w-full max-w-xs cursor-pointer">
            <SelectValue placeholder="Todas las versiones" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las versiones</SelectItem>
            <Separator />
            {opciones.map((v) => (
              <SelectItem key={v} value={v}>v{v}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

      {/* Estadísticas */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-bold font-headline">{stats.media > 0 ? stats.media.toFixed(1) : "—"}</span>
            <span className="text-muted-foreground">/ 5</span>
          </div>
          <StarsDisplay rating={stats.media} className="mt-1" />
          <p className="mt-1 text-xs text-muted-foreground">{stats.total} {stats.total === 1 ? "reseña" : "reseñas"}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/20 p-4 sm:col-span-2">
          <Label className="block text-xs font-medium text-muted-foreground mb-2">Distribución</Label>
          <StarDistributionBar stats={stats} />
        </div>
      </div>

      {/* Tu reseña / Formulario */}
      <div className="rounded-xl border border-white/10 bg-black/20 p-4">
        {escribiendo ? (
          <FormularioResena
            key={versionSeleccionada}
            resenaExistente={miResena}
            onSubmit={handleSubmit}
            onCancel={() => setEscribiendo(false)}
            disabled={guardando}
          />
        ) : miResena ? (
          <div>
            <ResenaCard
              resena={miResena}
              esMia={true}
              onEditar={handleEditar}
              onBorrar={handleBorrar}
            />
            <p className="mt-2 text-xs text-muted-foreground">Esta es tu reseña para la versión v{versionSeleccionada}.</p>
          </div>
        ) : pendienteAqui ? (
          <div className="space-y-3">
            <ResenaCard resena={pendienteAqui} esMia={false} onEditar={handleEditar} onBorrar={handleBorrar} />
            <p className="text-xs text-muted-foreground">Esta reseña tuya solo está guardada en este navegador: nadie más la ve.</p>
            <Button size="sm" disabled={guardando} onClick={() => void publicarPendiente(pendienteAqui)} className="cursor-pointer">
              <Upload className="w-4 h-4 mr-2" /> Publicarla para todos
            </Button>
          </div>
        ) : versionSeleccionada !== "todas" && autorId ? (
          <div className="text-center py-6">
            <p className="text-sm text-muted-foreground mb-4">Aún no has valorado la versión v{versionSeleccionada}.</p>
            <Button onClick={() => setEscribiendo(true)} className="cursor-pointer">
              <Star className="w-4 h-4 mr-2" /> Escribir reseña
            </Button>
          </div>
        ) : versionSeleccionada === "todas" ? (
          <p className="text-sm text-muted-foreground text-center py-4">Selecciona una versión concreta para escribir tu reseña.</p>
        ) : (
          <AvisoSesion texto="Inicia sesión para escribir una reseña" compacto />
        )}
      </div>

      {/* Lista de reseñas */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
          <MessageSquare className="h-3.5 w-3.5" />
          Reseñas ({resenas.length})
        </h3>
        {cargando ? (
          <p className="text-sm text-muted-foreground text-center py-4">Cargando reseñas…</p>
        ) : resenas.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            {versionSeleccionada === "todas" ? "No hay reseñas aún." : `No hay reseñas para la versión v${versionSeleccionada}.`}
          </p>
        ) : (
          <ScrollArea className="max-h-64">
            {resenas.map((r) => (
              <ResenaCard
                key={r.id}
                resena={r}
                esMia={r.autorId === autorId}
                onEditar={handleEditar}
                onBorrar={handleBorrar}
              />
            ))}
          </ScrollArea>
        )}
      </div>

      {/* Comentarios de la versión */}
      {versionSeleccionada !== "todas" && (
        <div className="space-y-3 pt-4 border-t border-white/10">
          <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            Comentarios de v{versionSeleccionada} ({comments.length})
          </h3>
          {commentsLoading ? (
            <div className="flex items-center justify-center py-4">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : comments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No hay comentarios aún.</p>
          ) : (
            <ScrollArea className="max-h-64">
              {comments.map((c) => (
                <ComentarioCard key={c.id} comentario={c} />
              ))}
            </ScrollArea>
          )}
          {autorId && (
            <div className="rounded-xl border border-white/10 bg-black/20 p-4 mt-4">
              <ComentarioForm
                onSubmit={(body) => aplicar(comentar(paqueteId, versionSeleccionada, body), recargarComentarios)}
                onEdit={(id, body) => aplicar(editarComentario(paqueteId, versionSeleccionada, id, body), recargarComentarios)}
                onRemove={(id) => aplicar(borrarComentario(paqueteId, versionSeleccionada, id), recargarComentarios)}
                comments={comments}
                autorId={autorId}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ComentarioForm({
  onSubmit, onEdit, onRemove, comments, autorId,
}: {
  onSubmit: (body: string) => Promise<boolean>;
  onEdit: (commentId: string, body: string) => Promise<boolean>;
  onRemove: (commentId: string) => Promise<boolean>;
  comments: ComentarioVersion[];
  autorId: string;
}) {
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const mios = comments.filter((c) => c.authorId === autorId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = texto.trim();
    if (!body || enviando) return;
    setEnviando(true);
    const ok = editandoId ? await onEdit(editandoId, body) : await onSubmit(body);
    setEnviando(false);
    // Si falla, lo escrito se queda para volver a intentarlo.
    if (ok) { setTexto(""); setEditandoId(null); }
  };

  return (
    <div className="space-y-3">
      {!editandoId && mios.map((c) => (
        <div key={c.id} className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Tuyo: {c.body}</p>
          <Button type="button" variant="ghost" size="icon" aria-label="Editar tu comentario" onClick={() => { setTexto(c.body); setEditandoId(c.id); }} className="cursor-pointer">
            <Pen className="w-3.5 h-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Borrar tu comentario" onClick={() => { if (confirm("¿Borrar tu comentario?")) void onRemove(c.id); }} className="cursor-pointer text-red-400 hover:text-red-300">
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ))}
      <form onSubmit={handleSubmit} className="space-y-2">
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={3}
          aria-label={editandoId ? "Edita tu comentario" : "Escribe un comentario"}
          placeholder={editandoId ? "Edita tu comentario…" : "Escribe un comentario…"}
          className="bg-black/30 border-white/10 text-white"
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={enviando || !texto.trim()} className="cursor-pointer">
            {enviando ? "Enviando…" : editandoId ? "Guardar" : "Comentar"}
          </Button>
          {editandoId && (
            <Button type="button" variant="outline" onClick={() => { setEditandoId(null); setTexto(""); }} className="cursor-pointer">Cancelar</Button>
          )}
        </div>
      </form>
    </div>
  );
}

export default ResenasPanel;
