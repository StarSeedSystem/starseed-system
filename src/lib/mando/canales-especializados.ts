export type IdCanalEspecializado = "principal" | "general" | "audiovisual" | "contactos";

export type IdPestanaDireccion =
    | "todo"
    | "direccion"
    | "conversacion"
    | "informes"
    | "enjambre"
    | "usos";

export type CategoriaHerramientaCanal =
    | "diseno"
    | "audiovisual"
    | "sintesis"
    | "alcance"
    | "orquestacion"
    | "eficiencia"
    | "almacenamiento";

export interface HerramientaCanal {
    id: string;
    nombre: string;
    categoria: CategoriaHerramientaCanal;
    regla?: string;
}

export interface AccionRapidaCanal {
    id: string;
    etiqueta: string;
    plantilla: string;
    descripcion: string;
}

export interface MedioCanal {
    telegram?: string;
    hermes?: string;
    antigravity_cli?: string;
    claude_cowork?: boolean;
    claude_cli?: boolean;
    codex?: boolean;
    astraura_neurona?: string;
    metagenesis_localhost?: boolean;
    espejo_jsonl?: boolean;
}

export interface NodoCanal {
    nombre: string;
    rol: string;
    sistema: "mac" | "a1" | "oracle" | "maggabox" | "magga" | "otros";
}

export interface PerfilCanalEspecializado {
    id: IdCanalEspecializado;
    nombre: string;
    nombreCorto: string;
    descripcion: string;
    botTelegram: string;
    botNombre: string;
    puenteAstraura: "genesis" | "hermes-avisos" | "peticiones";
    sesionHermesTitulo: string;
    rol: string;
    capacidades: string[];
    herramientas: HerramientaCanal[];
    reglasClave: string[];
    accionesRapidas: AccionRapidaCanal[];
    tono: "violet" | "sky" | "emerald" | "amber";
    medios: MedioCanal;
    nodos: NodoCanal[];
}

export interface PerfilPestanaDireccion {
    id: IdPestanaDireccion;
    titulo: string;
    enfoque: string;
    herramientas: string[];
    atajos: { etiqueta: string; plantilla: string }[];
}

export const ORDEN_CANALES_ESPECIALIZADOS: readonly IdCanalEspecializado[] = [
    "principal",
    "general",
    "audiovisual",
    "contactos",
] as const;

export const PERFILES_CANALES: Record<IdCanalEspecializado, PerfilCanalEspecializado> = {
    principal: {
        id: "principal",
        nombre: "Dirección principal",
        nombreCorto: "Principal",
        descripcion:
            "Canal presidente sincronizado entre MetaGenesis, Astraura › Genesis, Hermes, Antigravity y Telegram Maggacortex.",
        botTelegram: "@starseed_neurocortex_bot",
        botNombre: "Maggacortex",
        puenteAstraura: "genesis",
        sesionHermesTitulo: "Dirección MetaGenesis",
        rol: "Estrategia, arquitectura, relevo del Director presidente, medidores y economía de modelos.",
        capacidades: [
            "Cadena automática de dirección (Claude, Hermes, Antigravity, Codex y flota gratuita)",
            "Supervisión de medidores en vivo, salud de nodos y decisiones con Jev y Laya/Colibrí",
            "Descarga verificada hacia Maggabox P2P y respaldo en Google Drive sin saturar la Mac",
            "Autorización de pasos manuales, publicaciones y contratos entre olas",
        ],
        herramientas: [
            { id: "jev", nombre: "Jev (veredictos.py)", categoria: "eficiencia" },
            { id: "laya", nombre: "Laya / Colibrí (:4480)", categoria: "eficiencia" },
            { id: "maggabox", nombre: "Maggabox P2P (starseed-nodo-1)", categoria: "almacenamiento" },
            { id: "drive", nombre: "Espejo Drive", categoria: "almacenamiento" },
            { id: "grafo", nombre: "GitNexus (grafo-codigo)", categoria: "orquestacion" },
            { id: "presidente", nombre: "Director presidente", categoria: "orquestacion" },
        ],
        reglasClave: [
            "Cada respuesta aquí se espeja en Astraura › Genesis, Hermes y Telegram Maggacortex.",
            "Usar la pirámide gratuita y Jev antes de escalar a modelos de pago.",
        ],
        accionesRapidas: [
            {
                id: "diagnostico-principal",
                etiqueta: "Estado integral",
                plantilla:
                    "Dame un resumen ejecutivo del estado actual de MetaGenesis, olas activas, medidores críticos y uso de disco entre Mac y Maggabox.",
                descripcion: "Diagnóstico completo desde la dirección principal.",
            },
            {
                id: "revisar-jev",
                etiqueta: "Auditar bloqueadas (Jev)",
                plantilla:
                    "Analiza con veredictos.py (Jev) las tareas bloqueadas o atascadas y propón qué aprobar, soltar o reasignar sin gastar cuota.",
                descripcion: "Triaje económico con Jev.",
            },
            {
                id: "aliviar-maggabox",
                etiqueta: "Aliviar almacenamiento",
                plantilla:
                    "Revisa qué artefactos pesados conviene mover al almacenamiento P2P de Maggabox o Google Drive con verificación SHA-256.",
                descripcion: "Descarga segura hacia Maggabox.",
            },
        ],
        tono: "violet",
        medios: {
            telegram: "TELEGRAM_MAGGACORTEX_BOT_TOKEN",
            hermes: "Dirección MetaGenesis",
            antigravity_cli: "antigravity_chat_id_principal",
            claude_cowork: true,
            claude_cli: false,
            codex: true,
            astraura_neurona: "MaggaBook, Maggaboard, Maggaphone",
            metagenesis_localhost: true,
            espejo_jsonl: true,
        },
        nodos: [
            { nombre: "Mac", rol: "cartero, sincronizador, espejo", sistema: "mac" },
            { nombre: "A1 de Oracle", rol: "nube; escritura de Peticiones pendiente", sistema: "a1" },
            { nombre: "Maggabox", rol: "nodo Linux", sistema: "maggabox" },
            { nombre: "MaggaBook", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaboard", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaphone", rol: "neurona", sistema: "magga" },
        ],
    },
    general: {
        id: "general",
        nombre: "Dirección general",
        nombreCorto: "General",
        descripcion:
            "Sala operativa del enjambre sincronizada con Hermes y Telegram de enlaces operativos.",
        botTelegram: "@starseed_puente_bot",
        botNombre: "Enlace operativo de dirección",
        puenteAstraura: "hermes-avisos",
        sesionHermesTitulo: "StarSeed · Enlace general de dirección (chat oficial)",
        rol: "Operación del orquestador único, olas, puertas de verificación, worktrees y nodos.",
        capacidades: [
            "Control de colas, olas, aprobaciones y liberaciones con starseed-puente",
            "Supervisión de puertas: npx tsc --noEmit, Vitest y compilación remota en Oracle A1",
            "Saneamiento de sesiones (SES1113), límites de Supabase y limpieza segura de worktrees",
            "Comandos operativos rápidos: /estado, /agentes, /olas, /cola, /puertas, /aprobar",
        ],
        herramientas: [
            { id: "puente", nombre: "starseed-puente", categoria: "orquestacion" },
            { id: "orquestador", nombre: "starseed-enjambre.py", categoria: "orquestacion" },
            { id: "sanador", nombre: "Sanador SES1113", categoria: "eficiencia" },
            { id: "worktrees", nombre: "limpieza_worktrees.py", categoria: "almacenamiento" },
            { id: "supabase", nombre: "Vigilancia Supabase", categoria: "eficiencia" },
            { id: "reconstruir-a1", nombre: "reconstruir_mando.py (A1)", categoria: "orquestacion" },
        ],
        reglasClave: [
            "Un solo orquestador vivo a la vez y cero compilaciones pesadas en la Mac de 8 GB.",
            "Cualquier integración fuera del orquestador debe notificarse con starseed-puente integrada.",
        ],
        accionesRapidas: [
            {
                id: "estado-cola",
                etiqueta: "/estado del enjambre",
                plantilla: "/estado · Resume agentes escribiendo, tareas listas para aprobar y estado de puertas.",
                descripcion: "Consulta viva de agentes y puertas.",
            },
            {
                id: "limpiar-wt",
                etiqueta: "Revisar worktrees",
                plantilla: "Inspecciona worktrees integrados o cerrados en starseed-wt que se puedan limpiar de forma segura.",
                descripcion: "Auditoría de worktrees limpios.",
            },
            {
                id: "compilar-a1",
                etiqueta: "Compilar en A1",
                plantilla: "Verifica que tsc y vitest estén en verde y programa la compilación remota en el nodo A1.",
                descripcion: "Reconstrucción remota segura.",
            },
        ],
        tono: "sky",
        medios: {
            telegram: "TELEGRAM_BOT_TOKEN",
            hermes: "StarSeed · Enlace general de dirección (chat oficial)",
            antigravity_cli: "",
            claude_cowork: false,
            claude_cli: false,
            codex: false,
            astraura_neurona: "Todas las neuronas del enjambre",
            metagenesis_localhost: false,
            espejo_jsonl: false,
        },
        nodos: [
            { nombre: "A1 de Oracle", rol: "nube; escritura de Peticiones pendiente", sistema: "a1" },
            { nombre: "Maggabox", rol: "nodo Linux", sistema: "maggabox" },
        ],
    },
    audiovisual: {
        id: "audiovisual",
        nombre: "Producción audiovisual, diseño y promoción",
        nombreCorto: "Audiovisual y diseño",
        descripcion:
            "Estudio especializado en diseño profesional, vídeo, síntesis multiformato y promoción/contactos sincronizado con @StarSeed_Design_bot, Hermes, MetaGenesis y Astraura › Genesis.",
        botTelegram: "@StarSeed_Design_bot",
        botNombre: "Síntesis de producción StarSeed",
        puenteAstraura: "peticiones",
        sesionHermesTitulo:
            "StarSeed · Producción Audiovisual, Diseño y Promoción (@StarSeed_Design_bot)",
        rol: "Dirección de arte, DESIGN.md/Stitch, vídeo/motion/3D, NotebookLM (9 formatos) y difusión/contactos ALC1113.",
        capacidades: [
            "Diseño profesional: Stitch MCP, DESIGN.md, awesome-design-md, enhance-prompt, react:components, shadcn-ui y frontend-slides",
            "Producción audiovisual: Higgsfield (seedance-2.0 / veo-3, siempre como propuesta hasta aprobación), HyperFrames (claude-video-studio), Remotion y mac-blender",
            "Síntesis e investigación: NotebookLM (infografía, audio, vídeo, presentación, mapa mental, informe, cuestionario, tarjetas, tabla y Deep Research) y Google Drive",
            "Promoción y contactos (alcance): campañas ALC1113 / ALC-NICK-1116, borradores de contactos, MetaGeminis y publicación en canales con aprobación explícita",
        ],
        herramientas: [
            { id: "stitch", nombre: "Stitch MCP + DESIGN.md", categoria: "diseno" },
            { id: "awesome-design", nombre: "awesome-design-md + enhance-prompt", categoria: "diseno" },
            {
                id: "higgsfield",
                nombre: "Higgsfield (seedance-2.0 / veo-3)",
                categoria: "audiovisual",
                regla: "Solo borrador/propuesta hasta aprobación explícita de Maggasukha",
            },
            { id: "motion", nombre: "HyperFrames + Remotion + frontend-slides", categoria: "audiovisual" },
            { id: "blender", nombre: "mac-blender (3D)", categoria: "audiovisual" },
            { id: "notebooklm", nombre: "NotebookLM (9 formatos + Deep Research)", categoria: "sintesis" },
            { id: "drive-prod", nombre: "Drive producción (6 carpetas)", categoria: "sintesis" },
            {
                id: "alcance",
                nombre: "Promoción y contactos (ALC1113)",
                categoria: "alcance",
                regla: "Cero envíos sin aprobación explícita ni registro SHA-256",
            },
            { id: "metageminis", nombre: "MetaGeminis y PanelCanales", categoria: "alcance" },
        ],
        reglasClave: [
            "Higgsfield nunca ejecuta créditos sin aprobación previa (higgsfield_aprobado.py) ni genera el símbolo de StarSeed.",
            "Promoción y contactos (ALC1113): ningún mensaje sale a destinatarios externos sin aprobación explícita y SHA-256 en alcance.",
            "Deep Research aplica límite max_fuentes=25 y descarta temas marcados en temas_descartados.json.",
        ],
        accionesRapidas: [
            {
                id: "sistema-design",
                etiqueta: "Design System / Stitch",
                plantilla:
                    "Diseña una propuesta en formato DESIGN.md + prompt Stitch mejorado (sin imitar marcas ajenas y conservando el símbolo y tokens de StarSeed) para: ",
                descripcion: "Abre flujo de diseño profesional y Stitch.",
            },
            {
                id: "guion-audiovisual",
                etiqueta: "Propuesta de vídeo / Higgsfield",
                plantilla:
                    "Prepara guion técnico, storyboard por escenas y estimación de presupuesto (sin ejecutar aún; esperando aprobación de Maggasukha) para el vídeo: ",
                descripcion: "Guion y propuesta audiovisual controlada.",
            },
            {
                id: "campana-alcance",
                etiqueta: "Borrador de promoción / contactos",
                plantilla:
                    "Redacta un borrador de difusión y lista de contactos candidatos (protocolo ALC1113, sin enviar nada hasta recibir aprobación explícita) sobre: ",
                descripcion: "Campaña de alcance y difusión.",
            },
            {
                id: "pieza-notebooklm",
                etiqueta: "Síntesis NotebookLM",
                plantilla:
                    "Genera en NotebookLM (@StarSeed_Design_bot) usando las fuentes vigentes de StarSeed una pieza en formato [infografía | vídeo | presentación | audio | informe] sobre: ",
                descripcion: "Encargo multiformato en el A1.",
            },
        ],
        tono: "emerald",
        medios: {
            telegram: "TELEGRAM_SINTESIS_BOT_TOKEN",
            hermes: "StarSeed · Producción Audiovisual, Diseño y Promoción (@StarSeed_Design_bot)",
            antigravity_cli: "antigravity_chat_id_audiovisual",
            claude_cowork: false,
            claude_cli: false,
            codex: false,
            astraura_neurona: "Todas las neuronas de producción",
            metagenesis_localhost: true,
            espejo_jsonl: true,
        },
        nodos: [
            { nombre: "A1 de Oracle", rol: "nube; producción audiovisual", sistema: "a1" },
            { nombre: "Maggabox", rol: "nodo Linux", sistema: "maggabox" },
            { nombre: "MaggaBook", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaboard", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaphone", rol: "neurona", sistema: "magga" },
        ],
    },
    contactos: {
        id: "contactos",
        nombre: "Contactos y difusión",
        nombreCorto: "Contactos",
        descripcion:
            "Canal especializado en contactos, difusión, expansión y búsqueda de activistas para desarrollar StarSeed. Mensajes empáticos, carismáticos y personalizados con recuerdo y notas activas, listas con estados y prospectos de cada vínculo, sincronizado con Telegram, Hermes, MetaGenesis y Astraura › Genesis.",
        botTelegram: "@StarSeed_Contactos_bot",
        botNombre: "Contactos y difusión",
        puenteAstraura: "peticiones",
        sesionHermesTitulo: "StarSeed · Contactos y difusión",
        rol: "Contactos, difusión, expansión y búsqueda de activistas; redacción empática, seguimiento de vínculos con estados y notas, enrutamiento de peticiones de contacto desde otros canales.",
        capacidades: [
            "Búsqueda de referencias afines: activistas, proyectos, comunidades, desarrolladores y organizaciones con cualquier enfoque, sin repetir contactos previos",
            "Análisis de contexto y vídeo: contenido público, propósitos, proyectos y redes; transcripción, resumen y puntos de resonancia con StarSeed",
            "Redacción empática y personalizada: ≤ 220 palabras, estilo de la persona y el medio, cada afirmación con fuente y enlaces actualizados",
            "Seguimiento de vínculos: listas con estados (descubierto → investigado → prospecto → borrador → aprobado → enviado → respondió → en conversación → colabora; laterales: en pausa, no interesa, baja), notas activas y recuerdo completo",
            "Enrutamiento exclusivo: peticiones de contacto de otros canales pasan aquí y el origen recibe confirmación",
        ],
        herramientas: [
            { id: "agente-alcance", nombre: "Agente de alcance (INV1025)", categoria: "alcance" },
            { id: "fichas", nombre: "Fichas de referencias (alcance_fichas)", categoria: "alcance" },
            { id: "lista", nombre: "Lista de contactos (alcance_lista)", categoria: "alcance" },
            { id: "aprobacion", nombre: "Aprobación de envíos (alcance_aprobacion)", categoria: "alcance", regla: "SHA-256 obligatorio; nada sale sin aprobación explícita de Maggasukha" },
            { id: "envio-sombra", nombre: "Envío en sombra (alcance_envio)", categoria: "alcance", regla: "Modo sombra hasta validación; tope 5 envíos/día" },
            { id: "libreta", nombre: "Libreta de Contactos (app/contactos)", categoria: "alcance" },
            { id: "direccion-difusion", nombre: "Dirección de difusión (.claude/agents/direccion-difusion.md)", categoria: "alcance" },
        ],
        reglasClave: [
            "Nada se envía solo: envío solo con aprobación de Maggasukha por mensaje (huella SHA-256 de alcance_aprobacion); envío automático inteligente sigue en modo sombra hasta que él lo valide.",
            "Solo información pública y sin sesión (reglas R1–R8 de alcance): nada de entrar con cuenta propia en redes, saltar barreras ni guardar datos privados.",
            "Datos de personas en el almacén privado (alcance_objetivos, 700/600, fuera de starseed_memory_root): nunca en el repositorio, documentos del proyecto, memoria de Claude ni registros públicos.",
            "Respetar baja y no interesa para siempre; tope de envíos por día (5).",
            "Honestidad: el mensaje no inventa cercanía, cifras, citas ni enlaces; dice quién escribe y por qué.",
        ],
        accionesRapidas: [
            {
                id: "buscar-referencias",
                etiqueta: "Buscar referencias afines",
                plantilla:
                    "Busca referencias afines (activistas, proyectos, comunidades, desarrolladores, organizaciones) para contactar sobre StarSeed, sin repetir los ya contactados. Enfoque: ",
                descripcion: "Búsqueda de nuevos contactos afines con deduplicación.",
            },
            {
                id: "analizar-video-perfil",
                etiqueta: "Analizar vídeo o perfil para mensaje",
                plantilla:
                    "Analiza este vídeo/perfil para redactar un mensaje de contacto: transcripción, resumen, puntos de resonancia con StarSeed y borrador empático personalizado. URL: ",
                descripcion: "Análisis de contenido y borrador de mensaje para un vínculo específico.",
            },
            {
                id: "redactar-mensaje",
                etiqueta: "Redactar mensaje para…",
                plantilla:
                    "Redacta un mensaje de contacto empático, carismático y honesto (≤ 220 palabras, con fuentes y enlaces) para [nombre/perfil] en [medio], explicando en qué resonamos y cómo podría colaborar con StarSeed. Contexto: ",
                descripcion: "Redacción de mensaje personalizado para un vínculo.",
            },
            {
                id: "ver-lista-estados",
                etiqueta: "Ver la lista y sus estados",
                plantilla:
                    "Muestra la lista actual de contactos con sus estados (descubierto, investigado, prospecto, borrador, aprobado, enviado, respondió, en conversación, colabora, en pausa, no interesa, baja), notas activas y próximo paso de cada vínculo.",
                descripcion: "Vista completa de la lista de contactos con estados y seguimiento.",
            },
        ],
        tono: "amber",
        medios: {
            telegram: "TELEGRAM_CONTACTOS_BOT_TOKEN",
            hermes: "StarSeed · Contactos y difusión",
            antigravity_cli: "antigravity_chat_id_contactos",
            claude_cowork: false,
            claude_cli: false,
            codex: false,
            astraura_neurona: "Todas las neuronas de producción",
            metagenesis_localhost: true,
            espejo_jsonl: true,
        },
        nodos: [
            { nombre: "A1 de Oracle", rol: "nube; contacto y difusión", sistema: "a1" },
            { nombre: "Maggabox", rol: "nodo Linux", sistema: "maggabox" },
            { nombre: "MaggaBook", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaboard", rol: "neurona", sistema: "magga" },
            { nombre: "Maggaphone", rol: "neurona", sistema: "magga" },
        ],
    },
};

export const PERFILES_PESTANAS_DIRECCION: Record<IdPestanaDireccion, PerfilPestanaDireccion> = {
    todo: {
        id: "todo",
        titulo: "Vista unificada",
        enfoque: "Supervisión completa de mensajes, decisiones, informes y actividad del enjambre.",
        herramientas: ["Hilo sincronizado", "Jev", "Maggacortex", "Medidores"],
        atajos: [
            {
                etiqueta: "Resumen del hilo",
                plantilla: "Resume los acuerdos abiertos y el siguiente paso prioritario en este canal.",
            },
        ],
    },
    direccion: {
        id: "direccion",
        titulo: "Decisiones de dirección",
        enfoque: "Órdenes de arquitectura, aprobaciones críticas y criterio del Director presidente.",
        herramientas: ["Director presidente", "Contratos de ola", "Aprobación humana"],
        atajos: [
            {
                etiqueta: "Fijar prioridad",
                plantilla: "Establece la prioridad de esta hora y qué debe aprobarse antes de continuar.",
            },
        ],
    },
    conversacion: {
        id: "conversacion",
        titulo: "Diálogo directo",
        enfoque: "Intercambio vivo entre Alex y los directores activos sin ruido de logs.",
        herramientas: ["Maggacortex", "Hermes", "Antigravity", "Astraura"],
        atajos: [
            {
                etiqueta: "Consultar al director",
                plantilla: "¿Cuál es la decisión recomendada y qué riesgos ves ahora mismo?",
            },
        ],
    },
    informes: {
        id: "informes",
        titulo: "Informes y síntesis",
        enfoque: "Síntesis diarias, aprendizaje entre olas y auditorías verificadas.",
        herramientas: ["aprendizaje-olas.md", "Síntesis diaria", "NotebookLM"],
        atajos: [
            {
                etiqueta: "Lectura de hallazgos",
                plantilla: "Destaca los hallazgos repetidos y qué corrección estructural falta por cerrar.",
            },
        ],
    },
    enjambre: {
        id: "enjambre",
        titulo: "Actividad del enjambre",
        enfoque: "Ejecución de trabajadores, bloqueadas y movimiento en las colas.",
        herramientas: ["Orquestador", "Veredictos Jev", "Estado de worktrees"],
        atajos: [
            {
                etiqueta: "Desbloquear cola",
                plantilla: "Revisa qué trabajadores están detenidos o bloqueados y cómo destrabarlos.",
            },
        ],
    },
    usos: {
        id: "usos",
        titulo: "Cuotas, recursos y ahorro",
        enfoque: "Presupuesto de modelos, consumo de Supabase, almacenamiento Mac/Maggabox y salud.",
        herramientas: ["Jev ($/día)", "Laya (:4480)", "Maggabox P2P", "Supabase"],
        atajos: [
            {
                etiqueta: "Auditoría de gasto",
                plantilla: "Reporta cuota restante, gasto diario de Jev y espacio libre entre Mac y Maggabox.",
            },
        ],
    },
};

export function perfilDeCanal(id: IdCanalEspecializado): PerfilCanalEspecializado {
    return PERFILES_CANALES[id];
}

export function perfilDePestana(vista: IdPestanaDireccion): PerfilPestanaDireccion {
    return PERFILES_PESTANAS_DIRECCION[vista];
}

export function canalesEspecializadosOrdenados(): PerfilCanalEspecializado[] {
    return ORDEN_CANALES_ESPECIALIZADOS.map((id) => PERFILES_CANALES[id]);
}

export function canalPorPuenteAstraura(
    puente: string | null | undefined,
): PerfilCanalEspecializado | null {
    if (!puente) return null;
    return (
        Object.values(PERFILES_CANALES).find((perfil) => perfil.puenteAstraura === puente) ?? null
    );
}
