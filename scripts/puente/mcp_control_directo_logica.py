"""Lógica pura del servidor MCP del control directo (FFS1221-20): riesgo, esquemas y herramientas.

Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).

Nada se ejecuta aquí: cada herramienta escribe un mensaje de `architecture/control-directo-protocolo.md`
y lo entrega al puente. La compuerta de la neurona decide después; la comprobación de aquí es previa.
Los vectores de riesgo son los de `src/lib/control-directo/compuerta-riesgo.ts` (no hay JSON común): una
prueba compara las listas con ese archivo y falla si se separan.
"""

import math
import re
import time
import unicodedata
import uuid
from dataclasses import dataclass

# ── Vectores de riesgo ────────────────────────────────────────────────────────

RISKY = (
    r"\b(send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|"
    r"publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|"
    r"eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\s+(?:the\s+)?trash|permanently|"
    r"uninstall(?:s|ing)?|format|rm\s+-rf|drop\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|"
    r"payments?|checkout|plac(?:e|es|ing)\s+(?:an?\s+|the\s+|your\s+)?orders?|order\s+now|transfer(?:s|ring)?|"
    r"wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\s+keys?|"
    r"unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\s-]*in|log(?:s|ging)?[\s-]*in|logins?|resend(?:s|ing)?|"
    r"cancel(?:s|ing|ling)?\s+(?:my\s+|the\s+|your\s+)?(?:subscriptions?|membership|plan|account|order))\b"
)
MILD = r"\b(save|download|install|accept|allow|share|invite|reply|forward|close|quit)\b"
# Con fronteras de palabra: es, fr, de, pt, ru.
RISKY_WORDS = (
    "envía|enviar|envia|manda|mandar|borra|borrar|elimina|eliminar|compra|comprar|paga|pagar|publica|publicar|"
    "transfiere|transferir|suprimir|pago|contraseña|iniciar sesión|darse de baja|darme de baja|"
    "cancelar (?:la )?suscripción|realizar pedido|enviando|envío|envíos|eliminando|eliminación|borrando|"
    "pagando|pagos|comprando|contraseñas|suprime|suprimiendo|"
    "envoie|envoyer|supprime|supprimer|efface|effacer|achète|acheter|paie|paye|payer|publie|publier|transfère|"
    "transférer|virement|soumettre|retirer|paiement|mot de passe|se connecter|connexion|se désabonner|"
    "désabonner|se désinscrire|désinscrire|commander|valider la commande|envoyez|envoyant|envoi|supprimez|"
    "supprimant|suppression|payez|payant|paiements|achetez|achat|effacez|publiez|soumettez|mots de passe|"
    "connectez-vous|désabonnez-vous|"
    "sende|senden|schick|schicke|schicken|lösche|löschen|kaufe|kaufen|bezahle|bezahlen|zahle|zahlen|"
    "veröffentliche|veröffentlichen|überweise|überweisen|absenden|abschicken|einreichen|entfernen|"
    "zahlung|passwort|kennwort|anmelden|einloggen|abbestellen|bestellen|zahlungspflichtig bestellen|"
    "sendet|versenden|versende|verschicken|löscht|löschung|kauft|kauf|bezahlung|zahlungen|passwörter|"
    "kennwörter|entferne|anmeldung|"
    "envie|apague|apagar|exclua|excluir|compre|pague|publique|transfira|senha|pagamento|"
    "finalizar compra|cancelar inscrição|enviando|envio|excluindo|exclusão|apagando|pagando|pagamentos|"
    "comprando|senhas|remover|removendo|"
    "отправь|отправить|удали|удалить|купи|купить|оплати|оплатить|опубликуй|опубликовать|переведи|перевести|"
    "отправка|удаление|стереть|оплата|пароль|войти|вход|отписаться|заказать|оформить заказ|"
    "отправки|отправляю|отправлять|отправляет|отправьте|удаления|удаляю|удалять|удаляет|удалите|оплаты|"
    "оплачиваю|оплатите|покупка|покупки|купите|пароли|пароля|паролем|войдите|отпишитесь|отписка"
)
# Como subcadenas: ar, hi, zh, ja, ko.
RISKY_PLAIN = (
    "أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|ارسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|"
    "تحويل الأموال|تحويل الاموال|تحويل المبلغ|تحويل مالي|"
    "كلمة المرور|كلمات المرور|كلمة السر|تسجيل الدخول|إلغاء الاشتراك|الغاء الاشتراك|يرسل|ترسل|"
    "भेज|हटा|मिटा|डिलीट|खरीद|भुगतान|सबमिट|जमा करें|पासवर्ड|"
    "लॉग इन|लॉगिन|साइन इन|सदस्यता रद्द|अनसब्सक्राइब|ऑर्डर करें|"
    "发送|删除|购买|付款|支付|发布|转账|提交|登录|登入|密码|退订|取消订阅|下单|移除|清空回收站|清空废纸篓|"
    "發送|刪除|購買|轉帳|密碼|取消訂閱|"
    "送信|送って|削除|購入|支払|投稿|送金|提出|ログイン|サインイン|パスワード|配信停止|購読解除|登録解除|"
    "注文する|注文を確定|注文確定|消去|"
    "보내|전송|삭제|구매|결제|게시|송금|제출|로그인|비밀번호|암호(?!화)|구독 취소|구독취소|수신 거부|수신거부|"
    "주문하|주문 확정|지우기|제거|탈퇴|보냈|보낼|삭제하|구입|송신"
)
_RIESGO = [re.compile(RISKY, re.I), re.compile(rf"\b({RISKY_WORDS})\b", re.I), re.compile(RISKY_PLAIN)]
_LEVE = re.compile(MILD, re.I)
_PARECIDAS = str.maketrans("авеёзіїјкмнорстухѕԁԛԝһӏαβεηικνορτυχϲϳ", "abee3iijkmhopctyxsdqwhlabenikvoptuxcj")
# Órdenes que se deniegan sin preguntar (lo imprescindible de DENY_TEXT, `compuerta-patrones.ts`).
_DENEGAR = [
    (re.compile(r"rm\s+-[a-z]*(?:r[a-z]*f|f[a-z]*r)|\brm\s+(?:[^;|&\r\n]*?\s)?-(?:-recursive\b|[a-z]*r)"
                r"|\bfind\b[^\r\n]*\s-delete\b|\b(?:del|erase|rd|rmdir)\b[^\r\n]*\s/s\b"
                r"|\bremove-item\b[^\r\n]*\s-r", re.I), "borrado recursivo"),
    (re.compile(r"\bmkfs\b|\bdd\s+if=|\bdiskutil\s+erase|\bdiskpart\b|\bformat(?:\.com|\.exe)?\s+[a-z]:"
                r"|\bvssadmin(?:\.exe)?\s+delete\b", re.I), "borrado de discos o copias"),
    (re.compile(r"\bsudo\b|\bcsrutil\s+disable|:\(\)\s*\{", re.I), "orden de sistema peligrosa"),
    (re.compile(r"\b(?:curl|wget)\b[^\r\n]*\|\s*(?:\S*/)?(?:(?:ba|z|da|k|fi)?sh|python[\d.]*|perl|ruby|node"
                r"|osascript)\b", re.I), "descarga que se ejecuta sola"),
]


def normalizar(texto: str) -> str:
    """El texto como lo lee una persona: compatibilidad y mayúsculas plegadas, sin caracteres invisibles."""
    plano = unicodedata.normalize("NFKC", texto)
    return "".join(c for c in plano if not _invisible(c)).casefold()


def _invisible(c: str) -> bool:
    n = ord(c)
    return (unicodedata.category(c) == "Cf" or n in (0x34F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x3164, 0xFFA0)
            or 0x180B <= n <= 0x180F or 0xFE00 <= n <= 0xFE0F)


def _lecturas(texto: str) -> list[str]:
    n = normalizar(texto)
    # «pagó» (pagado) no es «pago»: fuera de la copia sin marcas.
    partes = unicodedata.normalize("NFD", re.sub(r"\bpagó\b", " ", n))
    sin_marcas = unicodedata.normalize("NFC", "".join(c for c in partes if unicodedata.category(c) != "Mn"))
    return [t for base in (n, sin_marcas) for t in (base, base.translate(_PARECIDAS))]


def nivel_riesgo(texto: str, niveles: int = 5) -> int:
    """De 0 a `niveles - 1`: el tope si hay una palabra de riesgo, la mitad si es leve."""
    for t in _lecturas(texto):
        if any(r.search(t.replace("_", " ")) for r in _RIESGO):
            return niveles - 1
    return max(1, (niveles - 1) // 2) if _LEVE.search(texto) else 0


def motivo_denegacion(texto: str) -> str | None:
    """Por qué no se entrega la orden, o None. Lee también lo escapado: `r\\m`, `"-rf"`, `\\nrm`, `${IFS}`."""
    for t in _lecturas(texto):
        abierto = re.sub(r"\$\{?ifs\}?|\\[nrt]", " ", t)
        for lectura in (t, abierto, re.sub(r"[\"'`^\\]", "", t), re.sub(r"[\"'`^\\]", "", abierto)):
            for patron, motivo in _DENEGAR:
                if patron.search(lectura):
                    return motivo
    return None


# ── Esquemas de entrada ───────────────────────────────────────────────────────

MODOS = ("ensayo", "guia", "fondo", "conducir")
_SESION = {"type": "string", "description": "Sesión que devolvió run_task.", "minLength": 1, "maxLength": 200}


def _campo(tipo: str, descripcion: str, **extra) -> dict:
    return {"type": tipo, "description": descripcion, **extra}


def _herramienta(nombre: str, descripcion: str, campos: dict | None = None, requeridos: tuple = ()) -> dict:
    esquema = {"type": "object", "properties": campos or {}, "required": list(requeridos), "additionalProperties": False}
    return {"name": nombre, "description": descripcion, "inputSchema": esquema}


HERRAMIENTAS = [
    _herramienta("observe", "Estado actual de la neurona: app, foco y tamaño del cuadro. No trae la imagen.",
                 {"sesion": _SESION}),
    _herramienta("run_task", "Abre una sesión en la neurona y le entrega una petición en lenguaje natural.", {
        "peticion": _campo("string", "Lo que se pide.", minLength=1, maxLength=4000),
        "modo": _campo("string", "Por defecto, ensayo. Para conducir, set_mode.", enum=list(MODOS[:3])),
        "destino": _campo("string", "Por defecto, os.", enum=["os", "neurona-propia", "otra-neurona"]),
        "neuronaDestino": _campo("string", "Id de la neurona, si no es esta.", minLength=1, maxLength=200),
    }, ("peticion",)),
    _herramienta("task_status", "Estado de una tarea; sin tareaId, la que esté en curso.",
                 {"tareaId": _campo("string", "Id de la tarea.", minLength=1, maxLength=200), "sesion": _SESION}),
    _herramienta("tasks", "Lista de tareas.",
                 {"filtro": _campo("string", "Cuáles.", enum=["activas", "completadas", "todas"])}),
    _herramienta("act", "Entrega UNA orden de la gramática (p. ej. «click 100 200»). Pasa por la compuerta.", {
        "orden": _campo("string", "Una sola línea.", minLength=1, maxLength=4000), "sesion": _SESION}, ("orden",)),
    _herramienta("point", "Señala sin pulsar: con instruccion, o con x e y.", {
        "instruccion": _campo("string", "Qué señalar.", minLength=1, maxLength=200),
        "x": _campo("number", "Horizontal.", minimum=0), "y": _campo("number", "Vertical.", minimum=0),
        "sesion": _SESION}),
    _herramienta("decide", "Pregunta al decisor de riesgo de la neurona.", {
        "texto": _campo("string", "Acción que se valora.", minLength=1, maxLength=4000),
        "niveles": _campo("integer", "Por defecto, 5.", minimum=2, maximum=10)}, ("texto",)),
    _herramienta("stop", "Para la sesión en curso. Funciona siempre y no espera a las demás órdenes.",
                 {"razon": _campo("string", "Por qué se para.", maxLength=200), "sesion": _SESION}),
    _herramienta("set_mode", "Cambia el modo. Conducir solo si la persona ya dio su permiso en la neurona.",
                 {"modo": _campo("string", "Modo nuevo.", enum=list(MODOS)), "sesion": _SESION}, ("modo",)),
]
ESQUEMAS = {h["name"]: h["inputSchema"] for h in HERRAMIENTAS}
_TIPOS = {"string": str, "integer": int, "number": (int, float)}


def error_de_entrada(nombre: str, args: object) -> str | None:
    """El primer fallo de los argumentos frente al esquema, o None. `stop` nunca se rechaza por esto."""
    if nombre == "stop":
        return None
    if not isinstance(args, dict):
        return "los argumentos deben ser un objeto"
    esquema = ESQUEMAS[nombre]
    for clave in esquema["required"]:
        if clave not in args:
            return f"falta {clave}"
    for clave, valor in args.items():
        campo = esquema["properties"].get(clave)
        if campo is None:
            return f"campo no permitido: {str(clave)[:60]}"
        if isinstance(valor, bool) or not isinstance(valor, _TIPOS[campo["type"]]):
            return f"{clave} debe ser {campo['type']}"
        if isinstance(valor, float) and not math.isfinite(valor):
            return f"{clave} debe ser un número finito"
        if "enum" in campo and valor not in campo["enum"]:
            return f"{clave} debe ser uno de: {', '.join(campo['enum'])}"
        medida, minimo, maximo = (len(valor.strip()), "minLength", "maxLength") if isinstance(valor, str) else (
            valor, "minimum", "maximum")
        if medida < campo.get(minimo, medida) or medida > campo.get(maximo, medida):
            return f"{clave} está fuera de los límites"
    if nombre == "point" and set(args) - {"sesion"} not in ({"instruccion"}, {"x", "y"}):
        return "point necesita instruccion, o bien x e y"
    if nombre == "act" and len(args["orden"].strip().splitlines()) != 1:
        return "orden debe ser una sola línea"
    return None


# ── Puente y herramientas ─────────────────────────────────────────────────────

SIN_NEURONA = "sin neurona conectada"


class SinNeurona:
    """El puente cuando no hay ninguno. Un puente real cumple estos tres métodos."""

    def conectada(self) -> bool:
        return False

    def pedir(self, mensaje: dict, corte) -> dict | None:
        """Entrega el mensaje y devuelve la respuesta; None si nadie lo recibió. Debe volver si `corte` se activa."""
        return None

    def permiso_conducir(self) -> str | None:
        """Id del permiso que la persona dio en su neurona, o None."""
        return None


@dataclass(frozen=True)
class Resultado:
    ok: bool
    texto: str
    #: De quién es el fallo: «medio» (conexión), «permiso», «compuerta» o «tarea» (la neurona dijo que no).
    fallo: str | None = None
    datos: dict | None = None


def _mensaje(tipo: str, payload: dict, sesion: str | None) -> dict:
    m = {"v": 1, "tipo": tipo, "id": f"mcp-{uuid.uuid4().hex}", "ts": int(time.time() * 1000), "payload": payload}
    return {**m, "sesion": sesion} if sesion else m


def _leer(mensaje: dict, r: object, espera: str) -> Resultado:
    """Lo que dijo la neurona. Solo es éxito si lo dice ella, con el tipo que toca y para este mensaje."""
    malo = Resultado(False, "la neurona dio una respuesta que no se entiende; no se sabe si se hizo", "medio")
    p = r.get("payload") if isinstance(r, dict) and r.get("v") == 1 else None
    if not isinstance(p, dict):
        return malo
    if r.get("tipo") == "error":
        return Resultado(False, f"la neurona lo rechazó: {p.get('mensaje') or p.get('codigo')}", "tarea", p)
    if r.get("tipo") != espera:
        return malo
    if espera == "client.state":
        return Resultado(True, "estado de la neurona", datos=p)
    if espera == "session.created":
        return Resultado(True, "sesión abierta", datos=p) if isinstance(p.get("sesion"), str) and p["sesion"] else malo
    if espera == "computer.command.results":
        suyo, lista = mensaje["payload"]["ordenes"][0]["id"], p.get("resultados")
        p = next((x for x in lista if isinstance(x, dict) and x.get("id") == suyo), None) if isinstance(lista, list) else None
    elif p.get("respondeA") != mensaje["id"]:
        return malo
    if p is None or not isinstance(p.get("ok"), bool):
        return malo
    if p["ok"]:
        return Resultado(True, "hecho por la neurona", datos=p)
    return Resultado(False, f"la neurona no lo hizo: {p.get('motivo') or p.get('codigo') or 'sin motivo'}", "tarea", p)


def _pedir(puente, corte, tipo: str, payload: dict, sesion: str | None = None, espera: str = "control.result") -> Resultado:
    if corte.is_set():
        return Resultado(False, "detenida antes de entregarla", "tarea")
    mensaje = _mensaje(tipo, payload, sesion)
    try:
        # Parar se intenta siempre, aunque el puente crea que no hay nadie.
        if tipo != "stop" and not puente.conectada():
            return Resultado(False, SIN_NEURONA, "medio")
    except Exception:
        return Resultado(False, SIN_NEURONA, "medio")
    try:
        respuesta = puente.pedir(mensaje, corte)
    except Exception as e:
        return Resultado(False, f"falló la conexión ({type(e).__name__}); no se sabe si se hizo", "medio")
    if respuesta is None:
        return Resultado(False, "detenida; no se sabe si se hizo" if corte.is_set() else SIN_NEURONA, "medio")
    return _leer(mensaje, respuesta, espera)


def _act(puente, corte, args: dict) -> Resultado:
    orden = args["orden"].strip()
    motivo = motivo_denegacion(orden)
    if motivo:
        return Resultado(False, f"denegado por la comprobación previa: {motivo}", "compuerta")
    una = {"id": f"ord-{uuid.uuid4().hex}", "verbo": orden.split()[0].lower(), "args": {}, "raw": orden}
    r = _pedir(puente, corte, "computer.commands", {"ordenes": [una], "turno": 0}, args.get("sesion"), "computer.command.results")
    # Una palabra de riesgo no se deniega aquí: como en el orbe, la neurona pregunta a la persona.
    return Resultado(r.ok, r.texto, r.fallo, {**(r.datos or {}), "riesgoPrevio": nivel_riesgo(orden) / 4})


def _run_task(puente, corte, args: dict) -> Resultado:
    apertura = {"modo": args.get("modo", "ensayo"), "nivelDestino": "controlar", "destino": args.get("destino", "os"),
                "plataforma": "mcp"}
    if "neuronaDestino" in args:
        apertura["neuronaDestino"] = args["neuronaDestino"]
    abierta = _pedir(puente, corte, "session.create", apertura, espera="session.created")
    if not abierta.ok:
        return abierta
    sesion = abierta.datos["sesion"]
    texto = {"texto": args["peticion"].strip(), "fuente": "pegado", "timestamp": int(time.time() * 1000)}
    r = _pedir(puente, corte, "input.text.append", texto, sesion)
    if not r.ok:  # la sesión no se queda abierta sin tarea
        _parar(puente, {"sesion": sesion, "razon": "la petición no llegó a empezar"})
    return Resultado(r.ok, r.texto, r.fallo, {**(r.datos or {}), "sesion": sesion})


def _set_mode(puente, corte, args: dict) -> Resultado:
    payload = {"modo": args["modo"]}
    if args["modo"] == "conducir":
        try:
            permiso = puente.permiso_conducir() if puente.conectada() else None
            conectada = puente.conectada()
        except Exception:
            permiso, conectada = None, False
        if not isinstance(permiso, str) or not permiso.strip():
            falta = "" if conectada else f" ({SIN_NEURONA})"
            return Resultado(False, f"rechazado: conducir necesita el permiso de la persona en su neurona{falta}", "permiso")
        payload["permiso"] = permiso
    return _pedir(puente, corte, "set_mode", payload, args.get("sesion"))


class _SinCorte:
    def is_set(self) -> bool:
        return False


def _parar(puente, args: object) -> Resultado:
    """Entrega la parada con lo que haya: ni argumentos raros ni otra parada la frenan."""
    a = args if isinstance(args, dict) else {}
    razon, sesion = a.get("razon"), a.get("sesion")
    payload = {"razon": razon[:200]} if isinstance(razon, str) and razon else {}
    r = _pedir(puente, _SinCorte(), "stop", payload, sesion if isinstance(sesion, str) else None)
    return r if r.ok else Resultado(False, f"{r.texto}: parada pedida, pero ninguna neurona la confirmó", r.fallo, r.datos)


def ejecutar(nombre: str, args: dict, puente, corte) -> Resultado:
    """Corre una herramienta ya validada con `error_de_entrada`. Con `corte` activo no entrega nada más."""
    if nombre == "stop":
        return _parar(puente, args)
    propias = {"act": _act, "run_task": _run_task, "set_mode": _set_mode}
    if nombre in propias:
        return propias[nombre](puente, corte, args)
    payload = {k: v for k, v in args.items() if k != "sesion"}
    return _pedir(puente, corte, nombre, payload, args.get("sesion"), "client.state" if nombre == "observe" else "control.result")
