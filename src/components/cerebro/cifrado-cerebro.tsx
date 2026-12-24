"use client";

/**
 * Cifrado opcional de un cerebro (CIF1224A): ponerlo, abrirlo, cambiar la
 * contraseña, elegir qué se cifra y quitarlo. Lo que se hace aquí se aplica al
 * momento; no espera a «Guardar cambios». `AvisoCifrado` es lo que se enseña en
 * lugar del editor cuando una memoria está cerrada en esta neurona.
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, Copy, KeyRound, Loader2, Lock, LockOpen, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { listMemoryTypes } from "@/lib/brains/memory-types";
import {
  activarCifrado,
  cambiarAlcance,
  cambiarContrasena,
  desbloquear,
  estadoCifrado,
  prepararLlave,
  quitarCifrado,
  reconciliar,
  type LlavePreparada,
  type Resultado,
} from "@/lib/cifrado/activar";
import type { AlcanceCifrado, MarcaCifrado } from "@/lib/cifrado/cerebros";
import { alCambiarCifrado, olvidarClave } from "@/lib/cifrado/llavero";
import { normalizarCodigo, problemaContrasena } from "@/lib/cifrado/nucleo.mjs";

const BOTON = "h-auto cursor-pointer whitespace-normal py-1.5";
/** Lo elegido lleva una marca: en el modo de máximo ahorro los fondos se apagan y el color no basta. */
const MARCADO = <Check className="h-4 w-4 shrink-0" aria-hidden />;
const CAMPO = "h-9 border-white/15 bg-black/40";

function CampoSecreto({ id, etiqueta, valor, onCambio, nuevo }: { id: string; etiqueta: string; valor: string; onCambio: (v: string) => void; nuevo?: boolean }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-white/70">{etiqueta}</label>
      <Input id={id} type="password" autoComplete={nuevo ? "new-password" : "current-password"} value={valor} onChange={(e) => onCambio(e.target.value)} className={CAMPO} />
    </div>
  );
}

function Recordar({ id, valor, onCambio }: { id: string; valor: boolean; onCambio: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-2">
      <Switch id={id} checked={valor} onCheckedChange={onCambio} />
      <label htmlFor={id} className="cursor-pointer text-xs leading-relaxed text-white/70">
        Recordar en esta neurona. Quien use este aparato con tu sesión abierta podrá leerlo; al cerrar sesión se olvida.
      </label>
    </div>
  );
}

/** El código se enseña una sola vez: no se sigue hasta que la persona demuestra que lo apuntó. */
function CodigoRecuperacion({ codigo, accion, ocupado, onListo }: { codigo: string; accion: string; ocupado?: boolean; onListo: () => void }) {
  const [repetido, setRepetido] = useState("");
  const [copiado, setCopiado] = useState(false);
  const ultimo = codigo.split("-").at(-1) ?? "";
  const bien = normalizarCodigo(repetido) === normalizarCodigo(ultimo);
  return (
    <div className="space-y-2 rounded-xl border border-amber-400/30 bg-amber-500/5 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-100"><KeyRound className="h-4 w-4 shrink-0" />Guarda este código de recuperación</p>
      <p className="select-all break-words rounded-lg bg-black/40 p-2 font-mono text-sm" data-testid="codigo-recuperacion">{codigo}</p>
      <p className="text-xs leading-relaxed text-white/70">
        Solo se enseña ahora. Abre el cerebro si olvidas la contraseña. Apúntalo fuera de este aparato: si pierdes la contraseña y el código, nadie puede recuperar lo cifrado, tampoco StarSeed.
      </p>
      <Button type="button" size="sm" variant="outline" className={BOTON} onClick={() => { void navigator.clipboard?.writeText(codigo).then(() => setCopiado(true)).catch(() => undefined); }}>
        <Copy className="h-4 w-4" />{copiado ? "Copiado" : "Copiar"}
      </Button>
      <div className="space-y-1">
        <label htmlFor="ultimo-grupo" className="text-xs text-white/70">Escribe los últimos 4 caracteres del código que guardaste</label>
        <Input id="ultimo-grupo" autoComplete="off" value={repetido} onChange={(e) => setRepetido(e.target.value)} className={`${CAMPO} max-w-32 font-mono`} />
      </div>
      <Button type="button" size="sm" className={BOTON} disabled={!bien || ocupado} onClick={onListo}>
        {ocupado && <Loader2 className="h-4 w-4 animate-spin" />}{accion}
      </Button>
    </div>
  );
}

function ElegirAlcance({ valor, onCambio }: { valor: AlcanceCifrado; onCambio: (a: AlcanceCifrado) => void }) {
  const ids = valor.tipo === "capas" ? valor.ids : [];
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-semibold text-white/80">Qué se cifra</legend>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={valor.tipo === "todo" ? "default" : "outline"} aria-pressed={valor.tipo === "todo"} className={BOTON} onClick={() => onCambio({ tipo: "todo" })}>{valor.tipo === "todo" && MARCADO}Todo el cerebro</Button>
        <Button type="button" size="sm" variant={valor.tipo === "capas" ? "default" : "outline"} aria-pressed={valor.tipo === "capas"} className={BOTON} onClick={() => onCambio({ tipo: "capas", ids })}>{valor.tipo === "capas" && MARCADO}Solo algunas capas</Button>
      </div>
      {valor.tipo === "memorias" && <p className="text-xs text-white/60">Ahora se cifran solo estas memorias: {valor.nombres.join(", ")}.</p>}
      {valor.tipo === "capas" && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {listMemoryTypes().map((t) => {
              const si = ids.includes(t.id);
              return (
                <Button key={t.id} type="button" size="sm" variant={si ? "default" : "outline"} aria-pressed={si} title={t.blurb} className={`${BOTON} text-xs`} onClick={() => onCambio({ tipo: "capas", ids: si ? ids.filter((x) => x !== t.id) : [...ids, t.id] })}>
                  {si && MARCADO}{t.label}
                </Button>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-white/60">Una memoria que cambies de capa sigue la regla de su capa nueva.</p>
        </>
      )}
    </fieldset>
  );
}

const vacio = (a: AlcanceCifrado) => a.tipo === "capas" && a.ids.length === 0;

type Estado = NonNullable<Awaited<ReturnType<typeof estadoCifrado>>>;
type Vista = "resumen" | "poner" | "contrasena" | "alcance" | "quitar";

export function CifradoCerebroPanel({ brainId, publico }: { brainId: string; publico: boolean }) {
  const [estado, setEstado] = useState<Estado | null | undefined>(undefined);
  const [vista, setVista] = useState<Vista>("resumen");
  const [ocupado, setOcupado] = useState(false);
  const [avance, setAvance] = useState<[number, number] | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [recordar, setRecordar] = useState(false);
  const [publicar, setPublicar] = useState(false);
  const [alcance, setAlcance] = useState<AlcanceCifrado>({ tipo: "todo" });
  const [preparada, setPreparada] = useState<LlavePreparada | null>(null);
  const [codigoNuevo, setCodigoNuevo] = useState<string | null>(null);

  const cargar = useCallback(() => estadoCifrado(brainId).then(setEstado).catch(() => setEstado(null)), [brainId]);

  const limpiar = useCallback(() => {
    setActual(""); setNueva(""); setRepetida(""); setPreparada(null); setVista("resumen");
  }, []);

  useEffect(() => {
    setEstado(undefined); setAviso(null); setCodigoNuevo(null); limpiar();
    void cargar();
    return alCambiarCifrado((d) => { if (!d.visto) void cargar(); });
  }, [brainId, cargar, limpiar]);

  const hacer = async <T extends Resultado>(tarea: (p: (h: number, t: number) => void) => Promise<T>, alAcabar?: (r: T) => void) => {
    setOcupado(true); setAviso(null);
    try {
      const r = await tarea((h, t) => setAvance([h, t]));
      setAviso({ ok: r.ok, texto: r.mensaje });
      alAcabar?.(r);
      if (r.ok || r.pendientes > 0) limpiar();
    } catch {
      setAviso({ ok: false, texto: "No se pudo completar. Lo que ya estaba guardado sigue igual." });
    } finally {
      setOcupado(false); setAvance(null);
      void cargar();
    }
  };

  const abrir = async () => {
    if (!estado?.cifrado) return;
    setOcupado(true);
    const r = await desbloquear([estado.cifrado], actual, recordar).catch(() => ({ abiertos: 0, recordado: false }));
    setOcupado(false);
    if (r.abiertos === 0) { setAviso({ ok: false, texto: "La contraseña o el código no es correcto." }); return; }
    setActual("");
    setAviso({ ok: true, texto: recordar && !r.recordado ? "Abierto, pero este navegador no pudo recordarlo: se pedirá otra vez." : "Cerebro abierto en esta neurona." });
  };

  const problema = nueva ? problemaContrasena(nueva) : null;
  const nuevaLista = !!nueva && !problema && nueva === repetida;
  const c = estado?.cifrado ?? null;

  const camposNueva = (
    <>
      <CampoSecreto id="cifrado-nueva" etiqueta="Contraseña nueva (12 caracteres o más)" valor={nueva} onCambio={setNueva} nuevo />
      <CampoSecreto id="cifrado-repetida" etiqueta="Repite la contraseña" valor={repetida} onCambio={setRepetida} nuevo />
      {problema && <p className="text-xs text-amber-200">{problema}</p>}
      {repetida && nueva !== repetida && <p className="text-xs text-amber-200">Las dos contraseñas no coinciden.</p>}
    </>
  );
  const cancelar = <Button type="button" size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={limpiar}>Cancelar</Button>;

  let cuerpo: ReactNode;
  if (estado === undefined) {
    cuerpo = <p className="flex items-center gap-2 text-xs text-white/60"><Loader2 className="h-4 w-4 animate-spin" />Comprobando…</p>;
  } else if (estado === null) {
    cuerpo = <p className="text-xs leading-relaxed text-white/60">No se pudo leer el cifrado. Solo lo cambia la cuenta que administra el cerebro, con conexión.</p>;
  } else if (codigoNuevo) {
    cuerpo = <CodigoRecuperacion codigo={codigoNuevo} accion="Ya lo guardé" onListo={() => setCodigoNuevo(null)} />;
  } else if (preparada) {
    cuerpo = (
      <CodigoRecuperacion
        codigo={preparada.codigo}
        accion="Cifrar ahora"
        ocupado={ocupado}
        onListo={() => void hacer((p) => activarCifrado(brainId, preparada, { contrasena: nueva, alcance, publicar: publico && publicar, recordar }, p))}
      />
    );
  } else if (!c && vista !== "poner") {
    cuerpo = (
      <>
        <p className="text-xs leading-relaxed text-white/60">Apagado. Con el cifrado, el contenido se guarda cerrado con tu contraseña en la nube, en Drive, en tus servidores y en las copias.</p>
        <Button type="button" size="sm" className={BOTON} onClick={() => { setAlcance({ tipo: "todo" }); setVista("poner"); }}><Lock className="h-4 w-4" />Poner cifrado</Button>
      </>
    );
  } else if (!c) {
    cuerpo = (
      <div className="space-y-3">
        <ElegirAlcance valor={alcance} onCambio={setAlcance} />
        {publico && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-semibold text-white/80">Quién lo abre</legend>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={!publicar ? "default" : "outline"} aria-pressed={!publicar} className={BOTON} onClick={() => setPublicar(false)}>{!publicar && MARCADO}Solo quien tenga la contraseña</Button>
              <Button type="button" size="sm" variant={publicar ? "default" : "outline"} aria-pressed={publicar} className={BOTON} onClick={() => setPublicar(true)}>{publicar && MARCADO}Quien pueda leer el cerebro</Button>
            </div>
            <p className="text-xs leading-relaxed text-white/60">
              {publicar
                ? "Quien tenga permiso lo abre sin contraseña, porque la llave queda publicada en el cerebro. Solo protege las copias de fuera (Drive, servidores, discos): no lo oculta a sus lectores ni a StarSeed."
                : "Aunque el cerebro sea público, sin la contraseña solo se ven nombres, fechas y tamaños. Tendrás que darla tú a cada persona, y quien la tenga puede compartirla."}
            </p>
          </fieldset>
        )}
        {camposNueva}
        <Recordar id="cifrado-recordar" valor={recordar} onCambio={setRecordar} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className={BOTON} disabled={!nuevaLista || vacio(alcance) || ocupado} onClick={() => { setOcupado(true); void prepararLlave(nueva).then(setPreparada).catch(() => setAviso({ ok: false, texto: "Este navegador no pudo crear la llave." })).finally(() => setOcupado(false)); }}>
            {ocupado && <Loader2 className="h-4 w-4 animate-spin" />}Continuar
          </Button>
          {cancelar}
        </div>
      </div>
    );
  } else if (vista === "contrasena") {
    cuerpo = (
      <div className="space-y-3">
        <CampoSecreto id="cifrado-actual" etiqueta="Contraseña o código de recuperación actual" valor={actual} onCambio={setActual} />
        {camposNueva}
        <p className="text-xs leading-relaxed text-white/60">También sale un código nuevo. Las copias que ya estén fuera se siguen abriendo con lo de antes: para quitar el acceso a alguien, quita el cifrado y ponlo otra vez.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className={BOTON} disabled={!actual || !nuevaLista || ocupado} onClick={() => void hacer((p) => cambiarContrasena(brainId, actual, nueva, p), (r) => { if (r.codigo) setCodigoNuevo(r.codigo); })}>
            {ocupado && <Loader2 className="h-4 w-4 animate-spin" />}Cambiar contraseña
          </Button>
          {cancelar}
        </div>
      </div>
    );
  } else if (!estado.abierto) {
    cuerpo = (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void abrir(); }}>
        <p className="text-xs leading-relaxed text-white/70">Cifrado y cerrado en esta neurona.</p>
        <CampoSecreto id="cifrado-abrir" etiqueta="Contraseña o código de recuperación" valor={actual} onCambio={setActual} />
        <Recordar id="cifrado-recordar-abrir" valor={recordar} onCambio={setRecordar} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" className={BOTON} disabled={!actual || ocupado}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />}Abrir</Button>
          <Button type="button" size="sm" variant="outline" className={BOTON} onClick={() => setVista("contrasena")}>Olvidé la contraseña y tengo el código</Button>
        </div>
      </form>
    );
  } else if (vista === "alcance") {
    cuerpo = (
      <div className="space-y-3">
        <ElegirAlcance valor={alcance} onCambio={setAlcance} />
        <p className="text-xs leading-relaxed text-white/60">Lo que quede fuera se guarda otra vez en claro.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className={BOTON} disabled={vacio(alcance) || ocupado} onClick={() => void hacer((p) => cambiarAlcance(brainId, alcance, p))}>Aplicar</Button>
          {cancelar}
        </div>
      </div>
    );
  } else if (vista === "quitar") {
    cuerpo = (
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-white/70">Todas las memorias vuelven a guardarse en claro y las próximas copias también. ¿Quitar el cifrado?</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="destructive" className={BOTON} disabled={ocupado} onClick={() => void hacer((p) => quitarCifrado(brainId, p))}>Quitar cifrado</Button>
          {cancelar}
        </div>
      </div>
    );
  } else {
    cuerpo = (
      <>
        <p className="text-xs leading-relaxed text-white/70">
          {c.alcance.tipo === "todo" ? "Todo el cerebro está cifrado" : "Una parte del cerebro está cifrada"}
          {c.clavePublica ? ", y lo abre quien pueda leer el cerebro: solo protege las copias de fuera." : " y abierto en esta neurona. Mientras está abierto, Astraura puede usar su contenido."}
        </p>
        {!c.activo && <p className="text-xs text-amber-200">Se estaba quitando el cifrado y falta terminar.</p>}
        <div className="flex flex-wrap gap-2">
          {!c.clavePublica && <Button type="button" size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={() => { setAviso(null); void olvidarClave(c.llave); }}><Lock className="h-4 w-4" />Cerrar aquí</Button>}
          <Button type="button" size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={() => setVista("contrasena")}><KeyRound className="h-4 w-4" />Cambiar contraseña</Button>
          <Button type="button" size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={() => { setAlcance(c.alcance); setVista("alcance"); }}>Cambiar qué se cifra</Button>
          <Button type="button" size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={() => setVista("quitar")}>Quitar cifrado</Button>
        </div>
      </>
    );
  }

  return (
    <section className="space-y-2" aria-label="Cifrado">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-white/60" />Cifrado del cerebro</h3>
      {cuerpo}
      {avance && <p role="status" className="text-xs text-white/70">{avance[0]} de {avance[1]} memorias…</p>}
      {estado && c && estado.pendientes > 0 && !ocupado && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
          <TriangleAlert className="h-4 w-4 shrink-0" />Faltan {estado.pendientes} memoria(s). Hasta terminar no sale ninguna copia fuera de StarSeed.
          {estado.abierto && <Button type="button" size="sm" variant="outline" className={BOTON} onClick={() => void hacer((p) => reconciliar(brainId, p))}>Terminar</Button>}
        </div>
      )}
      {!!estado?.ajenos && <p className="text-xs leading-relaxed text-amber-200">{estado.ajenos} memoria(s) vienen de una copia con otra contraseña. Se abren desde la propia memoria.</p>}
      {aviso && <p role="status" className={`text-xs ${aviso.ok ? "text-emerald-200" : "text-amber-200"}`}>{aviso.texto}</p>}
      <details className="text-xs leading-relaxed text-white/60">
        <summary className="cursor-pointer">Qué protege y qué no</summary>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>Se cifra el texto de las memorias. Los nombres, las fechas, los tamaños y las etiquetas siguen a la vista.</li>
          <li>Las copias hechas antes de cifrar, y el historial de versiones de Google Drive, pueden conservar el texto en claro.</li>
          <li>Las notas del Hub y los archivos de la cuenta que no pertenecen a ningún cerebro no se cifran aquí.</li>
          <li>Si pierdes la contraseña y el código de recuperación, lo cifrado no se puede recuperar.</li>
        </ul>
      </details>
    </section>
  );
}

/** En lugar del editor cuando una memoria está cerrada (o dañada) en esta neurona. */
export function AvisoCifrado({ marca, onAbierto }: { marca: MarcaCifrado; onAbierto?: () => void }) {
  const [secreto, setSecreto] = useState("");
  const [recordar, setRecordar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (marca.estado === "danado") {
    return (
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100">
        <TriangleAlert className="h-4 w-4 shrink-0" />Esta memoria cifrada está dañada o alguien la cambió: no se puede abrir. Se conserva tal cual; restáurala desde una copia.
      </p>
    );
  }
  const abrir = async () => {
    setOcupado(true); setError(null);
    const r = await desbloquear([marca], secreto, recordar).catch(() => ({ abiertos: 0 }));
    setOcupado(false);
    if (r.abiertos === 0) { setError("La contraseña o el código no es correcto."); return; }
    setSecreto("");
    onAbierto?.();
  };
  return (
    <form className="space-y-3 rounded-xl border border-white/15 bg-black/30 p-3 text-white" onSubmit={(e) => { e.preventDefault(); void abrir(); }}>
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Lock className="h-4 w-4 shrink-0" />Memoria cifrada y cerrada en esta neurona</p>
      <CampoSecreto id={`abrir-${marca.llave}`} etiqueta="Contraseña o código de recuperación" valor={secreto} onCambio={setSecreto} />
      <Recordar id={`recordar-${marca.llave}`} valor={recordar} onCambio={setRecordar} />
      {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
      <Button type="submit" size="sm" className={BOTON} disabled={!secreto || ocupado}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />}Abrir</Button>
    </form>
  );
}
