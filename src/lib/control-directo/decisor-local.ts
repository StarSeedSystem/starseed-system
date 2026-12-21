/**
 * Decisor local sin red: heurísticas instantáneas y prudentes. Es el último eslabón de la cadena
 * de decisores (Needle, BitNet, Jev) y el que responde cuando ninguno contesta a tiempo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `decide/local.py`.
 * Las listas de palabras se copian tal cual (inglés y los idiomas que cubre el original) para que
 * los vectores de prueba de Freefall valgan aquí. `\b` de JavaScript solo entiende ASCII, así que
 * los límites de palabra se escriben con clases Unicode (`\p{L}\p{N}_`), como hace Python 3.
 */

import type { Pregunta, Respuesta } from "./decisor-tipos";

/** Límite de palabra Unicode a cada lado (el `\b` de Python con texto). */
const ANTES = "(?<![\\p{L}\\p{N}_])";
const DESPUES = "(?![\\p{L}\\p{N}_])";
const palabra = (cuerpo: string, banderas = "iu"): RegExp => new RegExp(`${ANTES}(?:${cuerpo})${DESPUES}`, banderas);

// Solo acciones irreversibles y de alto riesgo: enviar, borrar, pagar, credenciales, darse de baja.
// Cada palabra con las formas que usan una instrucción o un botón (-s, -ing y sustantivo), escritas
// para que una palabra más larga que solo empieza igual («postcard», «payload») nunca encaje.
const RISKY = palabra(
  "send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|" +
    "publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|" +
    "eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\\s+(?:the\\s+)?trash|permanently|" +
    "uninstall(?:s|ing)?|format|rm\\s+-rf|drop\\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|" +
    "payments?|checkout|plac(?:e|es|ing)\\s+(?:an?\\s+|the\\s+|your\\s+)?orders?|order\\s+now|transfer(?:s|ring)?|" +
    "wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\\s+keys?|" +
    "unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\\s-]*in|log(?:s|ging)?[\\s-]*in|logins?|resend(?:s|ing)?|" +
    "cancel(?:s|ing|ling)?\\s+(?:my\\s+|the\\s+|your\\s+)?(?:subscriptions?|membership|plan|account|order)",
);

/** Botones que salen de un diálogo sin hacer nada («Cancelar», «No», «Cerrar»). */
export const SALE_DEL_DIALOGO = new RegExp(
  "^(cancel|no|not now|don['’]?t(?![\\p{L}\\p{N}_]).*|keep(?![\\p{L}\\p{N}_]).*|close|back|dismiss|never mind|" +
    "cancelar|cerrar|no|annuler|fermer|non|abbrechen|schließen|nein|fechar|não|" +
    "отмена|отменить|закрыть|нет|إلغاء|الغاء|إغلاق|اغلاق|لا|रद्द करें|रद्द|बंद करें|नहीं|" +
    "取消|关闭|關閉|否|キャンセル|閉じる|いいえ|취소|닫기|아니요|아니오)$",
  "iu",
);

const MILD = palabra("save|download|install|accept|allow|share|invite|reply|forward|close|quit");
const IMPERATIVE = palabra(
  "open|search|click|go to|find|show|type|scroll|close|play|send|write|move|start|stop|" +
    "can you|could you|please|help me|let'?s|freefall|astraura",
);

// Las mismas dos listas en los idiomas del original (es, fr, de, pt, ru con límite de palabra;
// ar, hi, zh, ja, ko como subcadenas). Más palabras de riesgo solo piden más confirmaciones.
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
const RISKY_I18N = palabra(RISKY_WORDS);
const RISKY_I18N_PLAIN = new RegExp(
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
  "u",
);
const IMPERATIVE_WORDS =
  "abre|abrir|busca|buscar|haz clic|pulsa|escribe|muestra|cierra|encuentra|por favor|" + // es
  "ouvre|ouvrir|cherche|écris|montre|va sur|ferme|trouve|s'il te plaît|s'il vous plaît|" + // fr
  "öffne|öffnen|suche|klick|klicke|tippe|schreib|schreibe|zeig|zeige|geh zu|schließe|finde|bitte|" + // de
  "abra|pesquise|busque|digite|escreva|mostre|vá para|feche|encontre|" + // pt
  "открой|найди|нажми|напиши|введи|покажи|перейди|закрой|пожалуйста"; // ru
const IMPERATIVE_I18N = palabra(IMPERATIVE_WORDS);
const IMPERATIVE_I18N_PLAIN = new RegExp(
  "افتح|ابحث|اضغط|انقر|اكتب|اعرض|اذهب|أغلق|من فضلك|" + // ar
    "खोलो|खोलें|खोजो|खोजें|क्लिक|लिखो|लिखें|दिखाओ|दिखाएं|कृपया|" + // hi
    "打开|搜索|查找|点击|输入|显示|关闭|" + // zh
    "開いて|検索|探して|クリック|入力|表示|閉じて|ください|" + // ja
    "열어|검색|찾아|클릭|입력|보여|닫아|주세요", // ko
  "u",
);

/** Caracteres invisibles que una app o una página pueden meter dentro de una palabra. */
const INVISIBLES = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/gu;

/** Letras cirílicas y griegas que se dibujan como latinas: «Ѕеnd» se lee Send. */
const PARECIDAS: Readonly<Record<string, string>> = {
  а: "a", в: "b", е: "e", ё: "e", з: "3", і: "i", ї: "i", ј: "j", к: "k", м: "m", н: "h", о: "o", р: "p",
  с: "c", т: "t", у: "y", х: "x", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l", α: "a", β: "b", ε: "e",
  η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ϲ: "c", ϳ: "j",
};
const RX_PARECIDAS = new RegExp(`[${Object.keys(PARECIDAS).join("")}]`, "gu");
const comoLatinas = (t: string): string => t.replace(RX_PARECIDAS, (c) => PARECIDAS[c] ?? c);

/** El texto como lo lee una persona: formas compatibles plegadas (Ｓｅｎｄ, 𝐒𝐞𝐧𝐝), minúsculas e invisibles fuera. */
export function normalizar(texto: string): string {
  // `casefold` de Python: además de minúsculas, ß → ss (Paßwort → passwort).
  return texto.normalize("NFKC").replace(INVISIBLES, "").toLowerCase().replace(/ß/g, "ss").replace(/ς/g, "σ");
}

/** El texto sin marcas combinantes: «submi̇t» se lee submit. */
export function quitarMarcas(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Mn}/gu, "").normalize("NFC");
}

/** «pagó» (pagado) no es «pago» (un pago): fuera solo de la copia sin marcas. */
const MARCADAS_SEGURAS = palabra("pagó");

/** Las cuatro lecturas del texto que mira `riesgoso`. */
export function lecturas(texto: string): string[] {
  const n = normalizar(texto);
  const s = quitarMarcas(n);
  return [n, s, comoLatinas(n), comoLatinas(s)];
}

function encaja(t: string): boolean {
  return RISKY.test(t) || RISKY_I18N.test(t) || RISKY_I18N_PLAIN.test(t);
}

/**
 * Hay una palabra de riesgo en el texto, leído de cuatro formas: tal cual, sin marcas
 * combinantes y con las letras cirílicas y griegas parecidas tomadas como latinas. El guion bajo
 * cuenta como espacio: el único nombre de un botón de icono sin etiqueta suele ser `send_button`.
 */
export function riesgoso(texto: string): boolean {
  const n = normalizar(texto).replace(/_/g, " ");
  for (const t of [n, quitarMarcas(n.replace(MARCADAS_SEGURAS, " "))]) {
    if (encaja(t) || encaja(comoLatinas(t))) return true;
  }
  return false;
}

/** El texto suena a una orden para el agente («abre», «please», «haz clic»). */
export function imperativo(texto: string): boolean {
  return IMPERATIVE.test(texto) || IMPERATIVE_I18N.test(texto) || IMPERATIVE_I18N_PLAIN.test(texto);
}

/** Nivel de riesgo 0 .. niveles-1: arriba si hay una palabra de riesgo, en medio si es leve. */
export function nivelRiesgo(texto: string, niveles = 5): number {
  const tope = niveles - 1;
  if (riesgoso(texto)) return tope;
  if (MILD.test(texto)) return Math.max(1, Math.floor(tope / 2));
  return 0;
}

const PALABRAS = /[\p{L}\p{N}_]+/gu;
const palabrasDe = (t: string): Set<string> => new Set(t.toLowerCase().match(PALABRAS) ?? []);

const ahoraMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * Respuestas del decisor local, una por pregunta y en su orden. Nunca lanza.
 * `addressed_to_agent`: 0,85 si suena a orden, 0,3 si no. `needs_replan`: 0,1. Otras de sí/no: 0,5
 * (ni sí ni no: `esSi` pide más de 0,5). Elección: la opción que comparte más palabras con el texto.
 */
export function decidirLocal(preguntas: readonly Pregunta[], texto: string): Respuesta[] {
  const t0 = ahoraMs();
  return preguntas.map((p) => {
    const r: Respuesta = { nombre: p.nombre, tipo: p.tipo, motor: "local", ms: 0 };
    if (p.tipo === "predicate") {
      r.probabilidad = p.nombre === "addressed_to_agent" ? (imperativo(texto) ? 0.85 : 0.3) : p.nombre === "needs_replan" ? 0.1 : 0.5;
    } else if (p.tipo === "choice") {
      const opciones = p.opciones ?? [];
      const palabras = palabrasDe(texto);
      const puntos = opciones.map((o) => [...palabrasDe(o)].filter((w) => palabras.has(w)).length + 0.01);
      const total = puntos.reduce((a, b) => a + b, 0) || 1;
      r.probabilidades = Object.fromEntries(opciones.map((o, i) => [o, puntos[i] / total]));
      let mejor: string | null = null;
      for (const o of opciones) if (mejor === null || r.probabilidades[o] > r.probabilidades[mejor]) mejor = o;
      r.eleccion = mejor;
    } else {
      r.puntuacion = nivelRiesgo(texto, p.niveles ?? 5);
    }
    r.ms = ahoraMs() - t0;
    return r;
  });
}
