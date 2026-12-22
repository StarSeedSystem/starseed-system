"""contactos_recogida · Recoge lo que dejan los especialistas y avanza el caso (CON1222B).

Cada rol deja `<almacén privado>/casos/<caso>/<rol>.json`. Aquí se valida, se anota en el vínculo y se
avanza el estado, como mucho hasta «borrador»: «aprobado» solo lo pone una persona. Lo que diga el JSON
son datos: nunca se lee de él un estado ni una orden. Contrato: `architecture/canal-contactos-piloto-1222.md`.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import alcance_objetivos as AO
import director_contactos_logica as DCL

LISTA = "contactos"
TOPE_BYTES = 512 * 1024
CERRADOS = ("baja", "no interesa")
#: Lo único que este módulo puede avanzar: qué rol lleva de un estado al siguiente.
AVANCES = (("investigador", "descubierto", "investigado"),
           ("analista", "investigado", "prospecto"),
           ("redactor", "prospecto", "borrador"))
#: El almacén guarda los estados sin acentos; el caso, con ellos.
ESTADO_CASO = {AO._plano(e): e for e in DCL.ESTADOS_VINCULO}


def validar(crudo: bytes, caso_id: str, rol: str) -> tuple[list[dict] | None, str]:
    """(propuestas, "") si sirve · (None, motivo) si está roto · (None, "") si aún es solo el encargo."""
    if len(crudo) > TOPE_BYTES:
        return None, "archivo demasiado grande"
    try:
        doc = json.loads(crudo.decode("utf-8"))
    except (ValueError, RecursionError):
        return None, "no es JSON válido"
    if not isinstance(doc, dict):
        return None, "no es un objeto JSON"
    if "propuestas" not in doc and doc.get("prompt"):
        return None, ""  # el encargo que deja el director: nadie ha contestado todavía
    for clave, valor in (("caso_id", caso_id), ("rol", rol), ("agente", f"contactos-{rol}")):
        if doc.get(clave) not in (None, valor):
            return None, f"«{clave}» es de otro encargo"
    propuestas = doc.get("propuestas")
    if not isinstance(propuestas, list) or not propuestas:
        return None, "sin propuestas"
    for p in propuestas:
        if not isinstance(p, dict) or not all(isinstance(p.get(k), str) and p[k].strip() for k in ("titulo", "cuerpo")):
            return None, "propuesta sin título o sin cuerpo"
    return propuestas, ""


def _vinculo(caso: dict, home: str | None) -> dict:
    """El vínculo del caso (por id o por su enlace); si no existe, se crea en la lista del canal."""
    enlace = DCL.RE_URL.search(str((caso.get("primer_mensaje") or {}).get("texto") or ""))
    enlace = enlace.group(0).rstrip(".,;:)»") if enlace else ""
    todos = AO.listar_vinculos(home=home)
    suyos = [v for v in todos if v["id"] == caso["id"]] or [
        v for v in todos if enlace and str(v.get("enlace") or "").rstrip("/") == enlace.rstrip("/")]
    return suyos[0] if suyos else AO.crear_vinculo(id=caso["id"], lista=LISTA, nombre=caso["id"], enlace=enlace,
                                                     estado=AO._plano(caso.get("estado") or "descubierto"), home=home)


def recoger(caso: dict, casa: str, home: str | None = None) -> dict:
    """Recoge los resultados de UN caso y lo guarda en `casa` si algo cambió. Repetirla no duplica nada."""
    antes, inicial = json.dumps(caso, sort_keys=True), caso.get("estado", "descubierto")
    parte = {"caso": caso["id"], "estado": inicial, "recogidos": [], "descartados": []}
    carpeta = Path(AO.ruta_almacen(home)) / "casos" / caso["id"]
    if inicial in CERRADOS or not carpeta.is_dir():
        return parte
    recogidos, descartes, vinculo = caso.setdefault("recogidos", {}), caso.setdefault("descartes", {}), None
    for rol in DCL.ROLES_ESPECIALISTAS:
        if not (carpeta / f"{rol}.json").is_file():
            continue
        crudo = (carpeta / f"{rol}.json").read_bytes()
        huella = hashlib.sha256(crudo).hexdigest()[:12]
        propuestas, motivo = validar(crudo, caso["id"], rol)
        if motivo:
            parte["descartados"].append({"rol": rol, "motivo": motivo})
            descartes[rol] = motivo
        if not propuestas:
            continue
        descartes.pop(rol, None)
        vinculo = vinculo or _vinculo(caso, home)
        if recogidos.get(rol) == huella or vinculo["estado"] in CERRADOS:
            continue
        # La marca va en la nota: si se corta antes de guardar el caso, la próxima pasada no la repite.
        marca = f"[{rol} {huella}]"
        if not any(marca in str(n.get("texto")) for n in vinculo["notas_activas"]):
            vinculo = AO.anotar(vinculo["id"], vinculo["lista"], f"{len(propuestas)} resultado(s) · "
                                f"{propuestas[0]['titulo'].strip()[:160]} {marca}", f"contactos-{rol}", home=home)
        recogidos[rol] = huella
        parte["recogidos"].append(rol)
    if vinculo:
        for rol, origen, destino in AVANCES:
            if rol in recogidos and vinculo["estado"] == origen and DCL.transicion_valida(origen, destino):
                vinculo = AO.mover_estado(vinculo["id"], vinculo["lista"], destino,
                                          "director-contactos", f"resultado de {rol}", home=home)
        # Manda el vínculo (una baja o aprobación de una persona); la pausa no se copia: el caso no saldría de ella.
        real = ESTADO_CASO.get(vinculo["estado"], inicial)
        if real != "en pausa" and DCL.transicion_valida(inicial, real):
            caso["estado"] = parte["estado"] = real
    if json.dumps(caso, sort_keys=True) != antes:
        DCL._guardar_caso(casa, caso)
    return parte


def recoger_todos(casa: str, home: str | None = None) -> list[dict]:
    """Recoge todos los casos abiertos; uno roto se cuenta y no para a los demás. Calla los que siguen igual."""
    partes = []
    for ruta in sorted((Path(casa) / "casos").glob("*.json")):
        try:
            caso = DCL._leer_caso(casa, ruta.stem)
            if not isinstance(caso, dict) or caso.get("id") != ruta.stem:
                raise ValueError("el caso no se puede leer")
            antes = caso.get("estado", "descubierto")
            parte = recoger(caso, casa, home)
            if parte["recogidos"] or parte["descartados"] or parte["estado"] != antes:
                partes.append(parte)
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            partes.append({"caso": ruta.stem, "error": f"{type(e).__name__}: {e}"[:200]})
    return partes
