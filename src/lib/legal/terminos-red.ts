/**
 * Términos de la red StarSeed OS: uso del sistema y política de cada área (INT1222).
 * Única fuente: los leen la guía de introducción, el formulario de crear cuenta, `/terminos` y `/privacidad`.
 * Solo dice lo que el sistema hace hoy. Al cambiar algo que afecte a quien ya aceptó, sube `VERSION_TERMINOS_RED`:
 * el id del aviso lleva la versión y la aceptación se vuelve a pedir.
 *
 * Decidido por Maggasukha (22-12): valen las leyes locales de cada persona y por la red responde la red misma. Sin fijar
 * entidad, país ni edad. No lo ha revisado un profesional del derecho (`architecture/internet-gratuito-malla-1222.md` §10).
 */
import { TERMINOS as TERMINOS_INTERNET_GRATUITO } from "@/lib/malla/internet-gratuito/ajustes";

export const VERSION_TERMINOS_RED = 1;
export const FECHA_TERMINOS_RED = { iso: "2026-12-22", texto: "22 de diciembre de 2026" } as const;
export const CONTACTO_RED = "fundacionstarseed@gmail.com";
/** Marca en la cuenta (`avisos-cuenta`): «hecho» = aceptados. */
export const AVISO_TERMINOS_RED = `terminos.red.v${VERSION_TERMINOS_RED}`;

export interface SeccionTerminos {
  id: string;
  titulo: string;
  puntos: readonly string[];
}

export const SECCIONES_TERMINOS: readonly SeccionTerminos[] = [
  {
    id: "uso",
    titulo: "Uso del sistema",
    puntos: [
      "StarSeed OS es un sistema operativo social en desarrollo y de código abierto (licencia AGPL‑3.0). Se ofrece tal cual: puede fallar, cambiar o dejar de estar disponible un rato. Guarda copia de lo importante.",
      "Úsalo para crear, aprender, organizarte y ayudar. No lo uses para dañar, engañar, acosar, suplantar a otra persona, espiar, enviar correo basura, atacar aparatos o hacer algo ilegal donde vives.",
      "Explorar sin cuenta también es usar el sistema: te aplica este apartado, el de convivencia y el del área que uses.",
      "Respeta las leyes del lugar donde estés: valen para todo lo que haces aquí, también para la edad mínima. Si eres menor de edad, úsalo con el permiso y la compañía de la persona adulta responsable de ti.",
      "Por la red responde la red misma: las personas, grupos y nodos que la forman, con sus votaciones y su mediación. Cada persona responde por lo que hace con su cuenta.",
    ],
  },
  {
    id: "cuenta",
    titulo: "Tu cuenta y tus perfiles",
    puntos: [
      "Tu cuenta es privada y es la que responde por lo que haces. Tus perfiles son tus caras públicas y puedes tener varios.",
      "Cuida tu contraseña. Si crees que alguien entró en tu cuenta, cámbiala y avísanos.",
      "Un perfil artístico o con seudónimo está bien. Hacerte pasar por otra persona, no.",
      "Una persona, una voz: no crees cuentas para votar más de una vez.",
    ],
  },
  {
    id: "privacidad",
    titulo: "Tus datos y tu privacidad",
    puntos: [
      "Tus datos son tuyos. No se venden ni se usan para publicidad.",
      "Lo que guardas en tu cuenta está en la base de datos de StarSeed OS (Supabase) y la web se sirve desde Vercel. Parte de lo que haces se queda solo en tu aparato.",
      "Los mensajes que pasan por la nube solo los pueden abrir los miembros del chat, pero hoy no van cifrados de extremo a extremo: no mandes contraseñas ni datos bancarios. Lo que viaja directo entre tus aparatos por la malla va cifrado.",
      "Lo que publicas en un perfil, página o grupo abierto lo puede ver cualquiera.",
      `Para recibir una copia de tus datos o borrar tu cuenta, escribe a ${CONTACTO_RED}.`,
    ],
  },
  {
    id: "politica",
    titulo: "Política",
    puntos: [
      "Cada quien propone, debate y vota por sí mismo. Los votos son públicos: se ve quién votó qué.",
      "Puedes delegar tu voto por tema y retirarlo cuando quieras. Comprar, vender o forzar votos va contra estos términos.",
      "Solo se ejecuta lo que cumple el tiempo, la participación y el umbral de su propuesta, y ninguna propuesta puede quitar los derechos básicos de nadie.",
      "Estas decisiones organizan la red StarSeed. No sustituyen a las leyes ni a las elecciones de tu país.",
    ],
  },
  {
    id: "educacion",
    titulo: "Educación",
    puntos: [
      "Comparte lo que sepas, cita tus fuentes y corrige lo que esté mal.",
      "Las insignias reconocen lo aprendido dentro de la red. No son títulos oficiales.",
      "El contenido de salud, legal o de dinero es para aprender. Para decidir, consulta a un profesional.",
    ],
  },
  {
    id: "cultura",
    titulo: "Cultura",
    puntos: [
      "Lo que creas sigue siendo tuyo. Al publicarlo permites que StarSeed OS lo guarde, lo muestre y lo comparta por referencia con tu nombre, hasta que lo borres.",
      "Publica solo lo tuyo o lo que tengas permiso de usar, y di la autoría.",
      "Marca el contenido sensible y di cuándo algo está hecho con inteligencia artificial si puede confundirse con algo real.",
      "En encuentros y directos, pide permiso antes de grabar o publicar a otras personas.",
    ],
  },
  {
    id: "grupos",
    titulo: "Grupos, comunidades y páginas",
    puntos: [
      "Cada grupo puede tener reglas propias, que se suman a estas y no pueden contradecirlas.",
      "Quien administra cuida del grupo, no es dueño de su gente: puedes salir cuando quieras.",
      "Un grupo democrático decide sus cambios votando. Lo que comparte un grupo lo ven sus miembros, y si es público, cualquiera.",
    ],
  },
  {
    id: "libreria",
    titulo: "Librería, apps y diseños compartidos",
    puntos: [
      "Cada app, repositorio o diseño tiene su autoría y su licencia: respétalas.",
      "Revisa qué permisos pide algo antes de instalarlo. Lo compartido se revisa por reglas automáticas, y eso no garantiza que esté libre de fallos.",
      "No publiques programas dañinos ni que oculten lo que hacen. Los reportes son privados y llegan a quien mantiene esa versión.",
    ],
  },
  {
    id: "astraura",
    titulo: "Astraura, agentes e inteligencia artificial",
    puntos: [
      "Astraura puede equivocarse. Revisa lo que te diga antes de decidir algo importante.",
      "Si eliges un modelo externo, lo que escribas llega a ese proveedor y vale su política. Con un modelo local, se queda en tu aparato.",
      "Lo que hagan tus agentes en tu nombre es responsabilidad tuya. Los permisos que les das se ven y se pueden retirar.",
      "Astraura puede enviarte sugerencias en Notificaciones. Solo las publica en un chat, grupo o página si tú lo activas ahí.",
    ],
  },
  {
    id: "malla",
    titulo: "Malla e internet gratuito",
    puntos: [
      "La malla entre tus aparatos funciona con tu cuenta. El internet gratuito es aparte: está apagado hasta que lo aceptas.",
      ...TERMINOS_INTERNET_GRATUITO,
      "Quien se conecta al Wi‑Fi gratuito acepta usarlo sin dañar a otros. No se guarda por dónde navega nadie, y al ser un Wi‑Fi abierto conviene usar webs con candado (HTTPS).",
    ],
  },
  {
    id: "convivencia",
    titulo: "Convivencia y conflictos",
    puntos: [
      "Trata a los demás con respeto. No se admite el acoso, el odio, las amenazas ni publicar datos privados de otra persona. Con contenido sexual de menores, tolerancia cero.",
      "Los conflictos se resuelven con mediación en los Círculos de Paz, para reparar el daño y no para castigar.",
      "Lo ilegal o que ponga a alguien en peligro se puede retirar de inmediato mientras se revisa.",
      "Si ves algo así, usa «Reportar». Si hay peligro inmediato, llama primero a emergencias.",
    ],
  },
  {
    id: "cambios",
    titulo: "Cambios y salida",
    puntos: [
      "Si estos términos cambian en algo que te afecte, se te vuelve a pedir que los aceptes.",
      "Puedes dejar StarSeed OS cuando quieras.",
      `Dudas, reclamos o avisos de derechos de autor: ${CONTACTO_RED}.`,
    ],
  },
];

export function seccionTerminos(id: string): SeccionTerminos {
  const s = SECCIONES_TERMINOS.find((x) => x.id === id);
  if (!s) throw new Error(`terminos-red: falta el apartado «${id}»`);
  return s;
}
