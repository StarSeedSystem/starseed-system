"use client";

import { useCallback, useEffect, useState } from "react";
import { Star, Pen, Trash2, ChevronDown, MessageSquare, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  getResenasPorVersion,
  getTodasLasResenas,
  getVersionesConResenas,
  getMiResena,
  agregarResena,
  editarResena,
  borrarResena,
  calcularEstadisticasVersion,
  calcularEstadisticasTotales,
  type ResenaConId,
  type EstadisticasVersion,
} from "@/lib/library/resenas";
import { useLibComments, type LibComment } from "@/lib/library/item-comments";
import { currentUserRef, type EntityRef } from "@/lib/sync/entity-state";
import { AvisoSesion } from "@/components/auth/aviso-sesion";

export interface ResenasPanelProps {
  /** Id del paquete/app. */
  paqueteId: string;
  /** Versión instalada por el usuario actual (para preseleccionar). */
  versionInstalada?: string;
  /** Referencia de entidad para comentarios (item-comments.ts). */
  entityRef: { kind: string; id: string } | null;
  /** Etiqueta legible del autor actual (opcional). */
  autorLabel?: string;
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
            "p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer",
            interactive && !disabled ? "hover:scale-110" : "",
            s <= rounded ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"
          )}
          aria-label={`${s} de ${max} estrellas`}
          aria-checked={interactive ? s === rounded : undefined}
        >
          <Star className="w-5 h-5" />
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

function ComentarioCard({ comentario }: { comentario: LibComment }) {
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
  version,
  resenaExistente,
  onSubmit,
  onCancel,
  disabled,
}: {
  version: string;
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
                s <= estrellas ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"
              )}
              aria-label={`${s} de 5 estrellas`}
              aria-checked={s === estrellas}
            >
              <Star className="w-6 h-6" />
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

export function ResenasPanel({ paqueteId, versionInstalada, entityRef, autorLabel }: ResenasPanelProps) {
  const [versiones, setVersiones] = useState<string[]>([]);
  const [versionSeleccionada, setVersionSeleccionada] = useState<string>("todas");
  const [stats, setStats] = useState<EstadisticasVersion>({ version: "todas", total: 0, media: 0, distribucion: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const [resenas, setResenas] = useState<ResenaConId[]>([]);
  const [miResena, setMiResena] = useState<ResenaConId | undefined>();
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  const [autorId, setAutorId] = useState<string | null>(null);

  const { comments, loading: commentsLoading, add: addComment, edit: editComment, remove: removeComment } = useLibComments(
    entityRef as EntityRef | null,
    versionSeleccionada !== "todas" ? `${paqueteId}@${versionSeleccionada}` : null
  );

  useEffect(() => {
    const cargarAutor = async () => {
      const user = await currentUserRef();
      if (user) setAutorId(user.id);
    };
    cargarAutor();
  }, []);

  useEffect(() => {
    const vs = getVersionesConResenas(paqueteId);
    setVersiones(vs);
    if (vs.length > 0) {
      const objetivo = versionInstalada && vs.includes(versionInstalada) ? versionInstalada : vs[0];
      setVersionSeleccionada(objetivo);
    }
  }, [paqueteId, versionInstalada]);

  useEffect(() => {
    if (versionSeleccionada === "todas") {
      const todas = getTodasLasResenas(paqueteId);
      setResenas(todas);
      setStats(calcularEstadisticasTotales(paqueteId));
    } else {
      const deVersion = getResenasPorVersion(paqueteId, versionSeleccionada);
      setResenas(deVersion);
      setStats(calcularEstadisticasVersion(paqueteId, versionSeleccionada));
    }
  }, [paqueteId, versionSeleccionada]);

  useEffect(() => {
    if (autorId && versionSeleccionada !== "todas") {
      const mia = getMiResena(paqueteId, versionSeleccionada, autorId);
      setMiResena(mia);
    } else {
      setMiResena(undefined);
    }
  }, [autorId, paqueteId, versionSeleccionada]);

  const handleAbrirFormulario = useCallback(() => {
    setEscribiendo(true);
    setEditandoId(null);
  }, []);

  const handleEditar = useCallback((resena: ResenaConId) => {
    setEditandoId(resena.id);
    setEscribiendo(true);
  }, []);

  const handleCancelar = useCallback(() => {
    setEscribiendo(false);
    setEditandoId(null);
  }, []);

  const handleSubmit = useCallback(async (estrellas: number, texto: string) => {
    if (!autorId) return;
    if (editandoId) {
      const ok = await editarResena(paqueteId, versionSeleccionada, editandoId, estrellas, texto);
      if (ok) {
        setEditandoId(null);
        setEscribiendo(false);
      }
    } else {
      const nueva = await agregarResena({ paqueteId, version: versionSeleccionada, estrellas, texto, autorId, autorLabel });
      if (nueva) {
        setMiResena(nueva);
        setEscribiendo(false);
      }
    }
  }, [autorId, autorLabel, paqueteId, versionSeleccionada, editandoId]);

  const handleBorrar = useCallback(async (resena: ResenaConId) => {
    if (!confirm("¿Borrar tu reseña?")) return;
    const ok = await borrarResena(paqueteId, versionSeleccionada, resena.id);
    if (ok) {
      setMiResena(undefined);
      setEditandoId(null);
    }
  }, [paqueteId, versionSeleccionada]);

  const handleAddComment = useCallback(async (body: string) => {
    const result = await addComment(body, autorLabel);
    return result;
  }, [addComment, autorLabel]);

  const handleEditComment = useCallback(async (commentId: string, body: string) => {
    return await editComment(commentId, body);
  }, [editComment]);

  const handleRemoveComment = useCallback(async (commentId: string) => {
    return await removeComment(commentId);
  }, [removeComment]);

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
            {versiones.map((v) => (
              <SelectItem key={v} value={v}>v{v}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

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
            version={versionSeleccionada}
            resenaExistente={editandoId ? resenas.find((r) => r.id === editandoId) : miResena}
            onSubmit={handleSubmit}
            onCancel={handleCancelar}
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
        ) : versionSeleccionada !== "todas" && autorId ? (
          <div className="text-center py-6">
            <p className="text-sm text-muted-foreground mb-4">Aún no has valorado la versión v{versionSeleccionada}.</p>
            <Button onClick={handleAbrirFormulario} className="cursor-pointer">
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
        {resenas.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            {versionSeleccionada === "todas" ? "No hay reseñas aún." : `No hay reseñas para la versión v${versionSeleccionada}.`}
          </p>
        ) : (
          <ScrollArea className="max-h-64">
            {resenas.map((r) => (
              <ResenaCard
                key={r.id}
                resena={r}
                esMia={r.id === miResena?.id}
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
                onSubmit={handleAddComment}
                onEdit={handleEditComment}
                onRemove={handleRemoveComment}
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
  onSubmit,
  onEdit,
  onRemove,
  comments,
  autorId,
}: {
  onSubmit: (body: string) => Promise<{ ok: boolean; id?: string; error?: string }>;
  onEdit: (commentId: string, body: string) => Promise<{ ok: boolean }>;
  onRemove: (commentId: string) => Promise<{ ok: boolean }>;
  comments: LibComment[];
  autorId: string;
}) {
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);

  const miComentario = comments.find((c) => c.authorId === autorId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = texto.trim();
    if (!body || enviando) return;
    setEnviando(true);
    if (editandoId) {
      await onEdit(editandoId, body);
      setEditandoId(null);
    } else {
      await onSubmit(body);
    }
    setTexto("");
    setEnviando(false);
  };

  const handleCancelar = () => {
    setEditandoId(null);
    setTexto("");
  };

  if (editandoId) {
    const comentario = comments.find((c) => c.id === editandoId);
    return (
      <form onSubmit={handleSubmit} className="space-y-2">
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          defaultValue={comentario?.body}
          rows={3}
          placeholder="Edita tu comentario…"
          className="bg-black/30 border-white/10 text-white"
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={enviando || !texto.trim()} className="cursor-pointer">
            Guardar
          </Button>
          <Button type="button" variant="outline" onClick={handleCancelar} className="cursor-pointer">
            Cancelar
          </Button>
        </div>
      </form>
    );
  }

  if (miComentario) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Tu comentario:</p>
        <ComentarioCard comentario={miComentario} />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { setTexto(miComentario.body); setEditandoId(miComentario.id); }} className="cursor-pointer">
            <Pen className="w-3.5 h-3.5 mr-1" /> Editar
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { if (confirm("¿Borrar tu comentario?")) onRemove(miComentario.id); }} className="text-red-400 hover:text-red-300 cursor-pointer">
            <Trash2 className="w-3.5 h-3.5 mr-1" /> Borrar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <Textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={3}
        placeholder="Escribe un comentario…"
        className="bg-black/30 border-white/10 text-white"
      />
      <Button type="submit" disabled={enviando || !texto.trim()} className="cursor-pointer">
        {enviando ? "Enviando…" : "Comentar"}
      </Button>
    </form>
  );
}

export default ResenasPanel;