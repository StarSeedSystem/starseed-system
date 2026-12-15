"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { adnActualDeDueno, nuevoIdAdn, parseAdnEntry, saveAdnToLibrary, suscribirCambiosAdn } from "@/lib/avatares/adaptadores/almacen-adn";
import { decidirCambioAvatar } from "@/lib/avatares/adn/permisos";
import { adnPorDefecto, type AdnAvatar, type DuenoAvatar } from "@/lib/avatares/adn/adn";
import { PLANTILLAS_AVATAR, adnDePlantilla, refDePlantilla } from "@/lib/avatares/plantillas";
import { AvatarVivo } from "@/components/avatares/avatar-vivo";
import type { Gobierno, RolBot } from "@/lib/astraura-bots/tipos";
import PropuestaAvatar from "@/components/avatares/propuesta-avatar";
import { type Operacion, type Ambito } from "@/lib/genesis/operaciones";

const pesoMb = (bytes: number): string => `${(bytes / 1e6).toFixed(1).replace(".", ",")} MB`;

const EditorAvatar = dynamic(() => import("@/components/avatares/editor-avatar"), { ssr: false });

interface BaseProps {
  previewOnly?: boolean;
  onChange?: (adnRef: string) => void;
  onProponer?: (op: Operacion) => void;
}
interface PropsPerfil extends BaseProps {
  profileId: string;
  esPropio: boolean;
  botId?: never;
  entityId?: never;
  entityKind?: never;
  rol?: never;
  gobierno?: never;
}
interface PropsBot extends BaseProps {
  botId: string;
  profileId?: never;
  entityId?: never;
  entityKind?: never;
  rol?: never;
  gobierno?: never;
}
interface PropsEntidad extends BaseProps {
  profileId?: never;
  botId?: never;
  entityId: string;
  entityKind: Extract<DuenoAvatar, "grupo" | "comunidad" | "pagina">;
  rol?: RolBot;
  gobierno?: Gobierno;
}
type SelectorAvatar3dProps = PropsPerfil | PropsBot | PropsEntidad;

export default function SelectorAvatar3d(props: SelectorAvatar3dProps) {
  const { previewOnly = false, onChange, onProponer } = props;
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adnAvatar, setAdnAvatar] = useState<AdnAvatar | null>(null);
  const [personalizando, setPersonalizando] = useState(false);
  const [avatarPropuesto, setAvatarPropuesto] = useState<AdnAvatar | null>(null);
  const [propuestaHecha, setPropuestaHecha] = useState(false);

  const dueno = useMemo<AdnAvatar["dueno"]>(() => {
    if (props.profileId !== undefined) return { tipo: "perfil", id: props.profileId };
    if (props.botId !== undefined) return { tipo: "bot", id: props.botId };
    return { tipo: props.entityKind, id: props.entityId };
  }, [props.profileId, props.botId, props.entityId, props.entityKind]);
  const esPerfil = props.profileId !== undefined;
  const decision = decidirCambioAvatar({
    adn: { dueno },
    rol: esPerfil ? (props.esPropio ? "dueno" : "invitado") : props.botId !== undefined ? "dueno" : (props.rol ?? "invitado"),
    gobierno: props.gobierno,
    vistaPrevia: false,
  });
  const puedeAplicar = decision.permitido && !previewOnly;
  const puedeProponer = !puedeAplicar && (decision.requiere === "votacion" || decision.requiere === "confirmacion") && !previewOnly;

  const handleProponer = (op: Operacion) => {
    setPropuestaHecha(true);
    onProponer?.(op);
  };

  useEffect(() => {
    let vivo = true;
    const releer = () => {
      const entrada = adnActualDeDueno(dueno);
      if (!entrada) { setAdnAvatar(null); return; }
      void parseAdnEntry(entrada).then((a) => { if (vivo) setAdnAvatar(a); });
    };
    releer();
    const dejarDeEscuchar = suscribirCambiosAdn(releer);
    return () => { vivo = false; dejarDeEscuchar(); };
  }, [dueno]);

  const guardar = useCallback(async (nuevo: AdnAvatar) => {
    setLoading(true);
    setError(null);
    try {
      const entrada = adnActualDeDueno(dueno);
      const previo = entrada ? await parseAdnEntry(entrada) : null;
      const adn = previo ? { ...nuevo, id: previo.id, rev: previo.rev + 1, visibilidad: previo.visibilidad } : nuevo;
      const ref = await saveAdnToLibrary(adn, adn.visibilidad);
      setAdnAvatar(adn);
      onChange?.(ref);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el avatar.");
    } finally {
      setLoading(false);
    }
  }, [dueno, onChange]);

  const orbeActivo = adnAvatar?.base.tipo === "orbe";
  const elegirOrbe = () => { if (!orbeActivo) void guardar(adnPorDefecto(nuevoIdAdn(), "Orbe", dueno)); };
  const elegirPlantilla = (id: string) => {
    if (adnAvatar?.base.ref === refDePlantilla(id)) return;
    const adn = adnDePlantilla(id, dueno, nuevoIdAdn());
    if (adn) {
      if (puedeProponer) {
        setAvatarPropuesto(adn);
        setPropuestaHecha(false);
      } else {
        void guardar(adn);
      }
    }
  };

  const puedeSeleccionar = loading || (!puedeAplicar && !puedeProponer) || !adnAvatar;

  const ambito: Ambito = props.entityKind ?? (esPerfil ? "perfil" : "grupo");

  const mensajeSoloVer = () => {
    if (!puedeAplicar && (decision.requiere === "votacion" || decision.requiere === "confirmacion")) {
      return "Puedes proponer el cambio; se aplica al aprobarse.";
    }
    return null;
  };

  const textoInformacion = () => {
    if (esPerfil) {
      return "Se guarda en este aparato y se espeja a tu cuenta; las demás personas aún no lo ven en tu ficha pública.";
    }
    if (props.botId !== undefined) {
      return "Se guarda en este aparato y se espeja a tu cuenta; el cuerpo de tu bot apunta a este ADN.";
    }
    return "Se guarda en este aparato y se espeja a tu cuenta; la entidad y sus miembros aún no lo ven.";
  };

  return (
    <div className="space-y-4">
      {!previewOnly && (
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Avatar 3D</h3>
          <Button variant="outline" size="sm" onClick={() => setIsOpen(!isOpen)} disabled={loading}>
            {loading ? "Guardando..." : isOpen ? "Cerrar" : "Ver opciones"}
          </Button>
        </div>
      )}

      {adnAvatar ? (
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="font-medium">Avatar actual</h4>
            <Badge variant="secondary">{adnAvatar.nombre || "Avatar"}</Badge>
          </div>
          <div className="mx-auto mb-4 aspect-square max-w-md">
            <AvatarVivo adn={adnAvatar} tamano={400} />
          </div>
          {previewOnly && <div className="text-center text-sm text-muted-foreground">Vista previa del avatar 3D</div>}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center p-8 text-center">
            <h4 className="mb-2 font-medium">Sin avatar elegido</h4>
            <p className="mb-4 text-sm text-muted-foreground">Mientras no elijas uno se ve la orbe.</p>
            <Badge variant="outline">Vista previa: orbe</Badge>
          </CardContent>
        </Card>
      )}

      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}

      {isOpen && !previewOnly && (
        <>
          {!puedeAplicar && mensajeSoloVer() && (
            <p className="text-xs text-muted-foreground">{mensajeSoloVer()}</p>
          )}
          {!puedeAplicar && !mensajeSoloVer() && (
            <p className="text-xs text-muted-foreground">{decision.motivo} Aquí solo puedes verlo.</p>
          )}
          {puedeAplicar && (
            <p className="text-xs text-muted-foreground">{textoInformacion()}</p>
          )}
          <h4 className="font-medium">Cambiar avatar</h4>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <button type="button" disabled={loading || puedeSeleccionar} aria-pressed={orbeActivo} aria-label="Elegir Orbe" onClick={elegirOrbe}
              className={cn("cursor-pointer rounded-lg border p-3 transition-all disabled:opacity-50", orbeActivo ? "border-primary bg-primary/10" : "border-border hover:border-muted-foreground")}>
              <div className="mx-auto mb-2 aspect-square w-16 rounded-full bg-gradient-to-br from-gray-400 to-gray-600" aria-hidden="true" />
              <p className="text-sm font-medium">Orbe</p>
            </button>
            {PLANTILLAS_AVATAR.map((p) => {
              const activo = adnAvatar?.base.ref === refDePlantilla(p.id);
              return (
                <button key={p.id} type="button" disabled={loading || puedeSeleccionar} aria-pressed={activo} aria-label={`Elegir ${p.nombre}`} onClick={() => elegirPlantilla(p.id)}
                  className={cn("cursor-pointer rounded-lg border p-3 transition-all disabled:opacity-50", activo ? "border-primary bg-primary/10" : "border-border hover:border-muted-foreground")}>
                  <div className="mx-auto mb-2 aspect-square w-16 rounded-full bg-gradient-to-br from-amber-300 to-rose-500" style={{ filter: `hue-rotate(${p.tonoAura}deg)` }} aria-hidden="true" />
                  <p className="text-sm font-medium">{p.nombre}</p>
                  <p className="text-xs text-muted-foreground">{p.autor} · CC0</p>
                  <p className="text-xs text-muted-foreground">{pesoMb(p.bytesVrm)}</p>
                </button>
              );
            })}
          </div>

          {adnAvatar && puedeAplicar && (
            personalizando ? (
              <>
                <h4 className="font-medium">Personalizar en tiempo real</h4>
                <EditorAvatar adn={adnAvatar} />
              </>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setPersonalizando(true)}>
                Personalizar en tiempo real
              </Button>
            )
          )}

          {puedeProponer && avatarPropuesto && adnAvatar && (
            <div className="mt-4">
              <PropuestaAvatar
                actual={adnAvatar}
                propuesto={avatarPropuesto}
                ambito={ambito}
                rol={props.rol ?? "invitado"}
                gobierno={props.gobierno}
                onProponer={handleProponer}
              />
            </div>
          )}
          {puedeProponer && !adnAvatar && (
            <p className="text-xs text-muted-foreground">Puedes proponer el cambio; se aplica al aprobarse.</p>
          )}
        </>
      )}

      {puedeProponer && !isOpen && !previewOnly && adnAvatar && (
        <div className="pt-2">
          <p className="text-xs text-muted-foreground">Puedes proponer un cambio; se aplica al aprobarse.</p>
        </div>
      )}
    </div>
  );
}