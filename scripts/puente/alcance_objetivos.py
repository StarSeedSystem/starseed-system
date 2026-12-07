# -*- coding: utf-8 -*-
"""Almacén PRIVADO del agente de alcance (INV1025J · R1, R5, R8): 700/600 y fuera de `starseed_memory_root`.

CON1206E: listas, vínculos con estados (§3), historial, notas activas, recuerdo,
importación desde alcance_lista / alcance_fichas / peticiones_alcance.
"""
from __future__ import annotations
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import unicodedata
from typing import Any

# ── Constantes de almacenamiento ──────────────────────────────────────
ARCHIVOS = {
    "objetivos": "objetivos.json",
    "registro": "registro.json",
    "supresion": "supresion.json",
    "listas": "listas.json",
    "vinculos": "vinculos.json",
}

# Estados del contrato §3
ESTADOS_CADENA = [
    "descubierto", "investigado", "prospecto", "borrador", "aprobado",
    "enviado", "respondio", "en conversacion", "colabora"
]
ESTADOS_LATERALES = ["en pausa", "no interesa", "baja"]
TODOS_ESTADOS = ESTADOS_CADENA + ESTADOS_LATERALES

# Transiciones válidas: estado_origen -> set(estado_destino)
TRANSICIONES_VALIDAS: dict[str, set[str]] = {
    "descubierto": {"investigado", "en pausa", "no interesa", "baja"},
    "investigado": {"prospecto", "en pausa", "no interesa", "baja"},
    "prospecto": {"borrador", "en pausa", "no interesa", "baja"},
    "borrador": {"aprobado", "en pausa", "no interesa", "baja"},
    "aprobado": {"enviado", "en pausa", "no interesa", "baja"},
    "enviado": {"respondio", "en pausa", "no interesa", "baja"},
    "respondio": {"en conversacion", "en pausa", "no interesa", "baja"},
    "en conversacion": {"colabora", "en pausa", "no interesa", "baja"},
    "colabora": {"en pausa", "no interesa", "baja"},
    "en pausa": set(),
    "no interesa": set(),
    "baja": set(),
}

# Reglas de contacto (INV1025J)
TOPE_DIARIO, DIAS_RECORDATORIO, DIAS_RECHAZO, DIAS_NO = 5, 14, 90, 180
MENSAJES = {"mensaje", "envio", "enviado", "inicial"}
RECORDATORIOS = {"recordatorio", "seguimiento"}
RECHAZOS = {"rechazo", "rechazo_alex", "rechazado"}
NEGATIVAS = {"no", "no_destinatario", "respuesta_no", "baja"}

# Datos sensibles prohibidos (R1, R8)
CAMPOS_PROHIBIDOS = (
    "salud", "enfermedad", "diagnostic", "discapac", "medic", "religio", "creen",
    "espiritual", "iglesi", "orientacion", "sexual", "politic", "partido", "voto",
    "ideolog", "convic", "famil", "hij", "pareja", "matrimoni", "domicili",
    "direccion", "ubicacion", "ingreso", "salario", "sueldo", "patrimoni",
    "nomina", "telefon", "movil", "celular"
)
_RE_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


# ── Utilidades ────────────────────────────────────────────────────────

def _plano(texto: str) -> str:
    """Normaliza texto para comparaciones sin acentos."""
    return "".join(
        c for c in unicodedata.normalize("NFD", str(texto).lower())
        if unicodedata.category(c) != "Mn"
    )


def _fecha(valor=None) -> dt.datetime:
    """Convierte a datetime UTC."""
    if isinstance(valor, dt.datetime):
        return valor if valor.tzinfo else valor.replace(tzinfo=dt.timezone.utc)
    if isinstance(valor, dt.date):
        return dt.datetime(valor.year, valor.month, valor.day, tzinfo=dt.timezone.utc)
    if isinstance(valor, (int, float)):
        return dt.datetime.fromtimestamp(valor, dt.timezone.utc)
    try:
        fecha = dt.datetime.fromisoformat(str(valor or "").replace("Z", "+00:00"))
        return fecha if fecha.tzinfo else fecha.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return dt.datetime.now(dt.timezone.utc)


def _modo(ruta: str, modo: int) -> None:
    try:
        os.chmod(ruta, modo)
    except OSError:
        pass


def _volcar(ruta: str, datos: Any) -> None:
    with open(os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    _modo(ruta, 0o600)


# ── Rutas y preparación ───────────────────────────────────────────────

def ruta_almacen(home=None) -> str:
    """Ruta del almacén privado (~/.starseed/alcance/)."""
    raiz = os.path.abspath(os.path.expanduser(home or "~"))
    if "starseed_memory_root" in raiz.replace("\\", "/"):
        raise ValueError("el almacén de alcance no puede vivir bajo starseed_memory_root")
    return os.path.join(raiz, ".starseed", "alcance")


def preparar_almacen(home=None) -> str:
    """Crea carpeta 700 y archivos 600 vacíos si no existen."""
    carpeta = ruta_almacen(home)
    os.makedirs(carpeta, mode=0o700, exist_ok=True)
    _modo(carpeta, 0o700)
    for nombre, archivo in ARCHIVOS.items():
        ruta = os.path.join(carpeta, archivo)
        if not os.path.exists(ruta):
            _volcar(ruta, {} if nombre in ("listas", "registro", "vinculos") else [])
        _modo(ruta, 0o600)
    return carpeta


def leer(nombre: str, home=None, defecto=None) -> Any:
    """Lee un archivo del almacén."""
    preparar_almacen(home)
    try:
        return json.load(open(os.path.join(ruta_almacen(home), ARCHIVOS[nombre]), encoding="utf-8"))
    except (OSError, ValueError):
        if defecto is not None:
            return defecto
        if nombre in ("listas", "registro", "vinculos"):
            return {}
        return []


def escribir(nombre: str, datos: Any, home=None) -> str:
    """Escribe un archivo del almacén atómicamente con permisos 600."""
    preparar_almacen(home)
    ruta = os.path.join(ruta_almacen(home), ARCHIVOS[nombre])
    tmp = f"{ruta}.tmp-{os.getpid()}"
    _volcar(tmp, datos)
    os.replace(tmp, ruta)
    _modo(ruta, 0o600)
    return ruta


# ── Validación de objetivos (INV1025J) ────────────────────────────────

def _sensible(dato: Any, canal: bool = False) -> bool:
    if isinstance(dato, dict):
        return any(_sensible(k) or _sensible(v, canal or k == "canal_contacto") for k, v in dato.items())
    if isinstance(dato, (list, tuple)):
        return any(_sensible(v, canal) for v in dato)
    if not isinstance(dato, str):
        return False
    texto = _plano(dato)
    telefono = bool(re.search(r"(?<![\w/:.-])\+?\d(?:[\s().-]?\d){8,}(?![\w])", dato)) and not bool(re.search(r"\d{4}-\d{2}-\d{2}", dato))
    postal = bool(re.search(r"\b(calle|avenida|avda|paseo|plaza|carrera|carretera)\b\s+[\w\s]*\d", dato, re.I))
    return any(p in texto for p in CAMPOS_PROHIBIDOS) or telefono or postal or (bool(_RE_EMAIL.search(dato)) and not canal)


def validar_objetivo(objetivo: dict, ahora=None) -> dict:
    if not isinstance(objetivo, dict) or _sensible(objetivo):
        raise ValueError("objetivo inválido o con datos sensibles")
    tipo, categoria = str(objetivo.get("tipo") or "").lower(), str(objetivo.get("categoria") or "").lower()
    nivel = str(objetivo.get("nivel") or "alto").lower()
    if tipo not in {"persona", "proyecto", "organizacion"} or categoria not in {"activista", "desarrollador", "influencer", "proyecto-afin", "fundacion", "otro"} or nivel not in ("alto", "medio", "bajo"):
        raise ValueError("tipo, categoría o nivel no válidos")
    try:
        afinidad = int(objetivo.get("afinidad") or 0)
    except (TypeError, ValueError):
        raise ValueError("afinidad no numérica")
    if not 0 <= afinidad <= 300:
        raise ValueError("afinidad fuera de 0..300")
    urls = objetivo.get("urls_oficiales") or []
    if not isinstance(urls, list) or any(not str(u).startswith("https://") for u in urls):
        raise ValueError("urls_oficiales debe ser una lista https")
    canal = objetivo.get("canal_contacto")
    if canal is not None:
        if not isinstance(canal, dict):
            raise ValueError("canal_contacto inválido")
        valor, fuente = str(canal.get("valor") or "").strip(), str(canal.get("fuente_url") or "")
        if not canal.get("medio") or not valor or not fuente.startswith("https://"):
            raise ValueError("canal sin medio, valor o fuente_url pública")
        if _RE_EMAIL.search(valor) and not _RE_EMAIL.fullmatch(valor):
            raise ValueError("correo inválido")
    oid = str(objetivo.get("id") or ("obj-" + secrets.token_hex(6)))
    if not re.fullmatch(r"obj-[A-Za-z0-9_-]+", oid):
        raise ValueError("id opaco inválido")
    salida = json.loads(json.dumps(objetivo))
    salida.update({"id": oid, "nivel": nivel, "afinidad": afinidad, "estado": objetivo.get("estado") or "nuevo"})
    salida.setdefault("urls_oficiales", [])
    salida.setdefault("fechas", {"creado": _fecha(ahora).isoformat()})
    return salida


# ── Supresión (hash SHA-256) ──────────────────────────────────────────

def huella(valor: str) -> str:
    return hashlib.sha256(_plano(str(valor).strip()).encode("utf-8")).hexdigest()


def suprimir(valor=None, nombre=None, *, correo=None, dominio=None, home=None) -> str:
    texto = str(correo if correo is not None else (("%s|%s" % (dominio or valor or "", nombre)) if nombre is not None else (dominio or valor or ""))).strip()
    if not texto:
        raise ValueError("falta correo o dominio+nombre")
    marca, lista = huella(texto), set(leer("supresion", home) or [])
    if marca not in lista:
        escribir("supresion", sorted(lista | {marca}), home)
    return marca


def esta_suprimido(valor=None, nombre=None, *, correo=None, dominio=None, home=None) -> bool:
    return huella(str(correo if correo is not None else (("%s|%s" % (dominio or valor or "", nombre)) if nombre is not None else (dominio or valor or ""))).strip()) in set(leer("supresion", home) or [])


# ── Reglas de contacto (INV1025J) ─────────────────────────────────────

def _eventos(registro: Any) -> list[tuple[str, dt.datetime]]:
    fuente = (registro.get("eventos") or registro.get("envios") or registro.get("enviados") or registro.get("mensajes") or []) if isinstance(registro, dict) else (registro or [])
    salida = []
    for evento in fuente if isinstance(fuente, list) else []:
        if isinstance(evento, dict):
            tipo = str(evento.get("tipo") or evento.get("evento") or "mensaje").lower()
            salida.append((tipo, _fecha(evento.get("fecha") or evento.get("cuando") or evento.get("en"))))
        else:
            salida.append(("mensaje", _fecha(evento)))
    return [(tipo, fecha) for tipo, fecha in salida if fecha]


def puede_contactar(objetivo: dict, registro: Any, ahora=None, tope_diario: int = TOPE_DIARIO, automatico: bool = True) -> bool:
    obj, ahora_dt, eventos = validar_objetivo(objetivo, ahora), _fecha(ahora), _eventos(registro)
    if automatico and obj["nivel"] == "alto":
        return False
    if obj.get("suprimido") or (isinstance(registro, dict) and registro.get("suprimido")):
        return False
    canal = str((obj.get("canal_contacto") or {}).get("valor") or "")
    hashes = set(registro.get("supresion") or registro.get("hashes") or registro.get("suprimidos") or registro.get("lista_supresion") or []) if isinstance(registro, dict) else set()
    if canal and hashes and huella(canal) in hashes:
        return False
    for tipo, fecha in eventos:
        if tipo in RECHAZOS and (ahora_dt - fecha).days < DIAS_RECHAZO:
            return False
        if tipo in NEGATIVAS and (ahora_dt - fecha).days < DIAS_NO:
            return False
    enviados = sum(1 for tipo, fecha in eventos if fecha.date() == ahora_dt.date() and tipo in MENSAJES | RECORDATORIOS)
    if isinstance(registro, dict):
        enviados = max(enviados, int(registro.get("envios_hoy") or registro.get("enviados_hoy") or registro.get("mensajes_hoy") or 0))
        tope_diario = int(registro.get("tope_diario") or tope_diario)
    if enviados >= int(tope_diario):
        return False
    mensajes = [fecha for tipo, fecha in eventos if tipo in MENSAJES]
    if any(tipo in RECORDATORIOS for tipo, _ in eventos) or len(mensajes) > 1:
        return False
    return not mensajes or (ahora_dt - max(mensajes)).days >= DIAS_RECORDATORIO


# ── Listas (CON1206E) ─────────────────────────────────────────────────

def crear_lista(id_lista: str, nombre: str, home=None) -> dict:
    """Crea o actualiza una lista con nombre."""
    listas = leer("listas", home, {})
    ahora = _fecha().isoformat()
    listas[id_lista] = {
        "id": id_lista,
        "nombre": nombre,
        "creada": listas.get(id_lista, {}).get("creada", ahora),
        "actualizada": ahora,
    }
    escribir("listas", listas, home)
    return listas[id_lista]


def listar_listas(home=None) -> list[dict]:
    """Devuelve todas las listas."""
    listas = leer("listas", home, {})
    return sorted(listas.values(), key=lambda x: x["id"])


# ── Vínculos (CON1206E) ───────────────────────────────────────────────

def _generar_id() -> str:
    return f"vin-{secrets.token_hex(6)}"


def _cargar_vinculos(home=None) -> dict[str, dict]:
    datos = leer("vinculos", home, {})
    return datos


def _guardar_vinculos(vinculos: dict, home=None) -> None:
    escribir("vinculos", vinculos, home)


def _clave_lista(lista: str) -> str:
    return _plano(lista).replace(" ", "_")


def crear_vinculo(
    *,
    id: str | None = None,
    lista: str,
    nombre: str,
    enlace: str,
    estado: str = "descubierto",
    home=None,
    **extra
) -> dict:
    """Crea un nuevo vínculo en una lista."""
    if estado not in TODOS_ESTADOS:
        raise ValueError(f"Estado inválido: {estado}")
    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    lista_vinculos = vinculos.setdefault(clave_lista, {})

    vid = id or _generar_id()
    if vid in lista_vinculos:
        raise ValueError(f"ID duplicado en lista '{lista}': {vid}")

    ahora = _fecha().isoformat()
    vinculo = {
        "id": vid,
        "lista": lista,
        "nombre": nombre,
        "enlace": enlace,
        "estado": estado,
        "fecha_creacion": ahora,
        "historial": [{
            "estado": estado,
            "fecha": ahora,
            "quien": "sistema",
            "motivo": "creación",
        }],
        "notas_activas": [],
        "recuerdo": {
            "mensajes_enviados": [],
            "mensajes_recibidos": [],
            "resono": [],
            "temas_evitar": [],
        },
    }
    vinculo.update(extra)
    lista_vinculos[vid] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


def obtener_vinculo(id_vinculo: str, lista: str, home=None) -> dict:
    """Obtiene un vínculo por ID y lista."""
    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    lista_vinculos = vinculos.get(clave_lista, {})
    if id_vinculo not in lista_vinculos:
        raise KeyError(f"Vínculo '{id_vinculo}' no encontrado en lista '{lista}'")
    return lista_vinculos[id_vinculo]


def listar_vinculos(lista: str | None = None, home=None) -> list[dict]:
    """Lista todos los vínculos, opcionalmente filtrados por lista."""
    vinculos = _cargar_vinculos(home)
    resultado = []
    if lista:
        clave_lista = _clave_lista(lista)
        lista_vinculos = vinculos.get(clave_lista, {})
        resultado.extend(lista_vinculos.values())
    else:
        for lista_vinculos in vinculos.values():
            resultado.extend(lista_vinculos.values())
    return sorted(resultado, key=lambda v: v["fecha_creacion"])


# ── Validación de transiciones ────────────────────────────────────────

def es_transicion_valida(origen: str, destino: str, *, estado_anterior: str | None = None) -> bool:
    """Verifica si la transición de estado es válida según §3."""
    if origen not in TODOS_ESTADOS or destino not in TODOS_ESTADOS:
        return False
    if origen == destino:
        return False
    # Estados terminales no tienen salida
    if origen in ("baja", "no interesa"):
        return False
    # Desde "en pausa" se puede volver al estado_anterior o avanzar
    if origen == "en pausa":
        if estado_anterior and destino == estado_anterior:
            return True
        if estado_anterior and estado_anterior in ESTADOS_CADENA:
            idx = ESTADOS_CADENA.index(estado_anterior)
            if idx + 1 < len(ESTADOS_CADENA) and destino == ESTADOS_CADENA[idx + 1]:
                return True
        return False
    # Transiciones normales
    return destino in TRANSICIONES_VALIDAS.get(origen, set())


def mover_estado(
    id: str,
    lista: str,
    nuevo_estado: str,
    quien: str,
    motivo: str,
    home=None,
    ahora=None,
) -> dict:
    """Cambia el estado de un vínculo con transición válida."""
    if nuevo_estado not in TODOS_ESTADOS:
        raise ValueError(f"Estado inválido: {nuevo_estado}")

    vinculo = obtener_vinculo(id, lista, home)
    estado_actual = vinculo["estado"]

    # Determinar estado_anterior para "en pausa"
    estado_anterior = None
    if nuevo_estado == "en pausa":
        for h in reversed(vinculo["historial"]):
            if h["estado"] != "en pausa":
                estado_anterior = h["estado"]
                break

    if not es_transicion_valida(estado_actual, nuevo_estado, estado_anterior=estado_anterior):
        raise ValueError(f"Transición inválida: {estado_actual} -> {nuevo_estado}")

    ahora_iso = _fecha(ahora).isoformat()
    vinculo["estado"] = nuevo_estado
    vinculo["historial"].append({
        "estado": nuevo_estado,
        "fecha": ahora_iso,
        "quien": quien,
        "motivo": motivo,
    })

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


def forzar_estado(
    id: str,
    lista: str,
    nuevo_estado: str,
    quien: str,
    motivo: str,
    home=None,
    ahora=None,
) -> dict:
    """Fuerza un cambio de estado SIN validar transiciones (para importación y tests)."""
    if nuevo_estado not in TODOS_ESTADOS:
        raise ValueError(f"Estado inválido: {nuevo_estado}")

    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(ahora).isoformat()
    vinculo["estado"] = nuevo_estado
    vinculo["historial"].append({
        "estado": nuevo_estado,
        "fecha": ahora_iso,
        "quien": quien,
        "motivo": motivo,
    })

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


# ── Notas activas ─────────────────────────────────────────────────────

def anotar(
    id: str,
    lista: str,
    texto: str,
    autor: str,
    proximo_paso: str = "",
    fecha=None,
    home=None,
) -> dict:
    """Añade una nota activa al vínculo."""
    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(fecha).isoformat()
    nota = {
        "texto": texto,
        "autor": autor,
        "proximo_paso": proximo_paso,
        "fecha": ahora_iso,
    }
    vinculo["notas_activas"].append(nota)

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


# ── Recuerdo (memoria de la relación) ────────────────────────────────

def agregar_mensaje_enviado(
    id: str,
    lista: str,
    texto: str,
    canal: str,
    fecha=None,
    home=None,
) -> dict:
    """Registra un mensaje enviado en el recuerdo."""
    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(fecha).isoformat()
    mensaje = {
        "texto": texto,
        "canal": canal,
        "fecha": ahora_iso,
    }
    vinculo["recuerdo"]["mensajes_enviados"].append(mensaje)

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


def agregar_mensaje_recibido(
    id: str,
    lista: str,
    texto: str,
    canal: str,
    fecha=None,
    home=None,
) -> dict:
    """Registra un mensaje recibido en el recuerdo."""
    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(fecha).isoformat()
    mensaje = {
        "texto": texto,
        "canal": canal,
        "fecha": ahora_iso,
    }
    vinculo["recuerdo"]["mensajes_recibidos"].append(mensaje)

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


def agregar_resono(
    id: str,
    lista: str,
    tema: str,
    cita: str = "",
    fecha=None,
    home=None,
) -> dict:
    """Registra qué resonó en el recuerdo."""
    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(fecha).isoformat()
    item = {
        "tema": tema,
        "cita": cita,
        "fecha": ahora_iso,
    }
    vinculo["recuerdo"]["resono"].append(item)

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


def agregar_tema_evitar(
    id: str,
    lista: str,
    tema: str,
    motivo: str = "",
    fecha=None,
    home=None,
) -> dict:
    """Registra un tema a evitar en el recuerdo."""
    vinculo = obtener_vinculo(id, lista, home)
    ahora_iso = _fecha(fecha).isoformat()
    item = {
        "tema": tema,
        "motivo": motivo,
        "fecha": ahora_iso,
    }
    vinculo["recuerdo"]["temas_evitar"].append(item)

    vinculos = _cargar_vinculos(home)
    clave_lista = _clave_lista(lista)
    vinculos[clave_lista][id] = vinculo
    _guardar_vinculos(vinculos, home)
    return vinculo


# ── Consultas ─────────────────────────────────────────────────────────

def proximos_pasos(ahora=None, home=None) -> list[dict]:
    """Devuelve notas activas cuyo próximo paso vence (<= ahora), con info del vínculo."""
    ahora_dt = _fecha(ahora)
    vinculos = _cargar_vinculos(home)
    resultado = []

    for clave_lista, lista_vinculos in vinculos.items():
        for vinculo in lista_vinculos.values():
            for nota in vinculo.get("notas_activas", []):
                proximo = nota.get("proximo_paso")
                if not proximo:
                    continue
                fecha_str = nota.get("fecha")
                if not fecha_str:
                    continue
                try:
                    fecha_nota = _fecha(fecha_str)
                    if fecha_nota <= ahora_dt:
                        resultado.append({
                            "vinculo_id": vinculo["id"],
                            "lista": vinculo["lista"],
                            "nombre": vinculo["nombre"],
                            "proximo_paso": proximo,
                            "fecha_nota": fecha_nota.isoformat(),
                            "texto_nota": nota["texto"],
                            "autor": nota["autor"],
                        })
                except ValueError:
                    continue

    resultado.sort(key=lambda x: x["fecha_nota"])
    return resultado


def no_repetir(id_vinculo: str, lista: str, home=None) -> bool:
    """True si ya se escribió y no respondió, o está en baja/no interesa."""
    try:
        vinculo = obtener_vinculo(id_vinculo, lista, home)
    except KeyError:
        return False

    estado = vinculo["estado"]

    # Estados terminales bloqueantes
    if estado in ("baja", "no interesa"):
        return True

    # Enviado sin respuesta recibida
    if estado == "enviado":
        mensajes_recibidos = vinculo["recuerdo"].get("mensajes_recibidos", [])
        return len(mensajes_recibidos) == 0

    # Estados de conversación activa: no bloquear
    if estado in ("respondio", "en conversacion", "colabora"):
        return False

    # Estados tempranos: no bloquear
    return False


def resumen(home=None) -> dict:
    """Resumen sin datos personales: conteos por estado y por lista."""
    vinculos = _cargar_vinculos(home)
    total = 0
    por_estado: dict[str, int] = {}
    por_lista: dict[str, int] = {}

    for clave_lista, lista_vinculos in vinculos.items():
        listas = leer("listas", home, {})
        nombre_lista = listas.get(clave_lista, {}).get("nombre", clave_lista)

        for vinculo in lista_vinculos.values():
            total += 1
            estado = vinculo["estado"]
            por_estado[estado] = por_estado.get(estado, 0) + 1
            por_lista[nombre_lista] = por_lista.get(nombre_lista, 0) + 1

    return {
        "total": total,
        "por_estado": por_estado,
        "por_lista": por_lista,
    }


# ── Importación desde fuentes existentes ──────────────────────────────

MAPEO_ESTADOS_LISTA = {
    "propuesto": "prospecto",
    "aprobado": "aprobado",
    "enviado": "enviado",
    "respondio": "respondio",
    "no contactar": "no interesa",
    "identidad por confirmar": "prospecto",
}

MAPEO_ESTADOS_PETICIONES = {
    "investigando": "investigado",
    "aprobado": "aprobado",
    "enviado": "enviado",
    "rechazado": "no interesa",
}


def _mapear_estado_lista(estado_lista: str) -> str:
    return MAPEO_ESTADOS_LISTA.get(estado_lista.lower(), "prospecto")


def _mapear_estado_peticion(estado_peticion: str, aprobado: bool, enviado: bool) -> str:
    if enviado:
        return "enviado"
    if aprobado:
        return "aprobado"
    return MAPEO_ESTADOS_PETICIONES.get(estado_peticion.lower(), "investigado")


def _extraer_nombre_desde_enlace(enlace: str) -> str:
    nombre = re.sub(r"^https?://", "", enlace)
    nombre = re.sub(r"^www\.", "", nombre)
    nombre = nombre.rstrip("/")
    partes = nombre.split("/")
    return partes[0] if partes else nombre


def importar_desde_alcance_lista(contactos: list[dict], home=None) -> dict[str, int]:
    """Importa contactos de alcance_lista como vínculos en lista 'contactos_importados'."""
    crear_lista("contactos_importados", "Contactos importados (alcance_lista)", home)

    stats = {"creados": 0, "actualizados": 0}
    for c in contactos:
        obj_id = c.get("obj_id") or _extraer_nombre_desde_enlace(c.get("enlace", ""))
        obj_id = re.sub(r"[^a-zA-Z0-9_-]", "-", obj_id)

        estado_seguimiento = _mapear_estado_lista(c.get("estado", "propuesto"))

        try:
            existente = obtener_vinculo(obj_id, "contactos_importados", home)
            idx_actual = TODOS_ESTADOS.index(existente["estado"]) if existente["estado"] in TODOS_ESTADOS else 0
            idx_nuevo = TODOS_ESTADOS.index(estado_seguimiento) if estado_seguimiento in TODOS_ESTADOS else 0
            if idx_nuevo > idx_actual:
                forzar_estado(obj_id, "contactos_importados", estado_seguimiento,
                            "importacion", f"actualizado desde alcance_lista ({c.get('estado')})", home=home)
                stats["actualizados"] += 1
        except KeyError:
            crear_vinculo(
                id=obj_id,
                lista="contactos_importados",
                nombre=c.get("nombre_publico") or _extraer_nombre_desde_enlace(c.get("enlace", "")),
                enlace=c.get("enlace", ""),
                estado=estado_seguimiento,
                home=home,
            )
            stats["creados"] += 1
    return stats


def importar_desde_alcance_fichas(fichas: list[dict], home=None) -> dict[str, int]:
    """Importa fichas de alcance_fichas como vínculos en estado 'investigado'."""
    crear_lista("contactos_importados", "Contactos importados (alcance_lista)", home)

    stats = {"creados": 0, "actualizados": 0}
    for f in fichas:
        obj_id = f.get("obj_id") or _extraer_nombre_desde_enlace(
            f.get("canal_oficial", {}).get("valor", "") if isinstance(f.get("canal_oficial"), dict) else ""
        )
        obj_id = re.sub(r"[^a-zA-Z0-9_-]", "-", obj_id)
        if not obj_id or obj_id == "vin-":
            obj_id = f"obj-{secrets.token_hex(6)}"

        try:
            existente = obtener_vinculo(obj_id, "contactos_importados", home)
            idx_actual = TODOS_ESTADOS.index(existente["estado"]) if existente["estado"] in TODOS_ESTADOS else 0
            idx_nuevo = TODOS_ESTADOS.index("investigado")
            if idx_nuevo > idx_actual:
                forzar_estado(obj_id, "contactos_importados", "investigado",
                            "importacion", "actualizado desde ficha de alcance_fichas", home=home)
                stats["actualizados"] += 1
        except KeyError:
            crear_vinculo(
                id=obj_id,
                lista="contactos_importados",
                nombre=f.get("nombre_publico", "Sin nombre"),
                enlace=f.get("canal_oficial", {}).get("valor", "") if isinstance(f.get("canal_oficial"), dict) else "",
                estado="investigado",
                home=home,
            )
            stats["creados"] += 1
    return stats


def importar_desde_peticiones_alcance(peticiones: list[dict], home=None) -> dict[str, int]:
    """Importa peticiones de peticiones_alcance como vínculos según su estado."""
    crear_lista("contactos_importados", "Contactos importados (alcance_lista)", home)

    stats = {"creados": 0, "actualizados": 0}
    for p in peticiones:
        hash_id = p.get("hash_id", "")
        if not hash_id:
            continue

        estado_seguimiento = _mapear_estado_peticion(
            p.get("estado", "investigando"),
            p.get("aprobado", False),
            p.get("enviado", False),
        )

        try:
            existente = obtener_vinculo(hash_id, "contactos_importados", home)
            idx_actual = TODOS_ESTADOS.index(existente["estado"]) if existente["estado"] in TODOS_ESTADOS else 0
            idx_nuevo = TODOS_ESTADOS.index(estado_seguimiento) if estado_seguimiento in TODOS_ESTADOS else 0
            if idx_nuevo > idx_actual:
                forzar_estado(hash_id, "contactos_importados", estado_seguimiento,
                            "importacion", f"actualizado desde peticiones_alcance ({p.get('estado')})", home=home)
                stats["actualizados"] += 1
        except KeyError:
            crear_vinculo(
                id=hash_id,
                lista="contactos_importados",
                nombre=p.get("destinatario", "Sin nombre"),
                enlace=p.get("canal_url", ""),
                estado=estado_seguimiento,
                home=home,
            )
            stats["creados"] += 1
    return stats


# ── CLI ───────────────────────────────────────────────────────────────

def main(argv: list[str] | None = None) -> int:
    import sys
    argv = argv or sys.argv[1:]

    if not argv or argv[0] in ("-h", "--help", "help"):
        print("Uso: alcance_objetivos.py <orden> [args...]")
        print("Órdenes: resumen, proximos-pasos, no-repetir <id> <lista>")
        return 0

    orden = argv[0]

    if orden == "resumen":
        print(json.dumps(resumen(), ensure_ascii=False, indent=2))
        return 0

    if orden == "proximos-pasos":
        print(json.dumps(proximos_pasos(), ensure_ascii=False, indent=2))
        return 0

    if orden == "no-repetir" and len(argv) >= 3:
        resultado = no_repetir(argv[1], argv[2])
        print(json.dumps({"no_repetir": resultado}, ensure_ascii=False))
        return 0

    print(f"Orden desconocida: {orden}")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())