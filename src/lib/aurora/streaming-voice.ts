/**
 * StarSeed OS — VOZ EN STREAMING de Aurora/Astraura (capa PURA, SSR-safe).
 * ============================================================================
 * El problema que resuelve: hoy `speakAuroraReply(texto)` (`turn.ts`) se llama
 * SOLO cuando el streaming ya terminó — el mensaje aparece entero y DESPUÉS
 * arranca la voz, leyendo todo de un tirón. El usuario lo nota como «la voz se
 * separa» del texto: dos eventos desacoplados en vez de uno vivo.
 *
 * Este módulo es esa pieza, aislada y con types estrictos:
 *   · `splitClauses(text)` — el TROCEADOR puro: dado el texto acumulado hasta
 *     ahora, devuelve las cláusulas ya cerradas (lo bastante completas para
 *     hablarse) y lo que aún queda pendiente (`rest`), sin tocar nada externo.
 *   · `detectPersonaHeader(line)` — reconoce si una línea es una CABECERA de
 *     personalidad (`### 💬 [Hephaestus]:`, `**⚒️ Hephaestus**:`, `## Atenea:`,
 *     `🔮 Hermione:`…) que el backend intercala a mitad de respuesta cuando
 *     cambia quién habla (diálogo coral). MEJORA sobre el original: el
 *     original NO retiraba la cabecera del texto hablado, así que Aurora leía
 *     literalmente «almohadilla almohadilla almohadilla Hephaestus dos
 *     puntos» — la regresión que este módulo cierra. Aquí la cabecera se
 *     detecta, se retira del habla y SOLO dispara el cambio de voz.
 *   · `createStreamingVoice(opts)` — el ORQUESTADOR con estado: recibe tokens
 *     por `feed()`, mantiene el buffer pendiente, decide cuándo hay cabecera
 *     (cambia de personalidad) y cuándo hay cláusula (llama a `opts.speak`),
 *     con higiene de lo que NUNCA debe leerse en voz alta (bloques de código,
 *     marcadores `[[goto:...]]`, y directivas `[[ACCION: nombre {json}]]` del
 *     protocolo de control del OS — ver `actions.ts` — incluidas las que
 *     llegan PARTIDAS entre varios `feed()`: el bloque queda pendiente sin
 *     hablarse hasta que su `]]` de cierre aparezca, igual que un bloque de
 *     código a medio llegar).
 *
 * Deliberadamente NO toca `window` ni el DOM: es lógica pura, testable en
 * Node. Quien lo use en el navegador (el puente de Aurora, `AuroraProvider`)
 * pasa su propio `speak(text, personaId)` — el mismo `bridge().speak` que ya
 * usa `speakAuroraReply` en `turn.ts` — y este módulo nunca sabe que existe
 * un `<audio>`, un `SpeechSynthesisUtterance` o un motor OSS detrás.
 *
 * Robustez: `feed()` NUNCA lanza (ver Reglas del repo). Cualquier fallo del
 * `speak` que provee el llamador, o de los resolvers opcionales, se atrapa y
 * se ignora — Aurora nunca se queda muda por una excepción ajena.
 */
import { evaluarInterrupcion } from "./tts-oss/conversacion-fluida";

interface MedidaMotor {
  latenciaCorteMs: number;
}

const PRESUPUESTO_INTERRUPCION_MS = 100;

export interface StreamingVoicePersona {
  id: string;
  name: string;
}

export interface StreamingVoiceOptions {
  speak: (text: string, personaId?: string) => void;
  onPersonaChange?: (persona: StreamingVoicePersona) => void;
  resolvePersona?: (name: string) => StreamingVoicePersona | null;
  initialPersonaId?: string;
  enabled?: boolean;
}

export interface StreamingVoice {
  feed(token: string): void;
  flush(): void;
  stop(): void;
  readonly spoken: { text: string; personaId?: string }[];
  interrumpir(motor?: string, bufferMs?: number): boolean;
}

const GOTO_MARKER_RE = /\[\[goto:[^\]]+\]\]/gi;

function cleanupClauseText(raw: string): string {
  const sinMarcadores = raw.replace(GOTO_MARKER_RE, " ");
  return sinMarcadores.replace(/\s+/g, " ").trim();
}

function isSpeakable(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

function countWords(text: string, start: number, end: number): number {
  const seg = text.slice(start, end);
  const found = seg.match(/\S+/g);
  return found ? found.length : 0;
}

function scanClauseBoundaries(text: string, force: boolean): { clauses: string[]; rest: string } {
  const clauses: string[] = [];
  const n = text.length;
  let clauseStart = 0;
  let i = 0;

  const cut = (end: number): void => {
    const candidate = cleanupClauseText(text.slice(clauseStart, end));
    if (isSpeakable(candidate)) clauses.push(candidate);
    clauseStart = end;
  };

  while (i < n) {
    const ch = text[i];

    if (ch === "\n" && text[i + 1] === "\n") {
      cut(i);
      let j = i;
      while (j < n && text[j] === "\n") j++;
      clauseStart = j;
      i = j;
      continue;
    }

    if (ch === "." || ch === "?" || ch === "!") {
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) {
        cut(i + 1);
        i = clauseStart;
        continue;
      }
    }

    if (ch === "," || ch === ";" || ch === ":") {
      const next = text[i + 1];
      if (next === " " || next === "\t") {
        if (countWords(text, clauseStart, i + 1) >= 6) {
          cut(i + 1);
          i = clauseStart;
          continue;
        }
      }
    }

    if (/\s/.test(ch) && countWords(text, clauseStart, i) >= 14) {
      cut(i);
      i = clauseStart;
      continue;
    }

    i++;
  }

  if (clauseStart < n && countWords(text, clauseStart, n) >= 14) {
    cut(n);
  }

  if (force) {
    if (clauseStart < n) cut(n);
    return { clauses, rest: "" };
  }

  return { clauses, rest: text.slice(clauseStart) };
}

const DIRECTIVE_OPEN_RE = /\[\[\s*ACCION\s*:/i;

interface SilentBlock {
  start: number;
  searchCloseFrom: number;
  closeMarker: "```" | "]]";
}

function findNextSilentBlock(text: string): SilentBlock | null {
  const fenceStart = text.indexOf("```");
  const directiveMatch = DIRECTIVE_OPEN_RE.exec(text);

  if (fenceStart === -1 && !directiveMatch) return null;
  if (!directiveMatch || (fenceStart !== -1 && fenceStart <= directiveMatch.index)) {
    return { start: fenceStart, searchCloseFrom: fenceStart + 3, closeMarker: "```" };
  }
  return {
    start: directiveMatch.index,
    searchCloseFrom: directiveMatch.index + directiveMatch[0].length,
    closeMarker: "]]",
  };
}

function splitClausesCore(text: string, force: boolean): { clauses: string[]; rest: string } {
  const clauses: string[] = [];
  let pending = text;

  for (;;) {
    const block = findNextSilentBlock(pending);
    if (!block) {
      const r = scanClauseBoundaries(pending, force);
      clauses.push(...r.clauses);
      return { clauses, rest: r.rest };
    }

    const before = pending.slice(0, block.start);
    const r = scanClauseBoundaries(before, true);
    clauses.push(...r.clauses);

    const closeIdx = pending.indexOf(block.closeMarker, block.searchCloseFrom);
    if (closeIdx === -1) {
      if (force) return { clauses, rest: "" };
      return { clauses, rest: pending.slice(block.start) };
    }
    pending = pending.slice(closeIdx + block.closeMarker.length);
  }
}

export function splitClauses(text: string): { clauses: string[]; rest: string } {
  return splitClausesCore(text ?? "", false);
}

function forceAllClauses(text: string): string[] {
  return splitClausesCore(text, true).clauses;
}

const PERSONA_HEADER_RE =
  /^[ \t]{0,3}(#{1,6}[ \t]+)?(\*\*[ \t]*)?((?:\p{S}\uFE0F?[ \t]*){0,3})(?:\[(\p{L}[\p{L}\p{N} '()-]*)\]|(\p{L}[\p{L}\p{N} '()-]*))(?:[ \t]*\*\*)?[ \t]*:[ \t]*(.*)$/u;

export function detectPersonaHeader(line: string): { name: string; rest: string } | null {
  if (!line) return null;
  const m = PERSONA_HEADER_RE.exec(line);
  if (!m) return null;

  const [, heading, bold, emoji, bracketName, plainName, rest] = m;
  const hasDecoration = Boolean(heading) || Boolean(bold) || Boolean(emoji) || Boolean(bracketName);
  if (!hasDecoration) return null;

  const rawName = bracketName ?? plainName ?? "";
  const name = rawName.replace(/\s+/g, " ").trim();
  if (!name) return null;

  return { name, rest: rest ?? "" };
}

function safeDetectHeader(line: string): { name: string; rest: string } | null {
  try {
    return detectPersonaHeader(line);
  } catch {
    return null;
  }
}

class StreamingVoiceEngine implements StreamingVoice {
  private readonly opts: StreamingVoiceOptions;
  private readonly enabledFlag: boolean;
  private buffer = "";
  private currentPersonaId: string | undefined;
  private readonly spokenList: { text: string; personaId?: string }[] = [];

  constructor(opts: StreamingVoiceOptions) {
    this.opts = opts;
    this.enabledFlag = opts.enabled ?? true;
    this.currentPersonaId = opts.initialPersonaId;
  }

  get spoken(): { text: string; personaId?: string }[] {
    return this.spokenList;
  }

  feed(token: string): void {
    try {
      this.buffer += token ?? "";
      this.pump();
    } catch {
      /* feed() nunca lanza. */
    }
  }

  flush(): void {
    try {
      this.forceSpeak(this.buffer);
    } catch {
      /* nunca lanza */
    }
    this.buffer = "";
  }

  stop(): void {
    this.buffer = "";
  }

  interrumpir(motor?: string, bufferMs?: number): boolean {
    const hablando = this.hablandoActual();
    if (!hablando) return false;

    const resultado = evaluarInterrupcion({ hablando, bufferMs: bufferMs ?? 0 }, { latenciaCorteMs: 50 });

    if (resultado.cortar) {
      this.stop();
      return true;
    }
    return false;
  }

  private hablandoActual(): boolean {
    if (this.buffer.length > 0) return true;
    if (this.spokenList.length === 0) return false;
    return true;
  }

  private pump(): void {
    for (;;) {
      const lineStart = this.buffer.lastIndexOf("\n") + 1;
      const currentLine = this.buffer.slice(lineStart);
      const header = safeDetectHeader(currentLine);

      if (header) {
        const persona = this.tryResolvePersona(header.name);
        if (persona) {
          const before = this.buffer.slice(0, lineStart);
          this.forceSpeak(before);
          this.setPersona(persona);
          this.buffer = header.rest;
          continue;
        }
      }

      const { clauses, rest } = splitClauses(this.buffer);
      for (const clause of clauses) this.speakClause(clause);
      if (rest === this.buffer) return;
      this.buffer = rest;
    }
  }

  private forceSpeak(text: string): void {
    if (!text) return;
    for (const clause of forceAllClauses(text)) this.speakClause(clause);
  }

  private speakClause(text: string): void {
    if (!text) return;
    const personaId = this.currentPersonaId;
    this.spokenList.push({ text, personaId });
    if (!this.enabledFlag) return;
    try {
      this.opts.speak(text, personaId);
    } catch {
      /* si `speak` lanza, se atrapa y se sigue: feed() nunca propaga. */
    }
  }

  private setPersona(persona: StreamingVoicePersona): void {
    this.currentPersonaId = persona.id;
    try {
      this.opts.onPersonaChange?.(persona);
    } catch {
      /* nunca lanza */
    }
  }

  private tryResolvePersona(name: string): StreamingVoicePersona | null {
    if (!this.opts.resolvePersona) return { id: name, name };
    try {
      return this.opts.resolvePersona(name) ?? null;
    } catch {
      return null;
    }
  }
}

export function createStreamingVoice(opts: StreamingVoiceOptions): StreamingVoice {
  return new StreamingVoiceEngine(opts);
}