#!/usr/bin/env python3
"""Espejo de la capa «Producción StarSeed» en Google Drive (ESP-DRV1206 · 2026-12-06).

Regla de Maggasukha (06-12 16:52): lo aprobado o relevante para la producción se guarda en todos los medios —la
Biblioteca de su cuenta (capa de la Maggabox) y Google Drive— en los MISMOS folders con los MISMOS archivos, y se envía
por el canal de diseño con los enlaces directos de ambos.

Cómo: la fuente es la capa de la Maggabox. Este módulo trae la carpeta pedida por `mb.sh` y la deja en la misma ruta
dentro de «Pláticas y videos › Producción StarSeed» de Drive (montado en la Mac por Google Drive para escritorio, que
la sube en segundo plano). Nunca borra nada en Drive. El enlace sale del atributo que Drive pone a cada elemento
(`com.google.drivefs.item-id#S`). `parte_avance.publicar` lo llama solo: cada ubicación de la Biblioteca recibe su
gemela en Drive. Pendiente (BIB1201C): sincronía viva desde la propia Maggabox, sin depender de la Mac.
"""
from __future__ import annotations

import base64
import glob
import json
import os
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse, quote

H = os.path.expanduser("~")
MB = H + "/.starseed/herramientas/mb.sh"
CAPA = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"
XATTR_ID = "com.google.drivefs.item-id#S"
MANIFIESTO_PATH = H + "/.starseed/produccion/manifiesto-produccion-starseed.json"
CAPAS_CUENTA_PATH = H + "/.starseed/produccion/capas-cuenta.json"


def normalizar_nfc(s: str) -> str:
    """Normaliza a NFC para evitar duplicados por NFD (macOS) vs NFC."""
    return unicodedata.normalize("NFC", s)


def raiz_drive():
    r = os.environ.get("STARSEED_DRIVE_PRODUCCION")
    if r:
        return r if os.path.isdir(r) else None
    for u in sorted(glob.glob(H + "/Library/CloudStorage/GoogleDrive-*")):
        for mi in ("My Drive", "Mi unidad"):
            p = os.path.join(u, mi, "Pláticas y videos", "Producción StarSeed")
            if os.path.isdir(p):
                return p
    return None


def traer(rel, destino, run=subprocess.run):
    """Copia la carpeta `rel` de la capa (Maggabox) dentro de `destino`. Añade y actualiza; no borra."""
    b = base64.b64encode(rel.encode()).decode()
    r = run([MB, 'cd "$HOME/%s/$(echo %s | base64 -d)" && tar --exclude="._*" -cf - .' % (CAPA, b)],
            capture_output=True, timeout=900)
    if r.returncode != 0 or not r.stdout:
        raise RuntimeError("no se pudo leer «%s» de la Maggabox" % rel)
    os.makedirs(destino, exist_ok=True)
    x = run(["tar", "-xf", "-", "-C", destino], input=r.stdout, capture_output=True, timeout=900)
    if x.returncode != 0:
        raise RuntimeError("no se pudo escribir en Drive: %s" % (x.stderr or b"")[:200])
    return len(r.stdout)


def _xattr(ruta):
    try:
        r = subprocess.run(["xattr", "-p", XATTR_ID, ruta], capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else None
    except FileNotFoundError:
        return None


def id_drive(ruta, espera=120, paso=5, leer=None):
    """El id de Drive de `ruta`, esperando a que deje de ser local; None si no llega a tiempo."""
    leer, fin = leer or _xattr, time.time() + espera
    while True:
        v = leer(ruta)
        if v and not v.startswith("local"):
            return v
        if time.time() >= fin:
            return None
        time.sleep(paso)


def enlace(id_, carpeta=True):
    return ("https://drive.google.com/drive/folders/%s" if carpeta else "https://drive.google.com/file/d/%s/view") % id_


def ruta_de_enlace(enlace_biblioteca) -> tuple[str | None, str | None]:
    """PURA. ('ruta', 'archivo') de un enlace de la Biblioteca a la capa; (None, None) si no es de la capa."""
    q = parse_qs(urlparse(str(enlace_biblioteca or "")).query)
    if q.get("capa", [""])[0] != "produccion-starseed" or not q.get("ruta"):
        return None, None
    ruta = q["ruta"][0].strip("/")
    arch = q.get("archivo", [""])[0]
    archivo = arch[len(ruta) + 1:] if arch.startswith(ruta + "/") else arch
    return ruta, archivo


def espejar(rel, archivo="", raiz=None, copiar=True, traer_fn=traer, id_fn=id_drive):
    raiz = raiz or raiz_drive()
    if not raiz:
        return {"ok": False, "error": "Google Drive no está montado en este aparato"}
    destino = os.path.join(raiz, rel)
    out = {"ok": True, "ruta": destino}
    if copiar:
        try:
            out["bytes"] = traer_fn(rel, destino)
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "error": str(e)}
    i = id_fn(os.path.join(destino, archivo) if archivo else destino)
    out["enlace"] = enlace(i, carpeta=not archivo) if i else None
    return out


def espejar_ubicaciones(p, espejar_fn=None):
    """Devuelve el parte con una ubicación de Google Drive junto a cada ubicación de la Biblioteca (capa)."""
    espejar_fn = espejar_fn or espejar
    p = dict(p)
    nuevas, notas, copiadas = [], list(p.get("notas") or []), set()
    for u in p.get("ubicaciones") or []:
        nuevas.append(u)
        ruta, arch = ruta_de_enlace(u.get("enlace"))
        if not ruta:
            continue
        r = espejar_fn(ruta, arch or "", copiar=ruta not in copiadas)
        copiadas.add(ruta)
        if r.get("ok") and r.get("enlace"):
            nuevas.append(dict(u, medio="Google Drive", enlace=r["enlace"]))
        elif r.get("ok"):
            notas.append("Google Drive: «%s» ya está copiado; su enlace aparece cuando termine de subir." % ruta.split("/")[-1])
        else:
            notas.append("Google Drive: no se pudo copiar «%s» (%s)." % (ruta.split("/")[-1], r.get("error")))
    p["ubicaciones"], p["notas"] = nuevas, notas
    return p


def _leer_gdoc_enlace(ruta_completa):
    """PURA/disco: lee .gdoc y devuelve enlace directo https://docs.google.com/... si trae doc_id/url."""
    try:
        with open(ruta_completa, encoding="utf-8") as fh:
            datos = json.loads(fh.read())
        url = str(datos.get("url") or "").strip()
        if url.startswith("https://"):
            return url
        doc_id = str(datos.get("doc_id") or "").strip()
        if doc_id:
            return "https://docs.google.com/document/d/%s/edit" % doc_id
    except Exception:
        pass
    return None


def _listar_maggabox_remoto(run=subprocess.run):
    """Devuelve {ruta_relativa: {tipo, bytes, mtime}} de la capa en Maggabox vía mb.sh."""
    if not os.path.exists(MB):
        return {}, False
    script = (
        'cd "$HOME/%s" 2>/dev/null || exit 0; '
        'find . -maxdepth 6 ! -name "." ! -name ".DS_Store" ! -name "._*" '
        '-printf "%%y\\t%%s\\t%%T@\\t%%P\\n"' % CAPA
    )
    try:
        r = run([MB, script], capture_output=True, text=True, timeout=60)
        if r.returncode != 0:
            return {}, False
        items = {}
        for linea in (r.stdout or "").splitlines():
            partes = linea.split("\t", 3)
            if len(partes) != 4:
                continue
            t, tam, mtime, rel = partes
            rel = rel.strip().lstrip("./")
            if not rel:
                continue
            items[rel] = {
                "tipo": "folder" if t == "d" else "file",
                "bytes": int(float(tam or 0)),
                "mtime": int(float(mtime or 0)),
            }
        return items, True
    except Exception:
        return {}, False


def _subir_ligeros_a_maggabox(raiz_drv, faltantes_rel, run=subprocess.run):
    """Empaqueta en tar los archivos ligeros/.gdoc de Drive que faltan en Maggabox y los extrae sin borrar."""
    if not faltantes_rel or not os.path.exists(MB):
        return 0
    proc_tar = run(["tar", "--exclude=._*", "--exclude=.DS_Store", "-cf", "-", "-C", raiz_drv, *faltantes_rel],
                   capture_output=True, timeout=180)
    if proc_tar.returncode != 0 or not proc_tar.stdout:
        return 0
    dest_cmd = 'mkdir -p "$HOME/%s" && tar -xf - -C "$HOME/%s"' % (CAPA, CAPA)
    res = run([MB, dest_cmd], input=proc_tar.stdout, capture_output=True, timeout=180)
    return len(faltantes_rel) if res.returncode == 0 else 0


def generar_manifiesto_unificado(sincronizar_maggabox=False, raiz_drv=None, destino=MANIFIESTO_PATH,
                                 capas_ruta=CAPAS_CUENTA_PATH, run=subprocess.run, consultar_maggabox=True):
    """Escanea Drive montado + Maggabox, sincroniza faltantes sin borrar y guarda manifiesto unificado.
    Normaliza claves a NFC para fusionar entradas duplicadas por NFD (Drive/macOS) vs NFC (Maggabox)."""
    raiz_drv = raiz_drv or raiz_drive()
    maggabox_items, maggabox_ok = _listar_maggabox_remoto(run=run) if (consultar_maggabox or sincronizar_maggabox) else ({}, False)
    entradas = {}
    para_subir = []
    LIMITE_LIGERO = 25 * 1024 * 1024

    def _clave_nfc(ruta: str) -> str:
        return normalizar_nfc(ruta)

    def _fusionar_entrada(clave: str, nueva: dict):
        if clave in entradas:
            ex = entradas[clave]
            ex["driveId"] = ex["driveId"] or nueva.get("driveId")
            ex["driveLink"] = ex["driveLink"] or nueva.get("driveLink")
            ex["bytes"] = max(ex.get("bytes", 0), nueva.get("bytes", 0))
            if nueva.get("modificado") and (not ex.get("modificado") or nueva["modificado"] > ex["modificado"]):
                ex["modificado"] = nueva["modificado"]
            ex["en_drive"] = ex["en_drive"] or nueva.get("en_drive", False)
            ex["en_maggabox"] = ex["en_maggabox"] or nueva.get("en_maggabox", False)
            ex["en_mac"] = ex["en_mac"] or nueva.get("en_mac", False)
        else:
            entradas[clave] = nueva

    if raiz_drv and os.path.isdir(raiz_drv):
        for root, dirs, files in os.walk(raiz_drv):
            dirs[:] = sorted(d for d in dirs if not d.startswith("."))
            for d in dirs:
                full = os.path.join(root, d)
                rel = os.path.relpath(full, raiz_drv).replace(os.sep, "/")
                clave = _clave_nfc(rel)
                did = _xattr(full)
                if did and did.startswith("local"):
                    did = None
                st = os.stat(full)
                en_mb = _clave_nfc(rel) in {_clave_nfc(k) for k in maggabox_items}
                if sincronizar_maggabox and not en_mb and len(para_subir) < 200:
                    para_subir.append(rel)
                _fusionar_entrada(clave, {
                    "nombre": normalizar_nfc(d), "tipo": "folder", "ruta": clave,
                    "driveId": did, "driveLink": enlace(did, True) if did else None,
                    "modificado": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
                    "en_drive": True, "en_maggabox": en_mb, "en_mac": True,
                })
            for f in sorted(files):
                if f.startswith(".") or f == "capa.json":
                    continue
                full = os.path.join(root, f)
                rel = os.path.relpath(full, raiz_drv).replace(os.sep, "/")
                clave = _clave_nfc(rel)
                st = os.stat(full)
                did = _xattr(full)
                if did and did.startswith("local"):
                    did = None
                url_gdoc = _leer_gdoc_enlace(full) if f.endswith(".gdoc") else None
                dlink = url_gdoc or (enlace(did, False) if did else None)
                en_mb = _clave_nfc(rel) in {_clave_nfc(k) for k in maggabox_items}
                if sincronizar_maggabox and not en_mb and st.st_size <= LIMITE_LIGERO and len(para_subir) < 200:
                    para_subir.append(rel)
                _fusionar_entrada(clave, {
                    "nombre": normalizar_nfc(f), "tipo": "file", "ruta": clave,
                    "extension": os.path.splitext(f)[1].lstrip(".").lower() or None,
                    "bytes": st.st_size,
                    "driveId": did, "driveLink": dlink,
                    "modificado": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
                    "en_drive": True, "en_maggabox": en_mb, "en_mac": True,
                })

    subidos_mb = 0
    if sincronizar_maggabox and maggabox_ok and raiz_drv and para_subir:
        subidos_mb = _subir_ligeros_a_maggabox(raiz_drv, para_subir, run=run)
        if subidos_mb > 0:
            for rel in para_subir:
                clave = _clave_nfc(rel)
                if clave in entradas:
                    entradas[clave]["en_maggabox"] = True

    maggabox_keys_nfc = {_clave_nfc(k): k for k in maggabox_items}
    for clave_nfc, rel_orig in maggabox_keys_nfc.items():
        info = maggabox_items[rel_orig]
        if clave_nfc not in entradas:
            _fusionar_entrada(clave_nfc, {
                "nombre": normalizar_nfc(rel_orig.split("/")[-1]),
                "tipo": info["tipo"],
                "ruta": clave_nfc,
                "extension": os.path.splitext(rel_orig)[1].lstrip(".").lower() or None if info["tipo"] == "file" else None,
                "bytes": info["bytes"],
                "driveId": None, "driveLink": None,
                "modificado": datetime.fromtimestamp(info["mtime"], tz=timezone.utc).isoformat() if info["mtime"] else None,
                "en_drive": False, "en_maggabox": True, "en_mac": False,
            })

    lista = [entradas[k] for k in sorted(entradas)]
    manifiesto = {
        "version": 2,
        "capa": "produccion-starseed",
        "nombre": "Producción StarSeed",
        "visibilidad": "privada",
        "propietario": "maggasukha",
        "actualizado": datetime.now(timezone.utc).isoformat(),
        "total_carpetas": sum(1 for x in lista if x["tipo"] == "folder"),
        "total_archivos": sum(1 for x in lista if x["tipo"] == "file"),
        "nodos": {"drive": bool(raiz_drv), "maggabox": maggabox_ok, "mac": bool(raiz_drv), "a1": True},
        "subidos_maggabox": subidos_mb,
        "items": lista,
    }
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    tmp = destino + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(manifiesto, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    os.replace(tmp, destino)

    if capas_ruta:
        try:
            if os.path.exists(capas_ruta):
                with open(capas_ruta, encoding="utf-8") as fh_c:
                    cap_reg = json.loads(fh_c.read())
            else:
                cap_reg = {"version": 1, "capas": []}
        except Exception:
            cap_reg = {"version": 1, "capas": []}

        capas = cap_reg.get("capas")
        nueva_ficha = {
            "id": "produccion-starseed",
            "nombre": "Producción StarSeed",
            "maggabox_ruta": CAPA,
            "drive_ruta": "Pláticas y videos/Producción StarSeed",
            "estado": "activa",
            "visibilidad": "privada",
            "permisos": "lectura/escritura · @maggasukha",
            "medios_enlace": ["P2P Multiantena", "Malla Mesh", "Internet · Servidor StarSeed"],
            "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
            "canal_metagenesis": "Producción audiovisual · diseño",
            "total_carpetas": manifiesto["total_carpetas"],
            "total_archivos": manifiesto["total_archivos"],
            "actualizado": manifiesto["actualizado"],
        }

        if isinstance(capas, dict):
            # Formato dict: id -> ficha. Actualiza solo "produccion-starseed", conserva el resto.
            capas["produccion-starseed"] = nueva_ficha
        else:
            # Formato lista: comportamiento actual.
            capas_list = [c for c in (capas or []) if c.get("id") != "produccion-starseed"]
            capas_list.insert(0, nueva_ficha)
            cap_reg["capas"] = capas_list

        os.makedirs(os.path.dirname(capas_ruta), exist_ok=True)
        tmp_c = capas_ruta + ".tmp"
        with open(tmp_c, "w", encoding="utf-8") as fh:
            json.dump(cap_reg, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        os.replace(tmp_c, capas_ruta)

    return manifiesto


def _leer_env_archivo() -> dict[str, str]:
    """Lee variables de entorno con prioridad: entorno > ~/.starseed/env > <repo>/.env.local."""
    datos = {}
    # 1. ~/.starseed/env
    ruta_starseed = os.path.expanduser("~/.starseed/env")
    try:
        with open(ruta_starseed, encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if not linea or linea.startswith("#") or "=" not in linea:
                    continue
                if linea.startswith("export "):
                    linea = linea[7:]
                k, v = linea.split("=", 1)
                datos[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    # 2. <repo>/.env.local (dos niveles arriba de este script)
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ruta_env_local = os.path.join(repo_root, ".env.local")
    try:
        with open(ruta_env_local, encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if not linea or linea.startswith("#") or "=" not in linea:
                    continue
                if linea.startswith("export "):
                    linea = linea[7:]
                k, v = linea.split("=", 1)
                k = k.strip()
                if k not in datos:
                    datos[k] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    # 3. Variables de entorno del proceso (prioridad más alta)
    for k, v in os.environ.items():
        if k.startswith(("NEXT_PUBLIC_", "SUPABASE_", "STARSEED_")):
            datos[k] = v
    return datos


def _pedir_defecto(metodo: str, url: str, cabeceras: dict, cuerpo_bytes: bytes | None, timeout: int = 60) -> tuple[int, bytes]:
    """Función pedir por defecto usando urllib."""
    req = urllib.request.Request(url, data=cuerpo_bytes, method=metodo, headers=cabeceras)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read() if e.fp else b""
    except Exception:
        return 0, b""


def publicar_manifiesto_almacen(
    ruta: str = MANIFIESTO_PATH,
    pedir=None,
    env: dict[str, str] | None = None,
) -> dict:
    """Sube el manifiesto a un bucket PRIVADO de Supabase Storage.

    - Credenciales: NEXT_PUBLIC_SUPABASE_URL (o SUPABASE_URL) y SUPABASE_SERVICE_ROLE_KEY
      desde `env` si viene; si no, de ~/.starseed/env + os.environ.
    - bucket = env STARSEED_CAPA_PRODUCCION_BUCKET o "capas-privadas".
    - objeto = env STARSEED_CAPA_PRODUCCION_OBJETO o "maggasukha/produccion-starseed/manifiesto.json".
    - `pedir(metodo, url, cabeceras, cuerpo_bytes) -> (status:int, cuerpo:bytes)`; por defecto urllib con timeout 60s.
    - GET /storage/v1/bucket/<bucket>: si 200 y public=true → NO sube, devuelve {"ok": False, "motivo": "bucket público"}.
      Si no existe (400/404) → POST /storage/v1/bucket con {"id": bucket, "name": bucket, "public": false}.
    - Sube con POST /storage/v1/object/<bucket>/<objeto codificado> y cabeceras apikey, Authorization: Bearer,
      Content-Type: application/json, x-upsert: true.
    - Devuelve {"ok": True, "bytes": n, "bucket": b, "objeto": o} o {"ok": False, "motivo": ...}.
    - Nunca imprime la clave. Nunca lanza.
    """
    if pedir is None:
        def _pedir_wrap(metodo, url, cabeceras, cuerpo_bytes):
            return _pedir_defecto(metodo, url, cabeceras, cuerpo_bytes)
        pedir_fn = _pedir_wrap
    else:
        pedir_fn = pedir

    # Leer credenciales
    env_combinado = _leer_env_archivo()
    if env:
        env_combinado.update(env)

    url_base = env_combinado.get("NEXT_PUBLIC_SUPABASE_URL") or env_combinado.get("SUPABASE_URL")
    clave = env_combinado.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url_base or not clave:
        return {"ok": False, "motivo": "faltan credenciales (NEXT_PUBLIC_SUPABASE_URL/SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY)"}

    url_base = url_base.rstrip("/")
    bucket = env_combinado.get("STARSEED_CAPA_PRODUCCION_BUCKET", "capas-privadas")
    objeto = env_combinado.get("STARSEED_CAPA_PRODUCCION_OBJETO", "maggasukha/produccion-starseed/manifiesto.json")

    # Leer archivo del manifiesto
    try:
        with open(ruta, "rb") as f:
            cuerpo = f.read()
    except OSError as e:
        return {"ok": False, "motivo": f"no se pudo leer manifiesto: {e}"}

    cabeceras_base = {
        "apikey": clave,
        "Authorization": f"Bearer {clave}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    # 1. Verificar bucket (GET /storage/v1/bucket/<bucket>)
    url_bucket = f"{url_base}/storage/v1/bucket/{bucket}"
    status, resp_body = pedir_fn("GET", url_bucket, cabeceras_base, None)
    if status == 200:
        try:
            info = json.loads(resp_body.decode("utf-8", "replace") or "{}")
            if info.get("public") is True:
                return {"ok": False, "motivo": "bucket público"}
        except Exception:
            pass
    elif status not in (400, 404):
        return {"ok": False, "motivo": f"error consultando bucket: HTTP {status}"}

    # 2. Si no existe (400/404), crear bucket privado
    if status in (400, 404):
        url_crear_bucket = f"{url_base}/storage/v1/bucket"
        cuerpo_bucket = json.dumps({"id": bucket, "name": bucket, "public": False}, ensure_ascii=False).encode("utf-8")
        status, resp_body = pedir_fn("POST", url_crear_bucket, cabeceras_base, cuerpo_bucket)
        if not (200 <= status < 300):
            return {"ok": False, "motivo": f"error creando bucket: HTTP {status}"}

    # 3. Subir objeto (POST /storage/v1/object/<bucket>/<objeto_codificado>)
    # Codificar cada segmento de la ruta del objeto
    objeto_codificado = "/".join(quote(seg, safe="") for seg in objeto.split("/"))
    url_objeto = f"{url_base}/storage/v1/object/{bucket}/{objeto_codificado}"
    cabeceras_subida = dict(cabeceras_base)
    cabeceras_subida["x-upsert"] = "true"

    status, resp_body = pedir_fn("POST", url_objeto, cabeceras_subida, cuerpo)
    if not (200 <= status < 300):
        return {"ok": False, "motivo": f"error subiendo objeto: HTTP {status}"}

    return {"ok": True, "bytes": len(cuerpo), "bucket": bucket, "objeto": objeto}


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(description="Espejo y manifiesto unificado de Producción StarSeed")
    ap.add_argument("--manifiesto", action="store_true", help="Genera el manifiesto unificado local")
    ap.add_argument("--sincronizar", action="store_true", help="Copia faltantes ligeros Drive ↔ Maggabox sin borrar")
    ap.add_argument("--publicar", action="store_true", help="Tras --manifiesto, sube el resultado a Supabase Storage")
    ap.add_argument("--solo-publicar", action="store_true", help="Sube el manifiesto existente sin regenerar")
    args = ap.parse_args()

    if args.solo_publicar:
        res = publicar_manifiesto_almacen()
        print(json.dumps(res, ensure_ascii=False, indent=2))
        sys.exit(0 if res.get("ok") else 1)

    if args.manifiesto:
        m = generar_manifiesto_unificado(sincronizar_maggabox=args.sincronizar)
        resultado = {
            "ok": True,
            "carpetas": m["total_carpetas"],
            "archivos": m["total_archivos"],
            "subidos_maggabox": m["subidos_maggabox"],
            "nodos": m["nodos"],
            "destino": MANIFIESTO_PATH,
        }
        if args.publicar:
            pub = publicar_manifiesto_almacen()
            resultado["publicar"] = pub
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        sys.exit(0)
    ap.print_help()
    sys.exit(0)

