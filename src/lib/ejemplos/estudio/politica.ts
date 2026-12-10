// src/lib/ejemplos/estudio/politica.ts
// Datos de ejemplo de Política para grabar (EJM1207F): propuestas en cada
// estado, una decisión que solo se ejecuta si cumple tiempo + participación +
// umbral, delegación líquida, reunión con acta y contador, y presupuesto
// editable entre dos perfiles. Todo ficticio y marcado «ejemplo» (§2).
// Los datos del mundo (pluviosidad, autoconsumo) son reales y llevan fuente.

import type { Proposal, ProposalVote } from "@/lib/governance/types";
import { evaluate, tally } from "@/lib/governance/engine";
import { computeEffectiveWeights, type Delegation } from "@/lib/governance/delegations";
import { perfilesEstudio } from "./perfiles";
import type { DecisionDemocratica, PresupuestoComun, ReunionEstudio } from "./tipos";

const DIA = 86_400_000;
const AHORA = Date.now();
const iso = (dias: number): string => new Date(AHORA + dias * DIA).toISOString();
const nombrePerfil = (id: string): string => perfilesEstudio.find((p) => p.id === id)?.nombre ?? id;

export const CENSO_EJEMPLO = 47;
export const TEMA_EJEMPLO = "community:centro-social-semilla";

function params(extra: { minParticipants: number; minPercent: number; threshold: number; dias: number }) {
  return {
    votingMinutes: extra.dias * 24 * 60,
    minParticipants: extra.minParticipants,
    minPercent: extra.minPercent,
    threshold: extra.threshold,
    urgency: "normal" as const,
    votingEndsAt: iso(extra.dias),
    meritWeighting: { enabled: false },
  };
}

const base = (p: Partial<Proposal> & Pick<Proposal, "id" | "title" | "description" | "status">): Proposal => ({
  scope: "community",
  scope_ref: "centro-social-semilla",
  author: "perfil-carlos-mendez",
  kind: "decision",
  options: [],
  attachments: [],
  command: null,
  params: params({ minParticipants: 15, minPercent: 30, threshold: 55, dias: 7 }),
  result: null,
  created_at: iso(-3),
  ...p,
});

// ── Propuestas en cada estado (open, passed, executed, rejected, expired, failed)
export const propuestasEstudio: Proposal[] = [
  base({
    id: "ejm-prop-agua",
    title: "Captación de agua de lluvia en el centro social",
    description:
      "Instalar dos aljibes de 5 000 L con filtro de primera lluvia en la azotea para riego y limpieza. La pluviosidad media de València ronda los 430 mm/año (AEMET), suficiente para cubrir el riego del huerto en primavera.",
    status: "open",
    options: [
      { id: "si", label: "Sí, en dos fases" },
      { id: "parcial", label: "Solo la primera fase" },
      { id: "no", label: "No, priorizar la cooperativa solar" },
    ],
    params: params({ minParticipants: 8, minPercent: 15, threshold: 55, dias: 5 }),
    created_at: iso(-2),
  }),
  base({
    id: "ejm-prop-solar",
    title: "Cooperativa solar comunitaria (autoconsumo colectivo)",
    description:
      "Constituir una comunidad energética de autoconsumo compartido en la cubierta. El reparto entre participantes y excedentes está regulado en el RD 244/2019 (IDAE).",
    status: "passed",
    author: "perfil-ana-garcia",
    options: [
      { id: "coop", label: "Cooperativa" },
      { id: "asoc", label: "Asociación sin ánimo de lucro" },
      { id: "estudio", label: "Encargar un estudio previo" },
    ],
    params: params({ minParticipants: 20, minPercent: 40, threshold: 60, dias: 14 }),
    created_at: iso(-25),
    resolved_at: iso(-4),
    result: { winningChoice: "coop", reason: "Aprobada con el 74 % para la opción líder." },
  }),
  base({
    id: "ejm-prop-compostaje",
    title: "Ampliar el compostaje comunitario al barrio",
    description: "Duplicar las composteras y recoger la fracción orgánica de tres calles con una bicicleta de carga. La materia orgánica recogida por separado permite producir compost aplicable en el huerto (directivas europeas de residuos).",
    status: "executed",
    author: "perfil-carlos-mendez",
    options: [
      { id: "si", label: "Sí, ampliar a 12 composteras" },
      { id: "no", label: "No, mantener el programa actual" },
    ],
    params: params({ minParticipants: 12, minPercent: 25, threshold: 50, dias: 7 }),
    created_at: iso(-40),
    resolved_at: iso(-28),
    executed_at: iso(-26),
    result: { winningChoice: "si", execution: { status: "en_ejecucion", progress: 65 } },
  }),
  base({
    id: "ejm-prop-fablab-nocturno",
    title: "Abrir el FabLab dos noches entre semana",
    description: "Permitir el uso nocturno del FabLab hasta las 23:00 con turno voluntario. El debate vecinal mostró preocupación por el ruido y el gasto energético.",
    status: "rejected",
    options: [
      { id: "si", label: "Sí, abrir hasta las 23:00" },
      { id: "no", label: "No, cerrar a las 21:00 como ahora" },
    ],
    params: params({ minParticipants: 15, minPercent: 30, threshold: 55, dias: 7 }),
    created_at: iso(-20),
    resolved_at: iso(-13),
    result: { winningChoice: "no", reason: "La opción líder alcanzó el 38 % (umbral 55 %)." },
  }),
  base({
    id: "ejm-prop-presupuesto-participativo",
    title: "Presupuesto participativo del trimestre",
    description: "Reservar 1 200 € del fondo común para que cada grupo proponga una mejora menor y la asamblea elija dos proyectos.",
    status: "expired",
    options: [
      { id: "si", label: "Sí, reservar 1 200 €" },
      { id: "no", label: "No, destinarlo a la reserva" },
    ],
    params: params({ minParticipants: 20, minPercent: 40, threshold: 50, dias: 7 }),
    created_at: iso(-18),
    resolved_at: iso(-11),
    result: { reason: "Sin quórum: 9 participantes, se requerían 20." },
  }),
  base({
    id: "ejm-prop-red-mesh-fallo",
    title: "Instalar un nodo mesh en la azotea hermana",
    description: "Colocar un repetidor mesh para enlazar el centro con la comunidad hermana. La instalación se detuvo por falta de permiso de la propiedad vecina.",
    status: "failed",
    options: [{ id: "si", label: "Sí, instalar el nodo" }],
    params: params({ minParticipants: 10, minPercent: 20, threshold: 50, dias: 7 }),
    created_at: iso(-30),
    resolved_at: iso(-22),
    executed_at: iso(-22),
    result: { winningChoice: "si", command: { ok: false, detail: "Sin permiso de la comunidad de vecinos para la antena." } },
  }),
  base({
    id: "ejm-prop-mapa-huerto",
    title: "[Mapa] Huerto comunitario de Benimaclet",
    description: "Zona propuesta para el huerto en azotea y sus accesos. Radio aproximado de 120 m desde el centro social.",
    status: "open",
    kind: "map_zone",
    params: params({ minParticipants: 10, minPercent: 20, threshold: 50, dias: 10 }),
    created_at: iso(-1),
    command: {
      type: "custom",
      payload: {
        mapZone: {
          name: "Huerto comunitario de Benimaclet",
          zoneKind: "comunidad",
          geometry: { kind: "circle", center: [39.4798, -0.3521], radiusM: 120 },
        },
      },
    },
  }),
];

export const propuestaPorId = (id: string): Proposal | undefined =>
  propuestasEstudio.find((p) => p.id === id);

// ── Votos de ejemplo sobre la propuesta de agua (abierta) ───────────────────
const voto = (voter: string, choice: string, diasAtras: number): ProposalVote => ({
  proposal_id: "ejm-prop-agua",
  voter,
  choice,
  weight: 1,
  comment: null,
  created_at: iso(-diasAtras),
  display_name: nombrePerfil(voter),
});

export const votosEjemploAgua: ProposalVote[] = [
  voto("perfil-ana-garcia", "si", 2),
  voto("perfil-mohamed-ali", "si", 2),
  voto("perfil-yuki-tanaka", "si", 1),
  voto("perfil-fatima-zahra", "parcial", 1),
  voto("perfil-lukas-weber", "si", 1),
  voto("perfil-sofia-rodriguez", "parcial", 0),
  voto("perfil-amara-okonkwo", "si", 0),
  voto("perfil-thomas-nguyen", "no", 0),
  voto("perfil-elena-kovacs", "si", 0),
  // María Silva delega en Ana García para energía/agua: no vota directo,
  // su voz se suma a la de Ana solo si Ana vota (voto líquido, sin doble conteo).
];

// ── Delegación líquida de ejemplo (revocable, con caducidad obligatoria) ────
export const delegacionesEjemplo: Delegation[] = [
  {
    id: "ejm-del-maria-ana-agua",
    delegator_user: "perfil-maria-silva",
    delegate_user: "perfil-ana-garcia",
    topic: TEMA_EJEMPLO,
    scope: "community",
    scope_ref: "centro-social-semilla",
    created_at: iso(-6),
    expires_at: iso(24),
    revoked_at: null,
  },
  {
    id: "ejm-del-david-lukas-mesh",
    delegator_user: "perfil-david-oheneba",
    delegate_user: "perfil-lukas-weber",
    topic: "group:fablab-repaircafe-centro",
    scope: "group",
    scope_ref: "fablab-repaircafe-centro",
    created_at: iso(-4),
    expires_at: iso(56),
    revoked_at: null,
  },
];

/** Pesos efectivos con delegación: Ana García representa 2 voces en energía/agua. */
export function pesosEfectivosEjemplo(): Record<string, number> {
  return computeEffectiveWeights(votosEjemploAgua, delegacionesEjemplo);
}

// ── Decisión que solo se ejecuta si cumple las tres puertas ────────────────
// Replica, de forma pura y comprobable, la evaluación del motor real
// (evaluate/tally en src/lib/governance/engine.ts): tiempo vencido,
// participación/quórum y umbral. Con los votos de ejemplo la propuesta de agua
// sigue «abierta» hasta que vence el plazo; al vencer, aprueba.
/** La propuesta de agua, con el plazo ya vencido, para enseñar la puerta del tiempo. */
export function propuestaAguaVencida(): Proposal {
  const p = propuestasEstudio[0];
  return { ...p, params: { ...p.params, votingEndsAt: iso(-1) } };
}

/** Evaluación pura (sin Supabase) con delegación aplicada y censo de ejemplo. */
export function evaluarAgua(vencida: boolean) {
  const propuesta = vencida ? propuestaAguaVencida() : propuestasEstudio[0];
  const delegaciones = delegacionesEjemplo;
  const recuento = tally(propuesta, votosEjemploAgua, CENSO_EJEMPLO, delegaciones);
  const evaluacion = evaluate(propuesta, votosEjemploAgua, null, CENSO_EJEMPLO, delegaciones);
  return { propuesta, recuento, evaluacion };
}

export const decisionEjemplo: DecisionDemocratica = {
  id: "ejm-dec-agua",
  propuestaId: "ejm-prop-agua",
  titulo: "Captación de agua de lluvia en el centro social",
  estado: "aprobada",
  fechaDecision: iso(-1),
  participacion: { total: 9, porcentaje: 19 },
  resultado: [
    { opcion: "Sí, en dos fases", votos: 7, porcentaje: 88 },
    { opcion: "Solo la primera fase", votos: 2, porcentaje: 13 },
    { opcion: "No, priorizar la cooperativa solar", votos: 1, porcentaje: 13 },
  ],
  delegaciones: [
    {
      delegante: "María Silva",
      delegado: "Ana García",
      tema: "Energía y agua de la comunidad",
      fecha: iso(-6),
      caduca: iso(24),
    },
  ],
  mandato: {
    responsable: "Carlos Méndez",
    estado: "en_ejecucion",
    avances: [
      { fecha: iso(-20), nota: "Medición de la cubierta y presupuesto de canaletas.", progreso: 20 },
      { fecha: iso(-9), nota: "Primer aljibe instalado; falta el filtro de primera lluvia.", progreso: 55 },
    ],
  },
  ejemplo: true,
  idEjemplo: "ejm-dec-agua",
};

// ── Reunión con orden del día, acta, acuerdos, tareas y contador ────────────
export const reunionEjemplo: ReunionEstudio = {
  id: "ejm-reunion-asamblea",
  titulo: "Asamblea mensual del Centro Social Semilla",
  fecha: iso(-7),
  duracionMin: 120,
  lugar: "Sala de reuniones del centro social (Benimaclet, València)",
  asistentes: [
    "Ana García",
    "Mohamed Ali",
    "Yuki Tanaka",
    "Carlos Méndez",
    "Fatima Zahra",
    "Lukas Weber",
    "Sofía Rodríguez",
    "Amara Okonkwo",
    "Thomas Nguyen",
    "Elena Kovacs",
    "David Oheneba",
    "María Silva",
  ],
  ordenDelDia: [
    { orden: 1, titulo: "Aprobación del acta anterior", descripcion: "Lectura y aprobación del acta de la asamblea anterior.", responsable: "María Silva", duracionEstimadaMin: 5, estado: "hecho" },
    { orden: 2, titulo: "Estado del agua de lluvia y la cooperativa solar", descripcion: "Seguimiento de las dos propuestas de infraestructura en curso.", responsable: "Carlos Méndez", duracionEstimadaMin: 25, estado: "hecho" },
    { orden: 3, titulo: "Presupuesto participativo y fondo común", descripcion: "Repaso de la línea de presupuesto antes de la votación.", responsable: "María Silva", duracionEstimadaMin: 20, estado: "hecho" },
    { orden: 4, titulo: "Calendario de talleres del próximo trimestre", descripcion: "Turnos del FabLab, la cocina abierta y la ludoteca.", responsable: "Sofía Rodríguez", duracionEstimadaMin: 15, estado: "pendiente" },
  ],
  acuerdos: [
    {
      punto: 2,
      descripcion: "Seguir adelante con la captación de agua de lluvia en dos fases, empezando por los aljibes.",
      tipo: "decision",
      votacion: { si: 9, no: 1, abstencion: 2 },
    },
    {
      punto: 3,
      descripcion: "Revisar la partida de energía con Ana García y María Silva antes de la próxima asamblea.",
      tipo: "compromiso",
    },
  ],
  tareas: [
    { id: "ejm-tar-1", acuerdoId: 2, descripcion: "Pedir presupuesto de canaletas y filtro de primera lluvia.", responsable: "Carlos Méndez", fechaLimite: iso(7), estado: "en_curso" },
    { id: "ejm-tar-2", acuerdoId: 3, descripcion: "Preparar la tabla de presupuesto del trimestre para la asamblea.", responsable: "María Silva", fechaLimite: iso(10), estado: "pendiente" },
    { id: "ejm-tar-3", acuerdoId: 1, descripcion: "Publicar el acta aprobada en el tablón del centro.", responsable: "Sofía Rodríguez", fechaLimite: iso(-5), estado: "hecha" },
  ],
  acta:
    "Acta de la asamblea mensual. Se aprueba el acta anterior. Carlos Méndez presenta el avance de la captación de agua de lluvia (medición de cubierta y primer presupuesto) y Ana García el borrador de estatutos de la cooperativa solar. Se acuerda seguir con el agua en dos fases (9 síes, 1 no, 2 abstenciones) y revisar la partida de energía antes de la próxima asamblea. Queda pendiente el calendario de talleres por falta de tiempo.",
  ejemplo: true,
  idEjemplo: "ejm-reunion-asamblea",
};

/** Contador de asistencia/votos de la reunión (bloque «contador» de un programa). */
export const contadorReunionEjemplo = {
  titulo: "Asistencia y manos levantadas",
  inicial: 12,
  unidad: "personas",
  nota: "12 personas presentes al abrir la asamblea; el contador se usa para dejar constancia del quórum en el acta.",
};

// ── Presupuesto común editable entre dos perfiles ───────────────────────────
let contadorLinea = 0;
export function nuevaLineaPresupuesto(categoria: string, concepto: string): PresupuestoComun["lineas"][number] {
  contadorLinea += 1;
  return {
    id: `ejm-pres-linea-${contadorLinea}`,
    categoria,
    concepto,
    ingresos: 0,
    gastos: 0,
    saldo: 0,
    nota: "",
    ejemplo: true,
    idEjemplo: `ejm-pres-linea-${contadorLinea}`,
  };
}

export const presupuestoEjemplo: PresupuestoComun = {
  periodo: "Trimestre actual (ejemplo)",
  totalIngresos: 11_760,
  totalGastos: 9_440,
  saldoFinal: 2_320,
  actualizado: iso(-2),
  ejemplo: true,
  idEjemplo: "ejm-presupuesto-2026-t4",
  lineas: [
    { id: "ejm-pres-cuotas", categoria: "Cuotas", concepto: "Cuotas mensuales de las personas socias", ingresos: 8_400, gastos: 0, saldo: 8_400, nota: "47 personas con cuota al día.", ejemplo: true, idEjemplo: "ejm-pres-cuotas" },
    { id: "ejm-pres-talleres", categoria: "Actividades", concepto: "Aportaciones a talleres (precio libre)", ingresos: 2_160, gastos: 620, saldo: 1_540, nota: "Materiales de los talleres de cocina y FabLab.", ejemplo: true, idEjemplo: "ejm-pres-talleres" },
    { id: "ejm-pres-merch", categoria: "Otras", concepto: "Venta de conservas y excedentes del huerto", ingresos: 1_200, gastos: 280, saldo: 920, nota: "Conservas de la cocina abierta.", ejemplo: true, idEjemplo: "ejm-pres-merch" },
    { id: "ejm-pres-energia", categoria: "Infraestructura", concepto: "Electricidad y mantenimiento de la red mesh", ingresos: 0, gastos: 4_180, saldo: -4_180, nota: "Factura eléctrica y repetidores mesh.", ejemplo: true, idEjemplo: "ejm-pres-energia" },
    { id: "ejm-pres-alquiler", categoria: "Espacio", concepto: "Alquiler y suministros del local", ingresos: 0, gastos: 3_360, saldo: -3_360, nota: "Local cedido con gastos de comunidad incluidos.", ejemplo: true, idEjemplo: "ejm-pres-alquiler" },
    { id: "ejm-pres-materiales", categoria: "Infraestructura", concepto: "Materiales del huerto y compostaje", ingresos: 0, gastos: 1_000, saldo: -1_000, nota: "Sustrato, semillas y herramientas.", ejemplo: true, idEjemplo: "ejm-pres-materiales" },
  ],
};

/** Recalcula totales y saldos desde las líneas (puro, para demostrar la edición entre perfiles). */
export function recalcularPresupuesto(lineas: PresupuestoComun["lineas"]): PresupuestoComun {
  const conSaldo = lineas.map((l) => ({ ...l, saldo: l.ingresos - l.gastos }));
  const totalIngresos = conSaldo.reduce((s, l) => s + l.ingresos, 0);
  const totalGastos = conSaldo.reduce((s, l) => s + l.gastos, 0);
  return { ...presupuestoEjemplo, lineas: conSaldo, totalIngresos, totalGastos, saldoFinal: totalIngresos - totalGastos };
}

/** Dos perfiles que editan el presupuesto en la grabación: tesorería y coordinación. */
export const editoresPresupuestoEjemplo = [
  { perfilId: "perfil-maria-silva", nombre: "María Silva", rol: "Tesorería · ajusta ingresos de cuotas y talleres" },
  { perfilId: "perfil-carlos-mendez", nombre: "Carlos Méndez", rol: "Infraestructura · ajusta gastos de energía y materiales" },
];


