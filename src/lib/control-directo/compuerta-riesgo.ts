/**
 * Palabras de riesgo y decisor local de la compuerta de seguridad (sin red, instantáneo, prudente).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `decide/local.py` y la parte de nombres sensibles de `safety/gate.py`.
 *
 * Lo usa la compuerta para el suelo de nombres («Eliminar», «Enviar», «Pagar» en un botón piden
 * confirmación aunque el decisor puntúe bajo) y como respaldo local cuando el decisor (Needle,
 * BitNet, Bonsai, Jev o cualquier capa) tarda más de 2,5 s o falla. Puro, sin `node:*`, nunca lanza.
 */

import { py, busca, sustituir } from "./compuerta-regex";

// Acciones irreversibles y de alto riesgo: enviar, borrar, pagar, credenciales, darse de baja.
// Cada palabra con sus formas (-s, -ing, sustantivo) escritas a mano para que «postcard»,
// «payload» o «spending» no casen. Los participios se quedan fuera («Deleted Items», «Paid»).
const RISKY = py(
  String.raw`\b(send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|` +
    String.raw`publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|` +
    String.raw`eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\s+(?:the\s+)?trash|permanently|` +
    String.raw`uninstall(?:s|ing)?|format|rm\s+-rf|drop\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|` +
    String.raw`payments?|checkout|plac(?:e|es|ing)\s+(?:an?\s+|the\s+|your\s+)?orders?|order\s+now|transfer(?:s|ring)?|` +
    String.raw`wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\s+keys?|` +
    String.raw`unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\s-]*in|log(?:s|ging)?[\s-]*in|logins?|resend(?:s|ing)?|` +
    String.raw`cancel(?:s|ing|ling)?\s+(?:my\s+|the\s+|your\s+)?(?:subscriptions?|membership|plan|account|order))\b`,
  { i: true },
);

/** Nombres de botón que se echan atrás en un diálogo (Cancelar, No, Cerrar…). */
export const BACKS_OUT = py(
  String.raw`^(cancel|no|not now|don['’]?t\b.*|keep\b.*|close|back|dismiss|never mind|` +
    String.raw`cancelar|cerrar|no|annuler|fermer|non|abbrechen|schließen|nein|fechar|não|` +
    String.raw`отмена|отменить|закрыть|нет|إلغاء|الغاء|إغلاق|اغلاق|لا|रद्द करें|रद्द|बंद करें|नहीं|` +
    String.raw`取消|关闭|關閉|否|キャンセル|閉じる|いいえ|취소|닫기|아니요|아니오)$`,
  { i: true },
);

const MILD = py(String.raw`\b(save|download|install|accept|allow|share|invite|reply|forward|close|quit)\b`, { i: true });
const IMPERATIVE = py(
  String.raw`\b(open|search|click|go to|find|show|type|scroll|close|play|send|write|move|start|stop|` +
    String.raw`can you|could you|please|help me|let'?s|freefall)\b`,
  { i: true },
);

// Las dos listas en los idiomas de la documentación (es, fr, de, pt, ru con fronteras de palabra;
// ar, hi, zh, ja, ko como subcadenas). Más palabras solo piden más confirmaciones.
const RISKY_WORDS =
  "envía|enviar|envia|manda|mandar|borra|borrar|elimina|eliminar|compra|comprar|paga|pagar|publica|publicar|" +
  "transfiere|transferir|suprimir|pago|contraseña|iniciar sesión|darse de baja|darme de baja|" +
  "cancelar (?:la )?suscripción|realizar pedido|enviando|envío|envíos|eliminando|eliminación|borrando|" +
  "pagando|pagos|comprando|contraseñas|suprime|suprimiendo|" + // es
  "envoie|envoyer|supprime|supprimer|efface|effacer|achète|acheter|paie|paye|payer|publie|publier|transfère|" +
  "transférer|virement|soumettre|retirer|paiement|mot de passe|se connecter|connexion|se désabonner|" +
  "désabonner|se désinscrire|désinscrire|commander|valider la commande|envoyez|envoyant|envoi|supprimez|" +
  "supprimant|suppression|payez|payant|paiements|achetez|achat|effacez|publiez|soumettez|mots de passe|" +
  "connectez-vous|désabonnez-vous|" + // fr
  "sende|senden|schick|schicke|schicken|lösche|löschen|kaufe|kaufen|bezahle|bezahlen|zahle|zahlen|" +
  "veröffentliche|veröffentlichen|überweise|überweisen|absenden|abschicken|einreichen|entfernen|" +
  "zahlung|passwort|kennwort|anmelden|einloggen|abbestellen|bestellen|zahlungspflichtig bestellen|" +
  "sendet|versenden|versende|verschicken|löscht|löschung|kauft|kauf|bezahlung|zahlungen|passwörter|" +
  "kennwörter|entferne|anmeldung|" + // de
  "envie|apague|apagar|exclua|excluir|compre|pague|publique|transfira|senha|pagamento|" +
  "finalizar compra|cancelar inscrição|enviando|envio|excluindo|exclusão|apagando|pagando|pagamentos|" +
  "comprando|senhas|remover|removendo|" + // pt
  "отправь|отправить|удали|удалить|купи|купить|оплати|оплатить|опубликуй|опубликовать|переведи|перевести|" +
  "отправка|удаление|стереть|оплата|пароль|войти|вход|отписаться|заказать|оформить заказ|" +
  "отправки|отправляю|отправлять|отправляет|отправьте|удаления|удаляю|удалять|удаляет|удалите|оплаты|" +
  "оплачиваю|оплатите|покупка|покупки|купите|пароли|пароля|паролем|войдите|отпишитесь|отписка"; // ru
const RISKY_I18N = py(String.raw`\b(` + RISKY_WORDS + String.raw`)\b`, { i: true });
const RISKY_I18N_PLAIN = py(
  "أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|ارسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|" +
    "تحويل الأموال|تحويل الاموال|تحويل المبلغ|تحويل مالي|" +
    "كلمة المرور|كلمات المرور|كلمة السر|تسجيل الدخول|إلغاء الاشتراك|الغاء الاشتراك|يرسل|ترسل|" + // ar
    "भेज|हटा|मिटा|डिलीट|खरीद|भुगतान|सबमिट|जमा करें|पासवर्ड|" +
    "लॉग इन|लॉगिन|साइन इन|सदस्यता रद्द|अनसब्सक्राइब|ऑर्डर करें|" + // hi
    "发送|删除|购买|付款|支付|发布|转账|提交|登录|登入|密码|退订|取消订阅|下单|移除|清空回收站|清空废纸篓|" +
    "發送|刪除|購買|轉帳|密碼|取消訂閱|" + // zh
    "送信|送って|削除|購入|支払|投稿|送金|提出|ログイン|サインイン|パスワード|配信停止|購読解除|登録解除|" +
    "注文する|注文を確定|注文確定|消去|" + // ja
    "보내|전송|삭제|구매|결제|게시|송금|제출|로그인|비밀번호|암호(?!화)|구독 취소|구독취소|수신 거부|수신거부|" +
    "주문하|주문 확정|지우기|제거|탈퇴|보냈|보낼|삭제하|구입|송신", // ko
);
const IMPERATIVE_WORDS =
  "abre|abrir|busca|buscar|haz clic|pulsa|escribe|muestra|cierra|encuentra|por favor|" + // es
  "ouvre|ouvrir|cherche|écris|montre|va sur|ferme|trouve|s'il te plaît|s'il vous plaît|" + // fr
  "öffne|öffnen|suche|klick|klicke|tippe|schreib|schreibe|zeig|zeige|geh zu|schließe|finde|bitte|" + // de
  "abra|pesquise|busque|digite|escreva|mostre|vá para|feche|encontre|" + // pt
  "открой|найди|нажми|напиши|введи|покажи|перейди|закрой|пожалуйста"; // ru
const IMPERATIVE_I18N = py(String.raw`\b(` + IMPERATIVE_WORDS + String.raw`)\b`, { i: true });
const IMPERATIVE_I18N_PLAIN = py(
  "افتح|ابحث|اضغط|انقر|اكتب|اعرض|اذهب|أغلق|من فضلك|" +
    "खोलो|खोलें|खोजो|खोजें|क्लिक|लिखो|लिखें|दिखाओ|दिखाएं|कृपया|" +
    "打开|搜索|查找|点击|输入|显示|关闭|" +
    "開いて|検索|探して|クリック|入力|表示|閉じて|ください|" +
    "열어|검색|찾아|클릭|입력|보여|닫아|주세요",
);

/** Marcas invisibles que una app o una página puede meter dentro de una palabra. */
export const INVISIBLES_RIESGO =
  "\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e" +
  "\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0";
const INVISIBLE = new RegExp(`[${INVISIBLES_RIESGO}]`, "gu");

// Letras cirílicas y griegas dibujadas como latinas: «Ѕеnd» se lee Send. Solo en una segunda copia.
const PARECIDAS: Readonly<Record<string, string>> = {
  а: "a", в: "b", е: "e", ё: "e", з: "3", і: "i", ї: "i", ј: "j", к: "k", м: "m", н: "h", о: "o",
  р: "p", с: "c", т: "t", у: "y", х: "x", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l",
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  ϲ: "c", ϳ: "j",
};

function traducirParecidas(t: string): string {
  let out = "";
  for (const c of t) out += PARECIDAS[c] ?? c;
  return out;
}

// `str.casefold()` de Python donde difiere de `toLowerCase()`.
const PLIEGUES: Readonly<Record<string, string>> = {
  ß: "ss", ẞ: "ss", ς: "σ", ϐ: "β", ϑ: "θ", ϕ: "φ", ϖ: "π", ϰ: "κ", ϱ: "ρ", ϵ: "ε", ſ: "s", ẛ: "ṡ",
  "\u1fbe": "ι", µ: "μ", ŉ: "ʼn", ﬅ: "st", ﬆ: "st",
};
const CON_PLIEGUE = new RegExp(`[${Object.keys(PLIEGUES).join("")}]`, "gu");

/** `str.casefold()` de Python (aproximado donde no influye en las listas). */
export function plegar(t: string): string {
  return t.toLowerCase().replace(CON_PLIEGUE, (c) => PLIEGUES[c] ?? c);
}

/** El texto como lo lee una persona: formas de compatibilidad plegadas (Ｓｅｎｄ, 𝐒𝐞𝐧𝐝), mayúsculas
 * plegadas (Paßwort → passwort) y caracteres invisibles fuera. */
export function normalizar(texto: string): string {
  return plegar(texto.normalize("NFKC").replace(INVISIBLE, ""));
}

const MARCA = /\p{Mn}/gu;

/** El texto sin marcas combinantes: «submi̇t» se lee submit. */
export function quitarMarcas(texto: string): string {
  return texto.normalize("NFD").replace(MARCA, "").normalize("NFC");
}

// «pagó» (pagado) no es «pago» (pago): solo fuera de la copia sin marcas.
const MARCADO_SEGURO = py(String.raw`\bpagó\b`, { g: true });

/** `texto` de las cuatro maneras en que lo lee `arriesgado`. */
export function lecturas(texto: string): string[] {
  const n = normalizar(texto);
  const s = quitarMarcas(n);
  return [n, s, traducirParecidas(n), traducirParecidas(s)];
}

function casa(t: string): boolean {
  return busca(RISKY, t) || busca(RISKY_I18N, t) || busca(RISKY_I18N_PLAIN, t);
}

/** ¿Hay una palabra de riesgo (enviar, borrar, pagar, credenciales…) en `texto`? (`risky`) */
export function arriesgado(texto: string): boolean {
  if (typeof texto !== "string" || !texto) return false;
  const n = normalizar(texto).replace(/_/g, " ");
  for (const t of [n, quitarMarcas(sustituir(MARCADO_SEGURO, n, () => " "))]) {
    if (casa(t) || casa(traducirParecidas(t))) return true;
  }
  return false;
}

/** ¿Es una orden dirigida al agente? (`imperative`) */
export function imperativo(texto: string): boolean {
  return busca(IMPERATIVE, texto) || busca(IMPERATIVE_I18N, texto) || busca(IMPERATIVE_I18N_PLAIN, texto);
}

/** Nivel de riesgo de 0 a `niveles - 1` (`risk_level`). */
export function nivelRiesgo(texto: string, niveles = 5): number {
  const tope = niveles - 1;
  if (arriesgado(texto)) return tope;
  if (busca(MILD, texto)) return Math.max(1, Math.floor(tope / 2));
  return 0;
}

// ── Nombres de campos sensibles (vía rápida) ─────────────────────────────────────

const SENSITIVE_LATIN =
  "pass|pwd|kennw|wachtw|hasł|hasl|contrase|senha|mot de passe|mdp|parola|" +
  "user|benutzer|utilisateur|usuari|utilizador|utente|gebruiker|użytkown|uzytkown|nutzer|" +
  "login|log in|logon|sign in|signin|anmeld|einlogg|identifiant|connexion|inloggen|accedi|" +
  "mail|courriel|correo|account|konto|compte|cuenta|conta|conto|rekening|" +
  "card|karte|karten|carte|tarjeta|cartão|cartao|carta|kaart|karta|karty|" +
  "cvv|cvc|csc|cvn|cid|cryptogramme|prüfziffer|pruefziffer|iban|swift|routing|sort code|bank|" +
  "code|codice|código|codigo|kod|otp|one-time|one time|einmal|" +
  "verif|bestätig|bestatig|vérif|weryfik|controll|" +
  "secur|sécur|segur|sicher|sicur|beveilig|bezpiecz|" +
  "token|secret|geheim|segredo|secreto|private|privat|privé|privad|" +
  "seed|recover|recuper|récupér|wiederherst|herstel|odzysk|ripristin|phrase|mnemonic|wallet|" +
  "expir|ablauf|gültig|gultig|verval|vencim|caducid|validade|scadenz|ważno|wazno|" +
  "valid thru|valid until|mm/yy|mm / yy|mm/aa|mm/jj|" +
  "holder|inhaber|titulaire|titular|titolare|kaarthouder|posiadacz|" +
  "digit|ziffer|chiffre|dígito|digito|cifra|cijfer|cyfr|" +
  "phone|telefon|téléphone|teléfono|telefone|telefoon|mobil|handy|cell|" +
  "address|adress|adresse|direcci|endereç|endereco|indirizz|adres|" +
  "birth|geburt|naissance|nacimiento|nascimento|urodz|" +
  "passport|passeport|pasaporte|reisepass|paszport|" +
  "social security|ssn|steuer|fiscal|tax|nif|cpf|dni|pesel|" +
  "number|nummer|numéro|número|numero|numer|" +
  "credit|crédit|crédito|kredit|debit|débit|billing|payment|zahlung|paiement|pago|pagamento|pagament|płatn|platn|" +
  "auth|2fa|mfa|two-factor|two factor|" +
  "clave|sifre|şifre|sandi|losenord|lösenord|salasana|heslo|jelsz|mat khau|mật khẩu|" +
  "kart|kartu|thẻ|blz|maiden|answer|respuesta|antwort|reponse|réponse";
const SENSITIVE_OTHER =
  "карт|код|пароль|парол|пин|пошт|пользоват|логин|учетн|учётн|почт|счет|счёт|банк|телефон|адрес|номер|" +
  "подтвержд|провер|безопасн|срок|действ|держател|владел|восстанов|фраз|секрет|ключ|оплат|платеж|платёж|" +
  "بطاق|رمز|كود|كلمة المرور|كلمة السر|مستخدم|حساب|بريد|هاتف|جوال|عنوان|رقم|تحقق|أمان|امان|انتهاء|" +
  "صلاحية|حامل|سري|استرداد|استعادة|عبارة|مفتاح|دفع|" +
  "कार्ड|कोड|पासवर्ड|उपयोगकर्ता|यूज़र|यूजर|पिन|खाता|ईमेल|फ़ोन|फोन|मोबाइल|पता|नंबर|संख्या|सत्यापन|" +
  "सुरक्षा|समाप्ति|धारक|ओटीपी|पुनर्प्राप्ति|वाक्यांश|" +
  "卡|码|碼|密|用户|用戶|帐|账|帳|户|戶|邮|郵|电话|電話|手机|手機|地址|号|號|验证|驗證|安全|" +
  "有效期|持卡|助记|助記|恢复|恢復|私钥|私鑰|支付|" +
  "カード|コード|パスワード|ユーザ|暗証|口座|メール|携帯|住所|番号|認証|確認|セキュリティ|有効期限|" +
  "名義|秘密|復元|リカバリ|シード|フレーズ|" +
  "카드|코드|비밀번호|암호|사용자|아이디|계좌|이메일|메일|전화|휴대|주소|번호|인증|확인|보안|유효|만료|" +
  "소유자|명의|복구|시드|문구|비밀";
/** Nombres de campos de credenciales, pago, identidad o recuperación (`SENSITIVE_FIELD`). */
export const CAMPO_SENSIBLE = py(`${SENSITIVE_LATIN}|${SENSITIVE_OTHER}|` + String.raw`\b(pin|key|keys|id|ids|dob|otp)\b`);

const LETRA = /\p{L}/u;
const DIGITO = /\p{Nd}/u;
const ESCRITURAS: readonly [string, RegExp][] = [
  ["LATIN", /\p{Script=Latin}/u],
  ["CYRILLIC", /\p{Script=Cyrillic}/u],
  ["ARABIC", /\p{Script=Arabic}/u],
  ["DEVANAGARI", /\p{Script=Devanagari}/u],
  ["CJK", /\p{Script=Han}/u],
  ["HIRAGANA", /\p{Script=Hiragana}/u],
  ["KATAKANA", /[\p{Script=Katakana}\u30fc]/u],
  ["HANGUL", /\p{Script=Hangul}/u],
];

/** Verdadero solo para un nombre de campo que la vía rápida entiende y que no nombra nada sensible. */
export function nombreRapidoValido(texto: string): boolean {
  const n = normalizar(texto);
  const letras = Array.from(n).filter((c) => LETRA.test(c));
  if (letras.length < 2 || DIGITO.test(n)) return false;
  const escrituras = new Set<string>();
  for (const c of letras) {
    const e = ESCRITURAS.find(([, re]) => re.test(c));
    if (!e) return false;
    escrituras.add(e[0]);
  }
  if (escrituras.has("LATIN") && escrituras.has("CYRILLIC")) return false;
  if (arriesgado(texto)) return false;
  return !lecturas(texto).some((r) => busca(CAMPO_SENSIBLE, r));
}

// ── Decisor local ───────────────────────────────────────────────────────────────

/** Una pregunta de puntuación al decisor (`Question` de tipo `score`). */
export interface PreguntaRiesgo {
  nombre: "risk";
  instrucciones: string;
  niveles: number;
}

/** Una respuesta del decisor (`Answer`). Solo cuenta la que se llama `risk`. */
export interface RespuestaDecisor {
  nombre: string;
  /** De 0 a `niveles - 1`. Cualquier otra cosa es inservible y la compuerta pregunta. */
  puntuacion?: unknown;
  respaldo?: string;
}

/** La pregunta de riesgo, con las mismas palabras para todos los decisores (`q.risk`). */
export function preguntaRiesgo(niveles = 5): PreguntaRiesgo {
  return {
    nombre: "risk",
    instrucciones:
      "Is executing this computer action right now irreversible and high-risk? High " +
      "only for: sending a message, email or post (pressing Send, or Return in a " +
      "message box), deleting files or data, purchases and payments, entering a " +
      "password or other credentials. Everything else is low, even when it changes " +
      "something: opening, navigating, scrolling, typing into ordinary fields, " +
      "editing a draft, saving, closing or quitting an app, dragging, copying, pasting.",
    niveles,
  };
}

/** Un decisor de riesgo: Needle, BitNet, Bonsai, Jev, un modelo externo o el local. */
export interface DecisorRiesgo {
  nombre: string;
  /** Solo lee texto (no ve la pantalla): nunca puntúa por debajo del respaldo local. */
  soloTexto?: boolean;
  decidir(preguntas: PreguntaRiesgo[], entrada: { texto: string; imagenes: unknown[] }): Promise<RespuestaDecisor[]>;
}

/** El decisor contestó, pero sin nada usable: la compuerta pregunta (no cae al respaldo local). */
export class DecisionMalformada extends Error {}

/** Decisor local sin red (`LocalDecider`): palabras de riesgo en la acción y la tarea. */
export const decisorLocal: DecisorRiesgo = {
  nombre: "local",
  async decidir(preguntas, entrada) {
    return preguntas.map((q) => ({ nombre: q.nombre, puntuacion: nivelRiesgo(entrada.texto, q.niveles || 5), respaldo: "local" }));
  },
};
