#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIN1222 · La parte de la Mac de las síntesis por canal: manda datos al motor del A1 y publica lo que él devuelve.

Cada pasada es UNA llamada por SSH. Lo que sale son resúmenes sin correos ni teléfonos; lo que entra (síntesis entregadas,
opciones elegidas y mensajes del bot de Contactos) se escribe en el hilo de su canal una sola vez.
Lo lanza el cartero (`lanzar_si_toca`). A mano: `python3 scripts/puente/sintesis_canales_enlace.py [--ver]`.
"""
from __future__ import annotations

import glob
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import repos_nuevos
import sintesis_canales as SC

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(AQUI))
CADA_S = 180
PAQUETES_CADA_S = 900
# La señal de que la Mac está despierta va aparte (RES0101D): el repo del A1 cambia de versión con cada cola y una
# versión vieja de `intercambio` no la escribiría; el relevo creería que la Mac duerme.
ORDEN_A1 = "sudo -u starseed -H sh -c 'date +{\\\"t\\\":%%s} > /home/starseed/.starseed/sintesis-canales/mac.json; cd %s && python3 scripts/puente/sintesis_canales_motor.py intercambio'"
RE_PRIVADO = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\w/.=-])\+\d[\d ().-]{8,16}\d")
REL_DISENO = "starseed_memory_root/produccion-audiovisual/sintesis"


def _corto(valor, tope=240):
    limpio = RE_PRIVADO.sub("(dato privado)", str(valor or "").replace(os.path.expanduser("~"), "~"))
    return re.sub(r"\s+", " ", limpio).strip()[:tope]


# ─── Lo que la Mac sabe ───────────────────────────────────────────────────────

def _progreso(raiz, ahora):
    """Tareas movidas en las últimas 26 h, por estado, con su título."""
    corte = (datetime.fromtimestamp(ahora) - timedelta(hours=26)).strftime("%Y-%m-%d %H:%M:%S")
    todo = SC.leer_json(os.path.join(raiz, "starseed_memory_root/olas/progreso.json"), {})
    recientes = {i: x for i, x in todo.items() if isinstance(x, dict) and str(x.get("t") or "").replace("T", " ") >= corte}
    titulos = {}
    for ruta in glob.glob(os.path.join(raiz, "starseed_memory_root/olas/cola-*.json")):
        d = SC.leer_json(ruta, [])
        for t in (d.get("tareas") if isinstance(d, dict) else d) or []:
            if isinstance(t, dict) and t.get("id") in recientes:
                titulos[t["id"]] = _corto(t.get("titulo"), 160)
    grupos = {}
    for i, x in sorted(recientes.items(), key=lambda p: str(p[1].get("t")), reverse=True):
        grupos.setdefault(str(x.get("estado")), []).append(titulos.get(i) or _corto(x.get("titulo") or x.get("nota"), 140))
    return {k: {"cuantas": len(v), "titulos": [t for t in v if t][:14]} for k, v in grupos.items() if k != "sustituida"}


def _flota(raiz, fecha, ramas):
    """Lo que los analistas gratuitos dejaron hoy para esas ramas."""
    salida = []
    for rama in ramas:
        d = SC.leer_json(os.path.join(raiz, "starseed_memory_root/imaginacion/agentes/sintesis-%s-%s.json" % (fecha, rama)), {})
        salida += [{"rama": rama, "titulo": _corto(p.get("titulo"), 140), "detalle": _corto(p.get("cuerpo"), 700)}
                   for p in (d.get("propuestas") or [])[:4] if isinstance(p, dict)]
    return salida


def _contactos():
    import alcance_objetivos as AO
    import contactos_borrador as CB
    casos = [SC.leer_json(p, {}) for p in glob.glob(os.path.expanduser("~/.starseed/contactos/casos/*.json"))]
    return {
        "borradores": [{"para": _corto(b.get("destinatario") or b.get("caso_id"), 80), "estado": b.get("estado"),
                        "asunto": _corto(b.get("asunto"), 120)} for b in CB.todos()][:15],
        "vinculos": [{k: _corto(v.get(k), 120) for k in ("nombre", "estado", "proximo_paso", "actualizado") if v.get(k)}
                     for v in AO.listar_vinculos()][:25],
        "proximos_pasos": [_corto(json.dumps(p, ensure_ascii=False, default=str), 240) for p in AO.proximos_pasos()][:10],
        "resumen": AO.resumen(),
        "casos": [{k: _corto(c.get(k), 120) for k in ("id", "tipo", "estado", "actualizado") if c.get(k)} for c in casos if c][:15]}


def paquetes(ahora=None, raiz=RAIZ, contactos=_contactos):
    """Un paquete por canal. Si una fuente falla, va sin ella."""
    ahora = ahora or time.time()
    fecha = datetime.fromtimestamp(ahora, SC.ZONA).date().isoformat()

    def probar(fn, defecto):
        try:
            return fn()
        except Exception as e:  # noqa: BLE001
            print("[síntesis] sin %s: %s" % (getattr(fn, "__name__", "dato"), type(e).__name__), flush=True)
            return defecto
    pub = SC.leer_json(os.path.expanduser("~/.starseed/produccion/autopublicar-estado.json"), {})
    acciones = SC.leer_json(os.path.join(raiz, "starseed_memory_root/mando/acciones-de-alex.json"), {}).get("acciones") or []
    return {
        "principal": {
            "t": ahora, "tareas_de_las_ultimas_26_horas": probar(lambda: _progreso(raiz, ahora), {}),
            "publicacion": {"fase": pub.get("fase"), "detalle": _corto(pub.get("detalle")), "cambios_sin_publicar": pub.get("pendientes"),
                            "publicado": [h for h in pub.get("historial") or [] if str(h.get("dia")) >= (
                                datetime.fromisoformat(fecha) - timedelta(days=1)).date().isoformat()][-6:]},
            "espera_tu_decision": [{"titulo": _corto(a.get("titulo"), 140), "por_que": _corto(a.get("por_que"), 260)}
                                   for a in acciones if isinstance(a, dict) and a.get("id") != "repos-nuevos"][:12],
            "repos_nuevos": probar(lambda: repos_nuevos.resumen(raiz), {})},
        "audiovisual": {"t": ahora, "analisis_de_los_agentes": _flota(
            raiz, fecha, ("noticias", "referencias", "ideas", "guiones", "youtube"))},
        "contactos": {"t": ahora, **probar(contactos, {})}}


def hilos(raiz=None):
    """RES0101D · Lo último hablado en Principal y General, para que el relevo del A1 siga la conversación."""
    import sincronizador_direccion as SD
    return {canal: [{"de": "Maggasukha" if r.get("rol") == "alex" else _corto(r.get("de"), 40), "texto": _corto(r.get("texto"), 700)}
                    for r in SD._leer_jsonl_canal(SD._archivo_canal_jsonl(canal, raiz=raiz), limite=80)
                    if r.get("texto") and r.get("tipo") in ("mensaje", "respuesta")][-12:] for canal in ("principal", "general")}


# ─── Lo que vuelve ────────────────────────────────────────────────────────────

def publicar_relevo(recado, raiz=None):
    """RES0101D · Lo hablado con el A1 mientras la Mac dormía. Lo pendiente entra como recién escrito y lo atiende su director."""
    import director_chat as DC
    import sincronizador_direccion as SD
    canal, texto, pendiente = recado["canal"], recado["texto"], recado.get("pendiente")
    if canal not in ("principal", "general"):
        return False
    regs = SD._leer_jsonl_canal(SD._archivo_canal_jsonl(canal, raiz=raiz), limite=60)
    escrito = float(((recado["update"].get("message") or recado["update"].get("edited_message") or {}).get("date")) or 0)
    if any(r.get("rol") == "alex" and r.get("canal") == "telegram" and r.get("texto") == DC.tachar(texto)
           and escrito - 5 <= DC._epoch_de(r) / 1000 < recado["t"] for r in regs):
        return True  # la Mac lo leyó justo antes de dormirse: ya está en el hilo y tiene quien lo atienda
    responde_a = None
    if canal == "principal" and pendiente:
        uid = int(recado["update"]["update_id"])
        SD.recoger_maggacortex_telegram({"maggacortex_tg_offset": uid}, {}, get_updates_fn=lambda _o: [recado["update"]], raiz=raiz)
    elif canal == "principal":
        responde_a = DC.publicar(texto, de="alex", rol="alex", tipo="mensaje", canal="telegram", canales=["antigravity"], raiz=raiz)["id"]
    else:
        SD.publicar_en_canal_especializado(canal, texto, de="alex", origen="relevo-a1" if pendiente else "telegram",
                                           enviar_telegram=False, raiz=raiz)
    if canal == "principal":
        DC.publicar(recado["respuesta"], de="relevo-a1", rol="director", tipo="respuesta", canal="telegram", responde_a=responde_a, raiz=raiz)
    else:
        SD.publicar_en_canal_especializado(canal, recado["respuesta"], de="relevo-a1", origen="telegram", enviar_telegram=False, raiz=raiz)
    return True


def publicar(recado, raiz=None, escribir=None, publicar_canal=None):
    """Escribe un recado del motor en el hilo de su canal. Lo elegido o escrito es de la persona; la síntesis, del director."""
    import sincronizador_direccion as SD
    canal, tipo = recado["canal"], recado["tipo"]
    if tipo == "relevo":
        return publicar_relevo(recado, raiz=raiz)
    if canal not in SC.CANALES:
        return False
    escribir = escribir or (lambda c, r: SD._escribir_jsonl_canal(c, r, raiz=raiz))
    publicar_canal = publicar_canal or SD.publicar_en_canal_especializado
    if tipo == "persona":
        escribir(canal, recado["registro"])
        return True
    if tipo == "encargo" and canal == "contactos":
        escribir(canal, {"id": recado["id"], "t": round(time.time(), 3), "de": "alex", "rol": "alex", "tipo": "mensaje",
                         "canal": "telegram", "texto": recado["texto"], "autor": recado["autor"]})
        return True
    r = publicar_canal(canal, recado["texto"], de="alex" if tipo == "encargo" else "sintesis", origen="telegram",
                       enviar_telegram=False, raiz=raiz)
    if tipo == "sintesis" and canal == "audiovisual" and recado.get("cuerpo"):  # la leen los demás agentes de diseño
        ruta = os.path.join(str(raiz or RAIZ), REL_DISENO, recado["fecha"] + ".md")
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(recado["cuerpo"])
    return bool(r.get("ok"))


def dejar_aviso(canal, update, base=None):
    """Un botón u orden del canal Principal (su bot lo lee la Mac): lo atiende el motor en la próxima pasada."""
    SC.escribir_json(SC._ruta("avisos/%s-%s.json" % (canal, update.get("update_id")), base), {"canal": canal, "update": update})


def dejar_orden(canal, texto, base=None):
    SC.escribir_json(SC._ruta("avisos/orden-%d.json" % time.time_ns(), base), {"canal": canal, "texto": texto})


def pasada(base=None, llamar=None, publicar_fn=publicar, paquetes_fn=paquetes, ahora=None, hilos_fn=hilos):
    """Una ida y vuelta. Lo que no se confirma se queda para la siguiente."""
    ahora = ahora or time.time()
    with SC.cerrojo("enlace", base, esperar=False) as mio:
        if not mio:
            return {"ok": True, "ocupado": True}
        ruta_estado = SC._ruta("enlace.json", base)
        estado = SC.leer_json(ruta_estado, {})
        carpeta = SC._ruta("avisos", base)
        nombres = sorted(os.listdir(carpeta)) if os.path.isdir(carpeta) else []
        pendientes = {n: SC.leer_json(os.path.join(carpeta, n), {}) for n in nombres if n.endswith(".json")}
        con_paquetes = ahora - float(estado.get("paquetes") or 0) >= PAQUETES_CADA_S
        entrada = {"confirmados": estado.get("por_confirmar") or [],
                   "avisos": [d for d in pendientes.values() if d.get("update")],
                   "ordenes": [d for d in pendientes.values() if d.get("texto")],
                   "paquetes": paquetes_fn() if con_paquetes else {}, "hilos": hilos_fn()}
        if llamar is None:
            import oracle_nodo as ON

            def llamar(datos):
                rc, salida = ON.ssh(ORDEN_A1 % ON.REPO_A1, entrada=json.dumps(datos, ensure_ascii=False), timeout=150)
                if rc:
                    raise RuntimeError("el A1 no contestó (%s): %s" % (rc, salida.strip()[-160:]))
                return json.loads(next(x for x in reversed(salida.splitlines()) if x.startswith("{")))
        try:
            vuelta = llamar(entrada)
        except Exception as e:  # noqa: BLE001 — la próxima pasada lo repite
            estado["fallo"] = {"t": ahora, "motivo": str(e)[:200] or type(e).__name__}
            SC.escribir_json(ruta_estado, estado)
            return {"ok": False, "motivo": estado["fallo"]["motivo"]}
        for n in pendientes:
            os.unlink(os.path.join(carpeta, n))
        vistos, hechos = list(estado.get("publicados") or []), []
        for recado in vuelta.get("salientes") or []:
            if recado["id"] not in vistos:
                try:
                    if not publicar_fn(recado):
                        continue
                except Exception as e:  # noqa: BLE001
                    print("[síntesis] no publiqué %s: %s" % (recado["id"], e), flush=True)
                    continue
                vistos.append(recado["id"])
            hechos.append(recado["id"])
            SC.escribir_json(ruta_estado, {**estado, "publicados": vistos[-400:]})
        estado.update(publicados=vistos[-400:], por_confirmar=hechos, t=ahora, fallo=None, motor=vuelta.get("estado"))
        if con_paquetes:
            estado["paquetes"] = ahora
        SC.escribir_json(ruta_estado, estado)
        if float((vuelta.get("estado") or {}).get("ciclo") or 0) > ahora - 3600:
            SC.latir(base, ahora)
        return {"ok": True, "publicados": len(hechos), "avisos": len(pendientes)}


_ultimo = 0.0


def lanzar_si_toca(base=None, ahora=None, lanzar=None):
    """Desde el cartero, en cada vuelta: cada tres minutos, o enseguida si hay algo que la persona acaba de pedir."""
    global _ultimo
    ahora = ahora or time.time()
    carpeta = SC._ruta("avisos", base)
    urgente = os.path.isdir(carpeta) and any(n.endswith(".json") for n in os.listdir(carpeta))
    if ahora - _ultimo < (15 if urgente else CADA_S):
        return False
    _ultimo = ahora
    (lanzar or _lanzar)()
    return True


def _lanzar():
    with open("/tmp/starseed-sintesis-canales.log", "a", encoding="utf-8") as log_:
        subprocess.Popen([sys.executable, os.path.abspath(__file__)], cwd=RAIZ, stdout=log_, stderr=subprocess.STDOUT,
                         stdin=subprocess.DEVNULL, start_new_session=True)


def main(argv):
    if "--ver" in argv:
        print(json.dumps(paquetes(), ensure_ascii=False, indent=1))
        return 0
    if len(argv) >= 3 and argv[0] == "--orden":
        dejar_orden(argv[1], " ".join(argv[2:]))
    r = pasada()
    print(time.strftime("%H:%M:%S"), json.dumps(r, ensure_ascii=False), flush=True)
    return 0 if r["ok"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
