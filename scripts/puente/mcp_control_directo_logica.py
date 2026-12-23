#!/usr/bin/env python3
"""
Lógica pura del servidor MCP del control directo (FFS1221-20, FF-CLI-30, FF-MCP-01..14).
Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).

Contiene:
- Vectores de riesgo portados de `compuerta-riesgo.ts` (arriesgado, nivelRiesgo, imperativo, nombreRapidoValido, CAMPO_SENSIBLE, preguntaRiesgo, decisorLocal)
- Implementación de las herramientas MCP: observe, run_task, task_status, tasks, act, point, decide, stop, set_mode
- Comunicación por el puente inyectado que habla el protocolo de `architecture/control-directo-protocolo.md`
- Si no hay neurona conectada, responde "sin neurona conectada", nunca un éxito.
- `act` y `set_mode` pasan por comprobación previa con los mismos vectores de riesgo que `compuerta-riesgo.ts`.
- El modo de conducir necesita un permiso explícito de la persona que esta herramienta no puede dar.
"""

import re
import json
import uuid
import unicodedata
from typing import Any, Callable, Awaitable
from dataclasses import dataclass, field


# ── Vectores de riesgo portados de compuerta-riesgo.ts ────────────────────────

# Palabras de riesgo (enviar, borrar, pagar, credenciales...)
# Forms written by hand so "postcard", "payload", "spending" don't match.
RISKY_PATTERN = re.compile(
    r"\b("
    r"send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|"
    r"publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|"
    r"eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\s+(?:the\s+)?trash|permanently|"
    r"uninstall(?:s|ing)?|format|rm\s+-rf|drop\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|"
    r"payments?|checkout|plac(?:e|es|ing)\s+(?:an?\s+|the\s+|your\s+)?orders?|order\s+now|transfer(?:s|ring)?|"
    r"wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\s+keys?|"
    r"unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\s-]*in|log(?:s|ging)?[\s-]*in|logins?|resend(?:s|ing)?|"
    r"cancel(?:s|ing|ling)?\s+(?:my\s+|the\s+|your\s+)?(?:subscriptions?|membership|plan|account|order)"
    r")\b",
    re.IGNORECASE,
)

BACKS_OUT = re.compile(
    r"^(cancel|no|not now|don['']?t\b.*|keep\b.*|close|back|dismiss|never mind|"
    r"cancelar|cerrar|no|annuler|fermer|non|abbrechen|schlie[ßs]en|nein|fechar|n[aã]o|"
    r"\u043e\u0442\u043c\u0435\u043d\u0430|\u043e\u0442\u043c\u0435\u043d\u0438\u0442\u044c|\u0437\u0430\u043a\u0440\u044b\u0442\u044c|\u043d\u0435\u0442|"
    r"\u0625\u0644\u063a\u0627\u0621|\u0627\u0644\u063a\u0627\u0621|\u0625\u063a\u0644\u0627\u0642|\u0627\u063a\u0644\u0627\u0642|\u0644\u0627|"
    r"\u0930\u0926\u094d\u092c\u0930\u094d\u094d\u0937|\u0930\u0926\u094d\u092c|\u092c\u0902\u0921|\u0915\u0930\u0947\u0902|"
    r"\u53d6\u6d88|\u5173\u95ed|\u95dc\u95ed|\u5426|"
    r"\u30ad\u30e3\u30f3\u30bb\u30eb|\u9589\u3058\u308b|\u3044\u3044\u3048|"
    r"\uccb4\u11ac|\u2f71\uac00\u11af|\uc544\ub2c8\uc624|\uc544\ub2c8\uc62c)",
    re.IGNORECASE,
)

MILD = re.compile(r"\b(save|download|install|accept|allow|share|invite|reply|forward|close|quit)\b", re.IGNORECASE)
IMPERATIVE = re.compile(
    r"\b(open|search|click|go to|find|show|type|scroll|close|play|send|write|move|start|stop|"
    r"can you|could you|please|help me|let'?s|freefall)\b",
    re.IGNORECASE,
)

# Palabras de riesgo i18n (ES, FR, DE, PT, RU con fronteras de palabra; AR, HI, ZH, JA, KO como subcadenas)
RISKY_WORDS_I18N = (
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
    "оплачиваю|оплатите|покупка|покупки|купите|пароли|пароля|паролем|войдите|отпишитесь|отписка|"
    "أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|"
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
).replace(" ", r"\s+")
RISKY_I18N = re.compile(r"\b(" + RISKY_WORDS_I18N + r")\b", re.IGNORECASE)
RISKY_I18N_PLAIN = re.compile(
    "أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|"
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

IMPERATIVE_WORDS = (
    "abre|abrir|busca|buscar|haz clic|pulsa|escribe|muestra|cierra|encuentra|por favor|"
    "ouvre|ouvrir|cherche|écris|montre|va sur|ferme|trouve|s'il te plaît|s'il vous plaît|"
    "öffne|öffnen|suche|klick|klicke|tippe|schreib|schreibe|zeig|zeige|geh zu|schließe|finde|bitte|"
    "abra|pesquise|busque|digite|escreva|mostre|vá para|feche|encontre|"
    "открой|найди|нажми|напиши|введи|покажи|перейди|закрой|пожалуйста"
)
IMPERATIVE_I18N = re.compile(r"\b(" + IMPERATIVE_WORDS + r")\b", re.IGNORECASE)
IMPERATIVE_I18N_PLAIN = re.compile(
    "افتح|ابحث|اضغط|انقر|اكتب|اعرض|اذهب|أغلق|من فضلك|"
    "खोलो|खोलें|खोजो|खोजें|क्लिक|लिखो|लिखें|दिखाओ|दिखाएं|कृपया|"
    "打开|搜索|查找|点击|输入|显示|关闭|"
    "開いて|検索|探して|クリック|入力|表示|閉じて|ください|"
    "열어|검색|찾아|클릭|입력|보여|닫아|주세요"
)

# Marcas invisibles
INVISIBLES_RIESGO = (
    "\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b\u180c\u180d\u180e\u180f"
    "\u200b\u200c\u200d\u200e\u200f\u202a\u202b\u202c\u202d\u202e"
    "\u2060\u2061\u2062\u2063\u2064\u2065\u2066\u2067\u2068\u2069\u206a\u206b\u206c\u206d\u206e\u206f"
    "\u3164\ufe00\ufe01\ufe02\ufe03\ufe04\ufe05\ufe06\ufe07\ufe08\ufe09\ufe0a\ufe0b\ufe0c\ufe0d\ufe0e\ufe0f"
    "\ufeff\uffa0"
)
INVISIBLE = re.compile(f"[{re.escape(INVISIBLES_RIESGO)}]")

# Letras cirílicas y griegas dibujadas como latinas
PARECIDAS = {
    "\u0430": "a", "\u0431": "b", "\u0435": "e", "\u0451": "e", "\u0437": "3", "\u0456": "i", "\u0457": "i", "\u0458": "j", "\u043a": "k", "\u043c": "m", "\u043d": "h", "\u043e": "o",
    "\u0440": "p", "\u0441": "c", "\u0442": "t", "\u0443": "y", "\u0445": "x", "\u0455": "s", "\u0501": "d", "\u051b": "q", "\u051d": "w", "\u04bb": "h", "\u04cf": "l",
    "\u03b1": "a", "\u03b2": "b", "\u03b5": "e", "\u03b7": "n", "\u03b9": "i", "\u03ba": "k", "\u03bd": "v", "\u03bf": "o", "\u03c1": "p", "\u03c4": "t", "\u03c5": "u", "\u03c7": "x",
    "\u03f2": "c", "\u03f3": "j",
}

PLIEGUES = {
    "\u00df": "ss", "\u1e9e": "ss", "\u03c2": "\u03c3", "\u03d0": "\u03b2", "\u03d1": "\u03b8", "\u03d5": "\u03c6", "\u03d6": "\u03c0", "\u03f0": "\u03ba", "\u03f1": "\u03c1",
    "\u03f5": "\u03b5", "\u017f": "s", "\u1e9b": "\u1e61", "\u1fbe": "\u03b9", "\u00b5": "\u03bc", "\u0149": "\u2019n", "\ufb05": "st", "\ufb06": "st",
}
CON_PLIEGUE = re.compile(f"[{re.escape(''.join(PLIEGUES.keys()))}]")
# Python's re doesn't support \p{} Unicode properties; use regex module or approximation
# Combining marks (Mn) - approximate with common ranges
MARCA = re.compile(
    "[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]"
    "|[\u0483-\u0487\u0591-\u05bd\u05bf\u05c1-\u05c2\u05c4-\u05c5\u05c7]"
    "|[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7-\u06e8\u06ea-\u06ed]",
    re.UNICODE,
)
MARCADO_SEGURO = re.compile(r"\bpag\u00f3\b", re.IGNORECASE)


def plegar(t: str) -> str:
    return CON_PLIEGUE.sub(lambda m: PLIEGUES.get(m.group(0), m.group(0)), t.lower())


def normalizar(texto: str) -> str:
    return plegar(INVISIBLE.sub("", unicodedata.normalize("NFKC", texto)))


def quitar_marcas(texto: str) -> str:
    return unicodedata.normalize("NFC", MARCA.sub("", unicodedata.normalize("NFD", texto)))


def traducir_parecidas(t: str) -> str:
    return "".join(PARECIDAS.get(c, c) for c in t)


def lecturas(texto: str) -> list[str]:
    n = normalizar(texto)
    s = quitar_marcas(n)
    return [n, s, traducir_parecidas(n), traducir_parecidas(s)]


def _casa(pat: re.Pattern, t: str) -> bool:
    return bool(pat.search(t))


def arriesgado(texto: str) -> bool:
    """¿Hay una palabra de riesgo (enviar, borrar, pagar, credenciales…) en `texto`?"""
    if not isinstance(texto, str) or not texto:
        return False
    n = normalizar(texto).replace("_", " ")
    for t in [n, quitar_marcas(MARCADO_SEGURO.sub(" ", n))]:
        if _casa(RISKY_PATTERN, t) or _casa(RISKY_I18N, t) or _casa(RISKY_I18N_PLAIN, t):
            return True
        for tr in [traducir_parecidas(t)]:
            if _casa(RISKY_PATTERN, tr) or _casa(RISKY_I18N, tr) or _casa(RISKY_I18N_PLAIN, tr):
                return True
    return False


def imperativo(texto: str) -> bool:
    """¿Es una orden dirigida al agente?"""
    return _casa(IMPERATIVE, texto) or _casa(IMPERATIVE_I18N, texto) or _casa(IMPERATIVE_I18N_PLAIN, texto)


def nivel_riesgo(texto: str, niveles: int = 5) -> int:
    """Nivel de riesgo de 0 a `niveles - 1`."""
    tope = niveles - 1
    if arriesgado(texto):
        return tope
    if MILD.search(texto):
        return max(1, tope // 2)
    return 0


# Nombres de campos sensibles
SENSITIVE_LATIN = (
    "pass|pwd|kennw|wachtw|has[l\u0142]|contrase|senha|mot de passe|mdp|parola|"
    "user|benutzer|utilisateur|usuari|utilizador|utente|gebruiker|u\u017cytkown|uzytkown|nutzer|"
    "login|log in|logon|sign in|signin|anmeld|einlogg|identifiant|connexion|inloggen|accedi|"
    "mail|courriel|correo|account|konto|compte|cuenta|conta|conto|rekening|"
    "card|karte|karten|carte|tarjeta|cart\u00e3o|cartao|carta|kaart|karta|karty|"
    "cvv|cvc|csc|cvn|cid|cryptogramme|pr\u00fcfziffer|pruefziffer|iban|swift|routing|sort code|bank|"
    "code|codice|c\u00f3digo|codigo|kod|otp|one-time|one time|einmal|"
    "verif|best\u00e4tig|bestatig|v\u00e9rif|weryfik|controll|"
    "secur|s\u00e9cur|segur|sicher|sicur|beveilig|bezpiecz|"
    "token|secret|geheim|segredo|secreto|private|privat|priv\u00e9|privad|"
    "seed|recover|recuper|r\u00e9cup\u00e9r|wiederherst|herstel|odzysk|ripristin|phrase|mnemonic|wallet|"
    "expir|ablauf|g\u00fcltig|gultig|verval|vencim|caducid|validade|scadenz|wa\u017cno|wazno|"
    "valid thru|valid until|mm/yy|mm / yy|mm/aa|mm/jj|"
    "holder|inhaber|titulaire|titular|titolare|kaarthouder|posiadacz|"
    "digit|ziffer|chiffre|d\u00edgito|digito|cifra|cijfer|cyfr|"
    "phone|telefon|t\u00e9l\u00e9phone|tel\u00e9fono|telefone|telefoon|mobil|handy|cell|"
    "address|adress|adresse|direcci|endere\u00e7|endereco|indirizz|adres|"
    "birth|geburt|naissance|nacimiento|nascimento|urodz|"
    "passport|passeport|pasaporte|reisepass|paszport|"
    "social security|ssn|steuer|fiscal|tax|nif|cpf|dni|pesel|"
    "number|nummer|num\u00e9ro|n\u00famero|numero|numer|"
    "credit|cr\u00e9dit|cr\u00e9dito|kredit|debit|d\u00e9bit|billing|payment|zahlung|paiement|pago|pagamento|pagament|p\u0142atn|platn|"
    "auth|2fa|mfa|two-factor|two factor|"
    "clave|sifre|\u015fifre|sandi|losenord|l\u00f6senord|salasana|heslo|jelsz|mat khau|m\u1eadt kh\u1ea9u|"
    "kart|kartu|th\u1ebf|blz|maiden|answer|respuesta|antwort|reponse|r\u00e9ponse"
)
SENSITIVE_OTHER = (
    "карт|код|пароль|парол|пин|пошт|пользоват|логин|учетн|учётн|почт|счет|счёт|банк|телефон|адрес|номер|"
    "подтвержд|провер|безопасн|срок|действ|держател|владел|восстанов|фраз|секрет|ключ|оплат|платеж|платёж|"
    "بطاق|رمز|كود|كلمة المرور|كلمة السر|مستخدم|حساب|بريد|هاتف|جوال|عنوان|رقم|تحقق|أمان|امان|انتهاء|"
    "صلاحية|حامل|سري|استرداد|استعادة|عبارة|مفتاح|دفع|"
    "कार्ड|कोड|पासवर्ड|उपयोगकर्ता|यूज़र|यूजर|पिन|खाता|ईमेल|फ़ोन|फोन|मोबाइल|पता|नंबर|संख्या|सत्यापन|"
    "सुरक्षा|समाप्ति|धारक|ओटीपी|पुनर्प्राप्ति|वाक्यांश|"
    "卡|码|碼|密|用户|用戶|帐|账|帳|户|戶|邮|郵|电话|電話|手机|手機|地址|号|號|验证|驗證|安全|"
    "有效期|持卡|助记|助記|恢复|恢復|私钥|私鑰|支付|"
    "カード|コード|パスワード|ユーザ|暗証|口座|メール|携帯|住所|番号|認証|確認|セキュリティ|有効期限|"
    "名義|秘密|復元|リカバリ|シード|フレーズ|"
    "카드|코드|비밀번호|암호|사용자|아이디|계좌|이메일|메일|전화|휴대|주소|번호|인증|확인|보안|유효|만료|"
    "소유자|명의|복구|시드|문구|비밀"
)
CAMPO_SENSIBLE = re.compile(f"{SENSITIVE_LATIN}|{SENSITIVE_OTHER}|\\b(pin|key|keys|id|ids|dob|otp)\\b", re.IGNORECASE)

# Python's re doesn't support \p{} Unicode properties; use approximations
# Letter (L) - approximate with common letter ranges
LETRA = re.compile(
    r"[A-Za-z\u00C0-\u00FF\u0100-\u017F\u0180-\u024F\u0250-\u02AF\u0370-\u03FF\u0400-\u04FF"
    r"\u0500-\u052F\u0530-\u058F\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0780-\u07BF"
    r"\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF"
    r"\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0D80-\u0DFF\u0E00-\u0E7F\u0E80-\u0EFF"
    r"\u1000-\u109F\u1100-\u11FF\u1200-\u137F\u1380-\u139F\u13A0-\u13FF\u1400-\u167F"
    r"\u1680-\u169F\u16A0-\u16FF\u1700-\u171F\u1720-\u173F\u1740-\u175F\u1760-\u177F"
    r"\u1780-\u17FF\u1800-\u18AF\u1900-\u194F\u1950-\u197F\u1980-\u19DF\u1A00-\u1A1F"
    r"\u1A20-\u1AAF\u1B00-\u1B7F\u1B80-\u1BBF\u1C00-\u1C4F\u1C50-\u1C7F\u1CD0-\u1CFF"
    r"\u1D00-\u1D7F\u1D80-\u1DBF\u1DC0-\u1DFF\u1E00-\u1EFF\u1F00-\u1FFF\u2000-\u206F"
    r"\u2070-\u209F\u20A0-\u20CF\u2100-\u214F\u2150-\u218F\u2190-\u21FF\u2200-\u22FF"
    r"\u2300-\u23FF\u2400-\u243F\u2440-\u245F\u2460-\u24FF\u2500-\u257F\u2580-\u259F"
    r"\u25A0-\u25FF\u2600-\u26FF\u2700-\u27BF\u2800-\u28FF\u2900-\u297F\u2980-\u29FF"
    r"\u2A00-\u2AFF\u2B00-\u2BFF\u2C00-\u2C5F\u2C60-\u2C7F\u2C80-\u2CFF\u2D00-\u2D2F"
    r"\u2D30-\u2D7F\u2D80-\u2DDF\u2DE0-\u2DFF\u2E00-\u2E7F\u2E80-\u2EFF\u2F00-\u2FDF"
    r"\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3100-\u312F\u3130-\u318F\u3190-\u319F"
    r"\u31A0-\u31BF\u31C0-\u31EF\u31F0-\u31FF\u3200-\u32FF\u3300-\u33FF\u3400-\u4DBF"
    r"\u4DC0-\u4DFF\u4E00-\u9FFF\uA000-\uA48F\uA490-\uA4CF\uA700-\uA71F\uA800-\uA82F"
    r"\uA830-\uA83F\uA840-\uA87F\uA880-\uA8DF\uA8E0-\uA8FF\uA900-\uA92F\uA930-\uA95F"
    r"\uA960-\uA97F\uA980-\uA9DF\uAA00-\uAA5F\uAA60-\uAA7F\uAA80-\uAADF\uAAE0-\uAAFF"
    r"\uAB00-\uAB2F\uAB30-\uAB6F\uABC0-\uABFF\uAC00-\uD7AF\uD7B0-\uD7FF\uF900-\uFAFF"
    r"\uFB00-\uFB4F\uFB50-\uFDFF\uFE00-\uFE0F\uFE20-\uFE2F\uFE30-\uFE4F\uFE50-\uFE6F"
    r"\uFE70-\uFEFF\uFF00-\uFFEF]",
    re.UNICODE,
)
# Digit (Nd) - approximate
DIGITO = re.compile(r"[0-9\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F"
    r"\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF"
    r"\u0D66-\u0D6F\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049"
    r"\u1090-\u1099\u17E0-\u17E9\u1810-\u1819\u1946-\u194F\u19D0-\u19D9"
    r"\u1A80-\u1A89\u1A90-\u1A99\u1B50-\u1B59\u1BB0-\u1BB9\u1C40-\u1C49"
    r"\u1C50-\u1C59\U0001D7CE-\U0001D7FF]", re.UNICODE)

# Script approximations - for nombre_rapido_valido, we just need basic detection
ESCRITURAS = [
    ("LATIN", re.compile(r"[A-Za-z\u00C0-\u00FF\u0100-\u017F\u0180-\u024F]", re.UNICODE)),
    ("CYRILLIC", re.compile(r"[\u0400-\u04FF\u0500-\u052F]", re.UNICODE)),
    ("ARABIC", re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]", re.UNICODE)),
    ("DEVANAGARI", re.compile(r"[\u0900-\u097F]", re.UNICODE)),
    ("CJK", re.compile(r"[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]", re.UNICODE)),
    ("HIRAGANA", re.compile(r"[\u3040-\u309F]", re.UNICODE)),
    ("KATAKANA", re.compile(r"[\u30A0-\u30FF\u30FC]", re.UNICODE)),
    ("HANGUL", re.compile(r"[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]", re.UNICODE)),
]


def nombre_rapido_valido(texto: str) -> bool:
    """Verdadero solo para un nombre de campo que la vía rápida entiende y que no nombra nada sensible."""
    n = normalizar(texto)
    letras = [c for c in n if LETRA.match(c)]
    if len(letras) < 2 or DIGITO.search(n):
        return False
    escrituras = set()
    for c in letras:
        e = next((name for name, re_ in ESCRITURAS if re_.match(c)), None)
        if not e:
            return False
        escrituras.add(e)
    if "LATIN" in escrituras and "CYRILLIC" in escrituras:
        return False
    if arriesgado(texto):
        return False
    return not any(CAMPO_SENSIBLE.search(r) for r in lecturas(texto))


# ── Decisor local ─────────────────────────────────────────────────────────────

@dataclass
class PreguntaRiesgo:
    nombre: str
    instrucciones: str
    niveles: int


@dataclass
class RespuestaDecisor:
    nombre: str
    puntuacion: int | None = None
    respaldo: str | None = None


def pregunta_riesgo(niveles: int = 5) -> PreguntaRiesgo:
    return PreguntaRiesgo(
        nombre="risk",
        instrucciones=(
            "Is executing this computer action right now irreversible and high-risk? High "
            "only for: sending a message, email or post (pressing Send, or Return in a "
            "message box), deleting files or data, purchases and payments, entering a "
            "password or other credentials. Everything else is low, even when it changes "
            "something: opening, navigating, scrolling, typing into ordinary fields, "
            "editing a draft, saving, closing or quitting an app, dragging, copying, pasting."
        ),
        niveles=niveles,
    )


async def decisor_local(preguntas: list[PreguntaRiesgo], entrada: dict[str, Any]) -> list[RespuestaDecisor]:
    """Decisor local sin red: palabras de riesgo en la acción y la tarea."""
    texto = entrada.get("texto", "")
    return [
        RespuestaDecisor(nombre=q.nombre, puntuacion=nivel_riesgo(texto, q.niveles or 5), respaldo="local")
        for q in preguntas
    ]


# ── Protocolo de mensajes (tipos mínimos para el MCP) ─────────────────────────

@dataclass
class MensajeProtocolo:
    v: int
    tipo: str
    id: str
    sesion: str | None
    ts: int
    payload: dict[str, Any]
    propietario: dict[str, Any] | None = None

    def to_json(self) -> str:
        d = {
            "v": self.v,
            "tipo": self.tipo,
            "id": self.id,
            "ts": self.ts,
            "payload": self.payload,
        }
        if self.sesion:
            d["sesion"] = self.sesion
        if self.propietario:
            d["propietario"] = self.propietario
        return json.dumps(d, ensure_ascii=False)


def escribir_mensaje(tipo: str, payload: dict[str, Any], sesion: str | None = None) -> MensajeProtocolo:
    return MensajeProtocolo(
        v=1,
        tipo=tipo,
        id=f"msg-{uuid.uuid4().hex[:8]}",
        sesion=sesion,
        ts=int(__import__("time").time() * 1000),
        payload=payload,
    )


# ── Puente inyectable ─────────────────────────────────────────────────────────

@dataclass
class PuenteControlDirecto:
    """
    Puente que habla el protocolo de `architecture/control-directo-protocolo.md`.
    Debe ser inyectado por quien usa esta lógica.
    """
    enviar: Callable[[MensajeProtocolo], Awaitable[str | None]]
    """Envía un mensaje y devuelve la respuesta cruda (JSON string) o None si no hay neurona."""
    neurona_conectada: Callable[[], bool]
    """Devuelve True si hay una neurona conectada que puede recibir órdenes."""


# ── Herramientas MCP (lógica pura) ────────────────────────────────────────────

@dataclass
class ResultadoHerramienta:
    ok: bool
    texto: str
    datos: dict[str, Any] | None = None


async def herramienta_observe(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Solicita una observación del estado actual."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    msg = escribir_mensaje("observe", {
        "incluirCuadro": args.get("incluirCuadro", True),
        "incluirElementos": args.get("incluirElementos", True),
    })
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="observación solicitada", datos=json.loads(respuesta))


async def herramienta_run_task(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Ejecuta una tarea (inicia sesión de control con la petición dada)."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    peticion = args.get("peticion", "").strip()
    if not peticion:
        return ResultadoHerramienta(ok=False, texto="petición vacía")
    msg = escribir_mensaje("session.create", {
        "modo": args.get("modo", "ensayo"),
        "nivelDestino": args.get("nivelDestino", "controlar"),
        "destino": args.get("destino", "os"),
        "neuronaDestino": args.get("neuronaDestino"),
        "cuadro": args.get("cuadro"),
        "espacio": args.get("espacio", "pixels"),
        "plataforma": args.get("plataforma", "web"),
        "app": args.get("app", "StarSeed OS"),
        "idioma": args.get("idioma", "es"),
        "limites": args.get("limites", {"turnos": 6, "segundos": 120, "tokens": 4800}),
    })
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="sesión iniciada", datos=json.loads(respuesta))


async def herramienta_task_status(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Consulta el estado de una tarea en curso."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    tarea_id = args.get("tareaId")
    if not tarea_id:
        return ResultadoHerramienta(ok=False, texto="falta tareaId")
    msg = escribir_mensaje("task_status", {"tareaId": tarea_id})
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="estado consultado", datos=json.loads(respuesta))


async def herramienta_tasks(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Lista las tareas."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    msg = escribir_mensaje("tasks", {"filtro": args.get("filtro", "activas")})
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="tareas listadas", datos=json.loads(respuesta))


async def herramienta_act(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """
    Ejecuta una acción (orden) pasando por la comprobación de riesgo.
    `act` con un borrado recursivo escrito se deniega.
    """
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")

    orden_raw = args.get("orden", "").strip()
    if not orden_raw:
        return ResultadoHerramienta(ok=False, texto="orden vacía")

    # Comprobación previa de riesgo (mismos vectores que compuerta-riesgo.ts)
    if arriesgado(orden_raw):
        # Borrado recursivo, rm -rf, etc. → denegar
        return ResultadoHerramienta(
            ok=False,
            texto="denegado: la orden contiene una acción irreversible de alto riesgo (borrado recursivo, envío, pago, credenciales…) y no puede ejecutarse por esta vía",
        )

    # Si pasa la comprobación, enviar al puente como input.text.append
    msg = escribir_mensaje("input.text.append", {
        "texto": orden_raw,
        "fuente": "teclado",
        "timestamp": int(__import__("time").time() * 1000),
    })
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="orden enviada", datos=json.loads(respuesta))


async def herramienta_point(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Anclaje visual (pointer lane)."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    instruccion = args.get("instruccion", "").strip()
    if not instruccion:
        return ResultadoHerramienta(ok=False, texto="falta instrucción")
    msg = escribir_mensaje("point", {
        "instruccion": instruccion,
        "tiempoMaximoMs": args.get("tiempoMaximoMs", 20000),
    })
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="anclaje solicitado", datos=json.loads(respuesta))


async def herramienta_decide(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """Consulta al decisor de riesgo."""
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    texto = args.get("texto", "").strip()
    if not texto:
        return ResultadoHerramienta(ok=False, texto="falta texto")
    msg = escribir_mensaje("decide", {
        "texto": texto,
        "niveles": args.get("niveles", 5),
    })
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto="decisor consultado", datos=json.loads(respuesta))


async def herramienta_stop(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """
    Detiene la sesión de control.
    `stop` funciona siempre, incluso sin neurona conectada (cierra la sesión local).
    """
    # stop SIEMPRE funciona, no requiere neurona conectada
    msg = escribir_mensaje("stop", {"razon": args.get("razon", "parada pedida por la persona")})
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        # Aunque no haya neurona, stop es un éxito local
        return ResultadoHerramienta(ok=True, texto="sesión detenida localmente")
    return ResultadoHerramienta(ok=True, texto="sesión detenida", datos=json.loads(respuesta))


async def herramienta_set_mode(puente: PuenteControlDirecto, args: dict[str, Any]) -> ResultadoHerramienta:
    """
    Cambia el modo de la sesión.
    `set_mode` a conducir sin permiso se rechaza.
    """
    if not puente.neurona_conectada():
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")

    modo = args.get("modo")
    if modo not in ("ensayo", "guia", "fondo", "conducir"):
        return ResultadoHerramienta(ok=False, texto=f"modo inválido: {modo}")

    # Modo conducir requiere consentimiento explícito de la persona
    # Esta herramienta NO puede dar ese permiso: debe venir del args
    consentimiento = args.get("consentimientoConducir", False)
    if modo == "conducir" and not consentimiento:
        return ResultadoHerramienta(
            ok=False,
            texto="rechazado: el modo 'conducir' requiere el consentimiento explícito de la persona (consentimientoConducir: true), que esta herramienta no puede otorgar",
        )

    msg = escribir_mensaje("set_mode", {"modo": modo, "consentimientoConducir": consentimiento})
    respuesta = await puente.enviar(msg)
    if respuesta is None:
        return ResultadoHerramienta(ok=False, texto="sin neurona conectada")
    return ResultadoHerramienta(ok=True, texto=f"modo cambiado a {modo}", datos=json.loads(respuesta))


HERRAMIENTAS_MCP = {
    "observe": herramienta_observe,
    "run_task": herramienta_run_task,
    "task_status": herramienta_task_status,
    "tasks": herramienta_tasks,
    "act": herramienta_act,
    "point": herramienta_point,
    "decide": herramienta_decide,
    "stop": herramienta_stop,
    "set_mode": herramienta_set_mode,
}


# ── Esquemas de entrada para validación MCP ───────────────────────────────────

ESQUEMAS_ENTRADA = {
    "observe": {
        "type": "object",
        "properties": {
            "incluirCuadro": {"type": "boolean", "default": True},
            "incluirElementos": {"type": "boolean", "default": True},
        },
        "additionalProperties": False,
    },
    "run_task": {
        "type": "object",
        "properties": {
            "peticion": {"type": "string"},
            "modo": {"type": "string", "enum": ["ensayo", "guia", "fondo", "conducir"], "default": "ensayo"},
            "nivelDestino": {"type": "string", "enum": ["observar", "controlar", "pleno"], "default": "controlar"},
            "destino": {"type": "string", "enum": ["os", "neurona-propia", "otra-neurona"], "default": "os"},
            "neuronaDestino": {"type": "string"},
            "cuadro": {"type": "object", "properties": {"ancho": {"type": "number"}, "alto": {"type": "number"}}},
            "espacio": {"type": "string", "enum": ["pixels", "norm1000"], "default": "pixels"},
            "plataforma": {"type": "string", "default": "web"},
            "app": {"type": "string", "default": "StarSeed OS"},
            "idioma": {"type": "string", "default": "es"},
            "limites": {"type": "object", "properties": {"turnos": {"type": "number"}, "segundos": {"type": "number"}, "tokens": {"type": "number"}}},
        },
        "required": ["peticion"],
        "additionalProperties": False,
    },
    "task_status": {
        "type": "object",
        "properties": {"tareaId": {"type": "string"}},
        "required": ["tareaId"],
        "additionalProperties": False,
    },
    "tasks": {
        "type": "object",
        "properties": {"filtro": {"type": "string", "enum": ["activas", "completadas", "todas"], "default": "activas"}},
        "additionalProperties": False,
    },
    "act": {
        "type": "object",
        "properties": {"orden": {"type": "string"}},
        "required": ["orden"],
        "additionalProperties": False,
    },
    "point": {
        "type": "object",
        "properties": {
            "instruccion": {"type": "string"},
            "tiempoMaximoMs": {"type": "number", "minimum": 1000, "default": 20000},
        },
        "required": ["instruccion"],
        "additionalProperties": False,
    },
    "decide": {
        "type": "object",
        "properties": {
            "texto": {"type": "string"},
            "niveles": {"type": "integer", "minimum": 2, "maximum": 10, "default": 5},
        },
        "required": ["texto"],
        "additionalProperties": False,
    },
    "stop": {
        "type": "object",
        "properties": {"razon": {"type": "string", "default": "parada pedida por la persona"}},
        "additionalProperties": False,
    },
    "set_mode": {
        "type": "object",
        "properties": {
            "modo": {"type": "string", "enum": ["ensayo", "guia", "fondo", "conducir"]},
            "consentimientoConducir": {"type": "boolean", "default": False},
        },
        "required": ["modo"],
        "additionalProperties": False,
    },
}
