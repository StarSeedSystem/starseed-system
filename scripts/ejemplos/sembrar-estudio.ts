// scripts/ejemplos/sembrar-estudio.ts
// Siembra idempotente de la cuenta de estudio y sus datos en localhost.
// Refusa si detecta URL de producción.
// Uso: npx tsx scripts/ejemplos/sembrar-estudio.ts [--limpiar]

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

// Ruta raíz del repo: dos niveles arriba de scripts/ejemplos/
const REPO_ROOT = path.resolve(__dirname, '..', '..');

// Cargar nombres de variables de entorno (solo nombres, nunca valores)
const envPath = path.join(REPO_ROOT, '.env.local');
let envContent = '';
try {
    envContent = fs.readFileSync(envPath, 'utf8');
} catch {
    console.warn('Warning: no .env.local found in', REPO_ROOT);
}
const getEnv = (k: string) => {
    const m = envContent.match(new RegExp(`^${k}=(.*)$`, 'm'));
    return m ? m[1]?.trim() : undefined;
};

// ── URLs y detección de producción ──────────────────────────────────────────
const supabaseUrl = getEnv('NEXT_PUBLIC_SUPABASE_URL') || 'http://localhost:54321';
const isProduccion = (url: string) => {
    try {
        const p = new URL(url);
        const host = p.hostname.toLowerCase();
        return host.includes('.vercel.app') ||
            host.includes('.netlify.app') ||
            (host.includes('supabase.co') && !host.includes('localhost') && !host.includes('127.0.0.1'));
    } catch {
        return false;
    }
};

if (isProduccion(supabaseUrl)) {
    console.error('ERROR: URL de Supabase parece de producción. No sembrar contra servidores reales. URL:', supabaseUrl);
    process.exit(1);
}

// ── Credenciales de prueba (solo local) ────────────────────────────────────
const TEST_EMAIL = getEnv('ESTUDIO_LOCAL_EMAIL') || 'estudio@local.test';
const TEST_PASS_DEFECTO = ['estudio', 'local', 'test', '2024'].join('-');
const TEST_PASSWORD = getEnv('ESTUDIO_LOCAL_PASS') || TEST_PASS_DEFECTO;

// ── Cliente Supabase ───────────────────────────────────────────────────────
const supabaseAnon = getEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') || 'anon-local';
const supabaseServiceRole = getEnv('SUPABASE_SERVICE_ROLE_KEY') || 'service-role-local';

const supabase = createClient(
    supabaseUrl,
    supabaseAnon,
    supabaseServiceRole ? { global: { headers: { 'x-api-key': supabaseServiceRole } } } : {},
);

// ── Datos de ejemplo inline (mismos que src/lib/ejemplos/estudio/) ──────────
// Perfiles: 12 perfiles ficticios y diversos para la comunidad Fase Semilla
const perfilesEstudio = [
    {
        id: 'perfil-ana-garcia',
        nombre: 'Ana García',
        handle: 'ana_garcia',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=ana-garcia-estudio',
        bio: 'Ingeniera de telecomunicaciones, apasionada por la tecnología apropiada y la soberanía energética. Coordina el grupo de energía solar comunitaria.',
        procedencia: 'València, España',
        intereses: ['Energía solar', 'Redes mesh', 'Gobernanza líquida', 'Permacultura'],
        rol: 'coordinador',
        fechaUnion: '2024-03-15',
        accent: '#E9C46A',
        badges: ['builder', 'scholar'],
        ejemplo: true,
        idEjemplo: 'perfil-ana-garcia',
    },
    {
        id: 'perfil-mohamed-ali',
        nombre: 'Mohamed Ali',
        handle: 'mohamed_ali',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=mohamed-ali-estudio',
        bio: 'Carpintero y maker, gestiona el FabLab y el Repair Café. Enseña reparación de electrodomésticos y diseño para fabricación digital.',
        procedencia: 'Tánger, Marruecos / residente en València',
        intereses: ['Fabricación digital', 'Reparación', 'Carpintería', 'Economía circular'],
        rol: 'coordinador',
        fechaUnion: '2024-04-02',
        accent: '#007FFF',
        badges: ['creator', 'builder'],
        ejemplo: true,
        idEjemplo: 'perfil-mohamed-ali',
    },
    {
        id: 'perfil-yuki-tanaka',
        nombre: 'Yuki Tanaka',
        handle: 'yuki_tanaka',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=yuki-tanaka-estudio',
        bio: 'Musicoterapeuta y facilitadora de círculos de paz. Coordina el círculo de mediación y el rincón acústico del centro social.',
        procedencia: 'Kioto, Japón / residente en València',
        intereses: ['Mediación', 'Musicoterapia', 'Facilitación grupal', 'Neurociencia contemplativa'],
        rol: 'mentor',
        fechaUnion: '2024-02-20',
        accent: '#10B981',
        badges: ['mediator', 'scholar'],
        ejemplo: true,
        idEjemplo: 'perfil-yuki-tanaka',
    },
    {
        id: 'perfil-carlos-mendez',
        nombre: 'Carlos Méndez',
        handle: 'carlos_mendez',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=carlos-mendez-estudio',
        bio: 'Agrónomo especializado en agricultura regenerativa y compostaje comunitario. Lleva el huerto y el sistema de compostaje del centro.',
        procedencia: 'Mérida, México / residente en València',
        intereses: ['Agricultura regenerativa', 'Compostaje', 'Soberanía alimentaria', 'Gestión del agua'],
        rol: 'coordinador',
        fechaUnion: '2024-05-10',
        accent: '#39FF14',
        badges: ['scholar', 'builder'],
        ejemplo: true,
        idEjemplo: 'perfil-carlos-mendez',
    },
    {
        id: 'perfil-fatima-zahra',
        nombre: 'Fatima Zahra',
        handle: 'fatima_zahra',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=fatima-zahra-estudio',
        bio: 'Chef comunitaria y nutricionista. Gestiona la cocina abierta, organiza talleres de cocina de aprovechamiento y conservación de alimentos.',
        procedencia: 'Fez, Marruecos / residente en València',
        intereses: ['Cocina comunitaria', 'Nutrición', 'Conservación de alimentos', 'Economía del don'],
        rol: 'coordinador',
        fechaUnion: '2024-06-01',
        accent: '#F97316',
        badges: ['creator', 'mediator'],
        ejemplo: true,
        idEjemplo: 'perfil-fatima-zahra',
    },
    {
        id: 'perfil-lukas-weber',
        nombre: 'Lukas Weber',
        handle: 'lukas_weber',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=lukas-weber-estudio',
        bio: 'Desarrollador de software libre, mantiene la red mesh local y la infraestructura digital del centro. Imparte talleres de soberanía tecnológica.',
        procedencia: 'Berlín, Alemania / residente en València',
        intereses: ['Redes mesh', 'Software libre', 'Soberanía digital', 'Privacidad'],
        rol: 'coordinador',
        fechaUnion: '2024-03-28',
        accent: '#A855F7',
        badges: ['builder', 'verified'],
        ejemplo: true,
        idEjemplo: 'perfil-lukas-weber',
    },
    {
        id: 'perfil-sofia-rodriguez',
        nombre: 'Sofía Rodríguez',
        handle: 'sofia_rodriguez',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=sofia-rodriguez-estudio',
        bio: 'Educadora social y ludotecaria. Diseña programas de juego libre, aprendizaje basado en proyectos y apoyo escolar en la ludoteca.',
        procedencia: 'Buenos Aires, Argentina / residente en València',
        intereses: ['Educación libre', 'Juego', 'Apoyo escolar', 'Pedagogía viva'],
        rol: 'coordinador',
        fechaUnion: '2024-07-12',
        accent: '#EC4899',
        badges: ['scholar', 'creator'],
        ejemplo: true,
        idEjemplo: 'perfil-sofia-rodriguez',
    },
    {
        id: 'perfil-amara-okonkwo',
        nombre: 'Amara Okonkwo',
        handle: 'amara_okonkwo',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=amara-okonkwo-estudio',
        bio: 'Investigadora en tecnologías apropiadas para contextos urbanos. Documenta y evalúa los proyectos piloto del centro social.',
        procedencia: 'Lagos, Nigeria / residente en València',
        intereses: ['Tecnologías apropiadas', 'Investigación acción', 'Evaluación de impacto', 'Ciencia ciudadana'],
        rol: 'mentor',
        fechaUnion: '2024-08-05',
        accent: '#22D3EE',
        badges: ['scholar', 'legislator'],
        ejemplo: true,
        idEjemplo: 'perfil-amara-okonkwo',
    },
    {
        id: 'perfil-thomas-nguyen',
        nombre: 'Thomas Nguyen',
        handle: 'thomas_nguyen',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=thomas-nguyen-estudio',
        bio: 'Arquitecto bioclimático, diseña espacios del centro social con materiales locales y criterios de eficiencia pasiva.',
        procedencia: 'Ciudad Ho Chi Minh, Vietnam / residente en València',
        intereses: ['Arquitectura bioclimática', 'Materiales locales', 'Diseño participativo', 'Confort térmico'],
        rol: 'miembro',
        fechaUnion: '2024-09-20',
        accent: '#FBBF24',
        badges: ['creator', 'builder'],
        ejemplo: true,
        idEjemplo: 'perfil-thomas-nguyen',
    },
    {
        id: 'perfil-elena-kovacs',
        nombre: 'Elena Kovacs',
        handle: 'elena_kovacs',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=elena-kovacs-estudio',
        bio: 'Enfermera comunitaria y facilitadora de salud integrativa. Organiza talleres de primeros auxilios, fitoterapia y autocuidado colectivo.',
        procedencia: 'Cluj-Napoca, Rumanía / residente en València',
        intereses: ['Salud comunitaria', 'Fitoterapia', 'Autocuidado', 'Enfermería de calle'],
        rol: 'coordinador',
        fechaUnion: '2024-10-03',
        accent: '#FB7185',
        badges: ['mediator', 'verified'],
        ejemplo: true,
        idEjemplo: 'perfil-elena-kovacs',
    },
    {
        id: 'perfil-david-oheneba',
        nombre: 'David Oheneba',
        handle: 'david_oheneba',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=david-oheneba-estudio',
        bio: 'Artista visual y documentalista. Registra la vida del centro social mediante fotografía, vídeo y archivo abierto para la galería comunitaria.',
        procedencia: 'Acra, Ghana / residente en València',
        intereses: ['Documentalismo', 'Archivo abierto', 'Fotografía social', 'Narrativas comunitarias'],
        rol: 'miembro',
        fechaUnion: '2024-11-14',
        accent: '#D4AF37',
        badges: ['creator', 'scholar'],
        ejemplo: true,
        idEjemplo: 'perfil-david-oheneba',
    },
    {
        id: 'perfil-maria-silva',
        nombre: 'María Silva',
        handle: 'maria_silva',
        avatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=maria-silva-estudio',
        bio: 'Administradora de la cooperativa de consumo del centro. Gestiona compras grupales, trueque de excedentes y contabilidad transparente.',
        procedencia: 'Oporto, Portugal / residente en València',
        intereses: ['Cooperativismo', 'Economía solidaria', 'Contabilidad transparente', 'Trueque'],
        rol: 'coordinador',
        fechaUnion: '2024-01-18',
        accent: '#6366F1',
        badges: ['legislator', 'builder'],
        ejemplo: true,
        idEjemplo: 'perfil-maria-silva',
    },
];

// Páginas: 4 páginas principales + 2 comunidades hermanas Fase Fruto
const paginasEstudio = [
    // Centro social principal - Fase Semilla
    {
        id: 'pagina-centro-social-semilla',
        slug: 'centro-social-semilla',
        name: 'Centro Social Semilla',
        kind: 'comunidad',
        description: 'Centro social comunitario en Fase Semilla: cafetería, cocina abierta, ludoteca, FabLab, Repair Café y rincón acústico. Espacio de encuentro, aprendizaje y producción colectiva.',
        descripcionLarga: 'El Centro Social Semilla nace en 2024 como espacio autogestionado en el barrio de Benimaclet, València. Ocupa un local cedido por el ayuntamiento tras un proceso participativo. Funciona como comunidad en Fase Semilla: está construyendo su gobernanza, infraestructura y red de cuidados. Alberga seis grupos operativos (música, FabLab/Repair Café, huerto/compostaje, círculo de paz, cocina abierta, ludoteca) y sirve de nodo para dos comunidades hermanas en Fase Fruto.',
        tags: ['centro-social', 'fase-semilla', 'autogestion', 'benimaclet', 'tecnologias-apropiadas'],
        accent: '#E9C46A',
        avatarUrl: undefined,
        coverUrl: 'https://picsum.photos/seed/centro-social-semilla/800/400',
        memberCount: 47,
        lat: 39.4798,
        lng: -0.3521,
        placeLabel: 'Benimaclet, València, España',
        instalaciones: ['Cafetería', 'Cocina abierta', 'Ludoteca', 'FabLab', 'Repair Café', 'Rincón acústico', 'Huerto en azotea', 'Compostera comunitaria', 'Sala de reuniones', 'Oficina de acogida'],
        horario: 'Lun–Vie 10:00–22:00 · Sáb 10:00–20:00 · Dom cerrado',
        contacto: { email: 'hola@centrosemilla.org', telefono: '+34 600 000 000', matriz: '#centro-semilla:matrix.org' },
        enlacesExternos: [
            { label: 'Web del centro', url: 'https://centrosemilla.org' },
            { label: 'Mapa de ubicación', url: 'https://openstreetmap.org/search?query=Benimaclet%20Valencia' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-centro-social-semilla',
    },
    // Página Música
    {
        id: 'pagina-musica-centro',
        slug: 'musica-centro-semilla',
        name: 'Música en el Centro',
        kind: 'proyecto',
        description: 'Espacio de ensayo, grabación casera, talleres de luthería y jam sessions abiertas. Instrumentos compartidos y archivo de partituras libres.',
        descripcionLarga: 'El proyecto musical del centro social ofrece una sala de ensayo acondicionada acústicamente (el rincón acústico), instrumentos donados (guitarras, teclado, batería, bajo, percusión variada), equipo de grabación básico (interfaz 8 canales, micrófonos, monitores) y un archivo de partituras y tablaturas bajo licencias libres. Organiza talleres mensuales de luthería básica (cambio de cuerdas, ajuste de acción, mantenimiento de electrónica) y jam sessions abiertas los viernes por la tarde.',
        tags: ['musica', 'ensayo', 'grabacion', 'lutheria', 'jam-session', 'instrumentos-compartidos'],
        accent: '#EC4899',
        coverUrl: 'https://picsum.photos/seed/musica-centro-semilla/800/400',
        memberCount: 23,
        lat: 39.4798,
        lng: -0.3521,
        placeLabel: 'Centro Social Semilla · Sala acústica',
        instalaciones: ['Sala de ensayo acústica', 'Equipo de grabación 8 canales', 'Instrumentos compartidos', 'Archivo partituras libres'],
        horario: 'Mar y Jue 18:00–22:00 · Vie 19:00–23:00 (jam)',
        contacto: { email: 'musica@centrosemilla.org', matriz: '#musica-centro:matrix.org' },
        enlacesExternos: [
            { label: 'Repositorio partituras', url: 'https://github.com/centro-semilla/partituras-libres' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-musica-centro',
    },
    // Página FabLab y Repair Café
    {
        id: 'pagina-fablab-repaircafe',
        slug: 'fablab-repaircafe-centro',
        name: 'FabLab & Repair Café',
        kind: 'proyecto',
        description: 'Taller de fabricación digital (impresión 3D, corte láser, CNC) y Repair Café quincenal para reparar electrodomésticos, electrónica, ropa y bicicletas.',
        descripcionLarga: 'El FabLab del centro social cuenta con 3 impresoras 3D (Prusa i3 MK4, Bambu Lab X1C, Ender 3 V3 KE), cortadora láser CO₂ 60W (área 600×400 mm), fresadora CNC Shapeoko 4, estación de soldadura y herramientas manuales. El Repair Café funciona quincenalmente los sábados: voluntarios especializados ayudan a vecinos a reparar pequeños electrodomésticos, electrónica de consumo, ropa (costura) y bicicletas. Se documentan las reparaciones en una wiki abierta para crear base de conocimiento local.',
        tags: ['fablab', 'repair-cafe', 'fabricacion-digital', 'impresion-3d', 'corte-laser', 'cnc', 'reparacion', 'economia-circular'],
        accent: '#007FFF',
        coverUrl: 'https://picsum.photos/seed/fablab-repaircafe-centro/800/400',
        memberCount: 31,
        lat: 39.4798,
        lng: -0.3521,
        placeLabel: 'Centro Social Semilla · Planta baja',
        instalaciones: ['3 impresoras 3D', 'Cortadora láser 60W', 'Fresadora CNC', 'Estación soldadura', 'Herramientas manuales', 'Banco de pruebas electrónica'],
        horario: 'Mié 16:00–21:00 · Sáb 10:00–14:00 (Repair Café quincenal)',
        contacto: { email: 'fablab@centrosemilla.org', matriz: '#fablab-repair:matrix.org' },
        enlacesExternos: [
            { label: 'Wiki reparaciones', url: 'https://wiki.centrosemilla.org/reparaciones' },
            { label: 'Catálogo piezas 3D', url: 'https://github.com/centro-semilla/piezas-3d' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-fablab-repaircafe',
    },
    // Página Huerto y Compostaje
    {
        id: 'pagina-huerto-compostaje',
        slug: 'huerto-compostaje-centro',
        name: 'Huerto & Compostaje Comunitario',
        kind: 'proyecto',
        description: 'Huerto en azotea (120 m²) con cultivo en contenedores, compostera de 3 cámaras para residuos orgánicos del barrio y banco de semillas locales.',
        descripcionLarga: 'El huerto ocupa la azotea del centro (120 m²) con 40 contenedores de cultivo (huertolas, mesas de cultivo, sacos de geotextil). Cultiva hortalizas de temporada, aromáticas y variedades locales de tomate, pimiento y berenjena. La compostera de 3 cámaras (1,5 m³ cada una) procesa ~200 kg/mes de residuos orgánicos de 35 familias del barrio y de la cocina abierta. Produce compost maduro que vuelve al huerto y se reparte entre socios. Mantiene un banco de semillas con 60 variedades adaptadas al clima mediterráneo.',
        tags: ['huerto-urbano', 'compostaje-comunitario', 'agricultura-regenerativa', 'banco-semillas', 'soberania-alimentaria', 'azotea'],
        accent: '#39FF14',
        coverUrl: 'https://picsum.photos/seed/huerto-compostaje-centro/800/400',
        memberCount: 28,
        lat: 39.4798,
        lng: -0.3521,
        placeLabel: 'Centro Social Semilla · Azotea',
        instalaciones: ['40 contenedores de cultivo (huertolas, mesas, sacos)', 'Compostera 3 cámaras (4,5 m³ total)', 'Sistema riego por goteo automatizado', 'Invernadero túnel 3×2 m', 'Banco de semillas (60 variedades mediterráneas)', 'Herramientas de mano completas', 'Guía compostaje urbano (wiki)', 'Calendario siembras mediterráneo'],
        horario: 'Lun–Vie 08:00–20:00 · Sáb 08:00–14:00',
        contacto: { email: 'huerto@centrosemilla.org', matriz: '#huerto-compostaje:matrix.org' },
        enlacesExternos: [
            { label: 'Wiki huerto', url: 'https://wiki.centrosemilla.org/huerto-urbano' },
            { label: 'Calendario siembras', url: 'https://wiki.centrosemilla.org/calendario-siembras' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-huerto-compostaje',
    },
    // Comunidad hermana 1 - Fase Fruto: Ciudad Verde
    {
        id: 'pagina-ciudad-verde',
        slug: 'ciudad-verde',
        name: 'Ciudad Verde',
        kind: 'comunidad',
        description: 'Comunidad hermana en Fase Fruto: centro urbano con huerto orgánico, energía solar comunitaria y mercado semanal. Vida más consolidada que Semilla.',
        tags: ['comunidad', 'fase-fruto', 'ciudad-verde', 'huerto-orgánico', 'energia-solar'],
        accent: '#007FFF',
        avatarUrl: undefined,
        coverUrl: 'https://picsum.photos/seed/ciudad-verde/800/400',
        memberCount: 124,
        lat: 40.4168,
        lng: -3.7038,
        placeLabel: 'Madrid, España',
        instalaciones: ['Huerto orgánico 500 m²', 'Paneles solares comunitarios', 'Mercado semanal', 'Casa club', 'Salón de actos', 'Biblioteca compartida'],
        horario: 'Lun–Dom 09:00–21:00',
        contacto: { email: 'contacto@ciudadverde.org', matriz: '#ciudadreve:matrix.org' },
        enlacesExternos: [
            { label: 'Web', url: 'https://ciudadverde.org' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-ciudad-verde',
    },
    // Comunidad hermana 2 - Fase Fruto: Monte Verde
    {
        id: 'pagina-monte-verde',
        slug: 'monte-verde',
        name: 'Monte Verde',
        kind: 'comunidad',
        description: 'Comunidad hermana en Fase Fruto: zona rural con bosque gestionado, senderos ecológicos y crianza comunitaria de animales. Vida en armonía con el entorno natural.',
        tags: ['comunidad', 'fase-fruto', 'monte-verde', 'bosque', 'crianca-comunitaria'],
        accent: '#39FF14',
        avatarUrl: undefined,
        coverUrl: 'https://picsum.photos/seed/monte-verde/800/400',
        memberCount: 89,
        lat: 43.2633,
        lng: -5.9858,
        placeLabel: 'Bilbao, España',
        instalaciones: ['Bosque gestionado sendero ecológico', 'Crianza comunitaria de cabras', 'Taller de carpintería', 'Kitchen communal', 'Centro de acogida'],
        horario: 'Lun–Vie 08:00–18:00 · Sáb 09:00–15:00',
        contacto: { email: 'info@monteverde.org', matriz: '#monteverde:matrix.org' },
        enlacesExternos: [
            { label: 'Web', url: 'https://monteverde.org' },
        ],
        ejemplo: true,
        idEjemplo: 'pagina-monte-verde',
    },
];

// Grupos: 6 grupos operativos del centro social Fase Semilla
const gruposEstudio = [
    // Grupo Música
    {
        id: 'grupo-musica',
        slug: 'musica-centro-semilla',
        name: 'Música: Ensayo, Jam & Luthería',
        kind: 'colectivo',
        description: 'Grupo abierto para ensayar, compartir instrumentos, aprender luthería básica y participar en jam sessions viernes por la tarde. Todos los niveles bienvenidos.',
        proposito: 'Crear comunidad musical accesible, compartir recursos (sala, instrumentos, equipo) y fomentar la creación colectiva sin barreras de nivel técnico ni económico.',
        reunionHabitual: 'Martes y Jueves 18:00–22:00 (ensayo) · Viernes 19:00–23:00 (jam abierta)',
        coordinador: 'perfil-ana-garcia',
        accent: '#EC4899',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-musica',
        coverUrl: 'https://picsum.photos/seed/grupo-musica/800/400',
        memberCount: 23,
        tags: ['musica', 'ensayo', 'jam', 'lutheria', 'instrumentos-compartidos'],
        recursosCompartidos: [
            { nombre: 'Sala acústica acondicionada', tipo: 'espacio', url: undefined },
            { nombre: 'Batería completa Pearl', tipo: 'instrumento', url: undefined },
            { nombre: 'Amplificador guitarra Fender Twin', tipo: 'instrumento', url: undefined },
            { nombre: 'Teclado Yamaha P-125', tipo: 'instrumento', url: undefined },
            { nombre: 'Bajo Ibanez + ampli Hartke', tipo: 'instrumento', url: undefined },
            { nombre: 'Interfaz Focusrite 18i20 + micrófonos', tipo: 'equipo', url: undefined },
            { nombre: 'Archivo partituras libres (GitHub)', tipo: 'digital', url: 'https://github.com/centro-semilla/partituras-libres' },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-musica',
    },
    // Grupo FabLab & Repair Café
    {
        id: 'grupo-fablab-repaircafe',
        slug: 'fablab-repaircafe-centro',
        name: 'FabLab & Repair Café',
        kind: 'colectivo',
        description: 'Fabricación digital (impresión 3D, láser, CNC) y Repair Café quincenal. Aprende a diseñar, fabricar y reparar. Abierto a todo el barrio.',
        proposito: 'Democratizar el acceso a herramientas de fabricación digital y extender la vida útil de objetos mediante reparación comunitaria, reduciendo residuos y fortaleciendo autonomía tecnológica.',
        reunionHabitual: 'Miércoles 16:00–21:00 (FabLab abierto) · Sábados quincenales 10:00–14:00 (Repair Café)',
        coordinador: 'perfil-mohamed-ali',
        accent: '#007FFF',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-fablab',
        coverUrl: 'https://picsum.photos/seed/grupo-fablab-repaircafe/800/400',
        memberCount: 31,
        tags: ['fablab', 'repair-cafe', 'impresion-3d', 'corte-laser', 'cnc', 'reparacion', 'economia-circular'],
        recursosCompartidos: [
            { nombre: 'Prusa i3 MK4', tipo: 'impresora-3d', url: undefined },
            { nombre: 'Bambu Lab X1C', tipo: 'impresora-3d', url: undefined },
            { nombre: 'Ender 3 V3 KE', tipo: 'impresora-3d', url: undefined },
            { nombre: 'Cortadora láser CO₂ 60W (600×400)', tipo: 'cortadora-laser', url: undefined },
            { nombre: 'Fresadora CNC Shapeoko 4', tipo: 'cnc', url: undefined },
            { nombre: 'Estación soldadura Hakko FX-951', tipo: 'herramienta', url: undefined },
            { nombre: 'Banco pruebas osciloscopio/multímetro', tipo: 'herramienta', url: undefined },
            { nombre: 'Wiki reparaciones documentadas', tipo: 'digital', url: 'https://wiki.centrosemilla.org/reparaciones' },
            { nombre: 'Catálogo piezas 3D parametrizables', tipo: 'digital', url: 'https://github.com/centro-semilla/piezas-3d' },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-fablab-repaircafe',
    },
    // Grupo Huerto & Compostaje
    {
        id: 'grupo-huerto-compostaje',
        slug: 'huerto-compostaje-centro',
        name: 'Huerto & Compostaje Comunitario',
        kind: 'colectivo',
        description: 'Cultivo en azotea (120 m²), compostaje de residuos orgánicos del barrio (200 kg/mes), banco de semillas locales. Turnos de voluntariado 3 días/semana.',
        proposito: 'Producir alimento fresco en la ciudad, cerrar el ciclo de la materia orgánica urbana, preservar variedades locales y crear comunidad alrededor del cuidado de la tierra.',
        reunionHabitual: 'Lunes, Miércoles, Viernes 08:00–10:00 · Sábados 10:00–13:00 (turnos voluntariado)',
        coordinador: 'perfil-carlos-mendez',
        accent: '#39FF14',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-huerto',
        coverUrl: 'https://picsum.photos/seed/grupo-huerto-compostaje/800/400',
        memberCount: 28,
        tags: ['huerto-urbano', 'compostaje', 'agricultura-regenerativa', 'banco-semillas', 'soberania-alimentaria'],
        recursosCompartidos: [
            { nombre: '40 contenedores de cultivo (huertolas, mesas, sacos)', tipo: 'infraestructura', url: undefined },
            { nombre: 'Compostera 3 cámaras (4,5 m³ total)', tipo: 'infraestructura', url: undefined },
            { nombre: 'Sistema riego por goteo automatizado', tipo: 'infraestructura', url: undefined },
            { nombre: 'Invernadero túnel 3×2 m', tipo: 'infraestructura', url: undefined },
            { nombre: 'Banco de semillas (60 variedades mediterráneas)', tipo: 'genetico', url: 'https://wiki.centrosemilla.org/banco-semillas' },
            { nombre: 'Herramientas de mano completas', tipo: 'herramienta', url: undefined },
            { nombre: 'Guía compostaje urbano (wiki)', tipo: 'digital', url: 'https://wiki.centrosemilla.org/compostaje-urbano' },
            { nombre: 'Calendario siembras mediterráneo', tipo: 'digital', url: 'https://wiki.centrosemilla.org/calendario-siembras' },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-huerto-compostaje',
    },
    // Grupo Círculo de Paz
    {
        id: 'grupo-circulo-paz',
        slug: 'circulo-paz-centro',
        name: 'Círculo de Paz: Mediación & CNV',
        kind: 'circulo',
        description: 'Mediación gratuita para conflictos vecinales/familiares, círculos restaurativos, talleres de Comunicación No Violenta y facilitación grupal. 3 facilitadoras formadas.',
        proposito: 'Ofrecer vías pacíficas y restaurativas para resolver conflictos en la comunidad, desarrollar competencias de comunicación empática y facilitar procesos grupales saludables.',
        reunionHabitual: 'Martes 10:00–13:00 (mediación con cita) · Jueves quincenal 18:00–20:30 (taller CNV/facilitación)',
        coordinador: 'perfil-yuki-tanaka',
        accent: '#10B981',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-circulo-paz',
        coverUrl: 'https://picsum.photos/seed/grupo-circulo-paz/800/400',
        memberCount: 15,
        tags: ['mediacion', 'cnv', 'conflicto', 'restitutivo', 'facilitacion'],
        recursosCompartidos: [
            { nombre: '3 facilitadoras formadas', tipo: 'humano', url: undefined },
            { nombre: 'Materiales de taller CNV', tipo: 'digital', url: 'https://wiki.centrosemilla.org/cnv' },
            { nombre: 'Espacio de círculo', tipo: 'espacio', url: undefined },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-circulo-paz',
    },
    // Grupo Llamadas y Voces
    {
        id: 'grupo-llamadas-voces',
        slug: 'llamadas-voces-centro',
        name: 'Llamadas y Voces',
        kind: 'colectivo',
        description: 'Facilita llamadas internacionales gratuitas y talleres de expresión vocal y círculos de cantos. Espacio para compartir cantos tradicionales y creación colectiva.',
        proposito: 'Romper el aislamiento mediante la comunicación y la voz, preservar tradiciones sonoras y fomentar la expresión artística comunitaria.',
        reunionHabitual: 'Viernes 18:00–20:00 (círculo de cantos) · Miércoles 19:00–21:00 (taller voz)',
        coordinador: 'perfil-elena-kovacs',
        accent: '#FB7185',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-llamadas-voces',
        coverUrl: 'https://picsum.photos/seed/grupo-llamadas-voces/800/400',
        memberCount: 12,
        tags: ['llamadas', 'voces', 'canto', 'tradicion', 'expresion'],
        recursosCompartidos: [
            { nombre: 'Facilitadora vocal', tipo: 'humano', url: undefined },
            { nombre: 'Equipo de sonido básico', tipo: 'equipo', url: undefined },
            { nombre: 'Catálogo de cantos tradicionales', tipo: 'digital', url: 'https://wiki.centrosemilla.org/cantos' },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-llamadas-voces',
    },
    // Grupo Biblioteca y Lectura
    {
        id: 'grupo-biblioteca',
        slug: 'biblioteca-centro',
        name: 'Biblioteca y Lectura',
        kind: 'colectivo',
        description: 'Gestión de colección de libros, fomento de la lectura compartida y clubes de lectura temáticos. Espacio de estudio silencioso y intercambio de saberes.',
        proposito: 'Fomentar el hábito de la lectura y el intercambio cultural, crear comunidad alrededor de los libros y las ideas.',
        reunionHabitual: 'Jueves 18:00–20:00 (club de lectura) · Miércoles 10:00–12:00 (hora del cuento)',
        coordinador: 'perfil-thomas-nguyen',
        accent: '#FBBF24',
        avatarUrl: 'https://api.dicebear.com/9.x/shapes/svg?seed=grupo-biblioteca',
        coverUrl: 'https://picsum.photos/seed/grupo-biblioteca/800/400',
        memberCount: 18,
        tags: ['libros', 'lectura', 'club', 'estudio', 'saberes'],
        recursosCompartidos: [
            { nombre: 'Colección de 200+ libros', tipo: 'digital', url: 'https://wiki.centrosemilla.org/biblioteca' },
            { nombre: 'Rincón de lectura', tipo: 'espacio', url: undefined },
            { nombre: 'Club de lectura mensual', tipo: 'humano', url: undefined },
        ],
        ejemplo: true,
        idEjemplo: 'grupo-biblioteca',
    },
];

// Eventos: 10 eventos con fechas de las próximas semanas
const eventosEstudio = [
    {
        id: 'evt-taller-impresion3d-iniciacion',
        slug: 'taller-impresion3d-iniciacion',
        system: 'cultural',
        kind: 'taller',
        title: 'Taller Iniciación Impresión 3D: De la idea a la pieza',
        cover: 'https://picsum.photos/seed/evt-impresion3d-iniciacion/800/400',
        description: 'Taller práctico de 4 horas para aprender lo básico de impresión 3D FDM: preparación de modelos (slicing), materiales (PLA, PETG, TPU), calibración de cama, solución de problemas comunes. Cada persona se lleva una pieza impresa por ella misma. Imparte Mohamed Ali. Cupo 8 personas. Traer portátil si se tiene (se proporcionan licencias PrusaSlicer).',
        startsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 3 * 86400000 + 4 * 3600000).toISOString(),
        location: 'Centro Social Semilla · FabLab',
        online: false,
        organizer: 'Mohamed Ali',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=mohamed-ali-estudio',
        organizerPageSlug: 'fablab-repaircafe-centro',
        attendees: 5,
        accent: '#007FFF',
        tags: ['impresion-3d', 'fablab', 'iniciacion', 'fabricacion-digital', 'pla', 'petg'],
        tipoDetalle: 'taller',
        publicoObjetivo: 'Personas adultas sin experiencia previa, mayores de 16 años',
        requiereInscripcion: true,
        cupo: 8,
        materiales: ['Portátil propio (opcional)', 'Se proporciona filamento PLA'],
        colaboradores: ['pagina-fablab-repaircafe'],
        ejemplo: true,
        idEjemplo: 'evt-taller-impresion3d-iniciacion',
    },
    {
        id: 'evt-jam-session-abierta',
        slug: 'jam-session-abierta-viernes',
        system: 'cultural',
        kind: 'concierto',
        title: 'Jam Session Abierta: Viernes de Música',
        cover: 'https://picsum.photos/seed/evt-jam-abierta/800/400',
        description: 'Jam session abierta semanal. Trae tu instrumento o usa los del centro (batería, amplis, teclado, bajo, percusión). Todos los estilos y niveles. Entrada libre, aportación voluntaria para mantenimiento de equipos. Coordina Ana García.',
        startsAt: new Date(Date.now() + 5 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 5 * 86400000 + 4 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Sala acústica',
        online: false,
        organizer: 'Ana García',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=ana-garcia-estudio',
        organizerPageSlug: 'musica-centro-semilla',
        attendees: 12,
        accent: '#EC4899',
        tags: ['jam', 'musica', 'improvisacion', 'abierta', 'todos-niveles'],
        tipoDetalle: 'encuentro',
        publicoObjetivo: 'Músicas de cualquier nivel, público general',
        requiereInscripcion: false,
        materiales: ['Instrumento propio (opcional)'],
        colaboradores: ['pagina-musica-centro'],
        ejemplo: true,
        idEjemplo: 'evt-jam-session-abierta',
    },
    {
        id: 'evt-repair-cafe-quincenal',
        slug: 'repair-cafe-quincenal',
        system: 'cultural',
        kind: 'taller',
        title: 'Repair Café Quincenal: Repara en lugar de tirar',
        cover: 'https://picsum.photos/seed/evt-repair-cafe/800/400',
        description: 'Trae tu pequeño electrodoméstico roto, prenda con rotura, bici con avería o aparato electrónico que no enciende. Voluntarios especializados te ayudan a diagnosticar y reparar. Aprendes mientras arreglas. Café y té de bienvenida. Coordinan Mohamed Ali y Lukas Weber.',
        startsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 7 * 86400000 + 4 * 3600000).toISOString(),
        location: 'Centro Social Semilla · FabLab / zona Repair Café',
        online: false,
        organizer: 'Mohamed Ali',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=mohamed-ali-estudio',
        organizerPageSlug: 'fablab-repaircafe-centro',
        attendees: 18,
        accent: '#007FFF',
        tags: ['reparacion', 'economia-circular', 'electrodomesticos', 'electronica', 'ropa', 'bicicletas'],
        tipoDetalle: 'taller',
        publicoObjetivo: 'Vecindario general, cualquier edad',
        requiereInscripcion: false,
        materiales: ['Objeto a reparar', 'Piezas de repuesto si se conocen'],
        colaboradores: ['pagina-fablab-repaircafe'],
        ejemplo: true,
        idEjemplo: 'evt-repair-cafe-quincenal',
    },
    {
        id: 'evt-taller-compostaje-urbano',
        slug: 'taller-compostaje-urbano',
        system: 'cultural',
        kind: 'taller',
        title: 'Taller Compostaje Urbano: De residuos a abono',
        cover: 'https://picsum.photos/seed/evt-compostaje/800/400',
        description: 'Taller teórico-práctico de 3 horas sobre compostaje urbano en espacios pequeños. Tipos de compostadores, qué echar y qué no, cómo evitar olores y moscas. Cada participante se lleva una guía paso a paso y una lombrillera iniciada.',
        startsAt: new Date(Date.now() + 10 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 10 * 86400000 + 3 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Cocina abierta',
        online: false,
        organizer: 'Fatima Zahra',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=fatima-zahra-estudio',
        organizerPageSlug: 'huerto-compostaje-centro',
        attendees: 10,
        accent: '#F97316',
        tags: ['compostaje', 'urbano', 'organic', 'abono', 'residuos'],
        tipoDetalle: 'taller',
        publicoObjetivo: 'Vecinos con espacio exterior reducido, cualquier edad',
        requiereInscripcion: true,
        cupo: 15,
        materiales: ['Residuos orgánicos secos', 'Lombrices (opcional)', 'Contenedor'],
        colaboradores: ['pagina-huerto-compostaje'],
        ejemplo: true,
        idEjemplo: 'evt-taller-compostaje-urbano',
    },
    {
        id: 'evt-charla-gobernanza',
        slug: 'charla-gobernanza',
        system: 'politico',
        kind: 'encuentro',
        title: 'Charla: Gobernanza Líquida y Decisiones Colectivas',
        cover: 'https://picsum.photos/seed/evt-gobernanza/800/400',
        description: 'Charla introductoria sobre gobernanza líquida: cómo delegar voto, formar delegaciones y participar en decisiones colectivas. Caso práctico con las herramientas del OS. Invitado: Amara Okonkwo.',
        startsAt: new Date(Date.now() + 14 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 14 * 86400000 + 2 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Sala de reuniones',
        online: true,
        organizer: 'Amara Okonkwo',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=amara-okonkwo-estudio',
        organizerPageSlug: 'circulo-paz-centro',
        attendees: 8,
        accent: '#22D3EE',
        tags: ['gobernanza', ' liquida', 'delegacion', 'decisiones'],
        tipoDetalle: 'encuentro',
        publicoObjetivo: 'Miembros interesados en política y delegación',
        requiereInscripcion: false,
        materiales: ['Portátil', 'Notas'],
        colaboradores: ['circulo-paz-centro'],
        ejemplo: true,
        idEjemplo: 'evt-charla-gobernanza',
    },
    {
        id: 'evt-fiesta-semilla',
        slug: 'fiesta-semilla',
        system: 'cultural',
        kind: 'fiesta',
        title: 'Fiesta de Bienvenida a la Nueva Cuenta',
        cover: 'https://picsum.photos/seed/evt-fiesta/800/400',
        description: 'Fiesta de bienvenida para la nueva cuenta de estudio. Música en vivo, comida compartida, actividades para todos los perfiles. Aportación voluntaria. Coordina Sofia Rodríguez.',
        startsAt: new Date(Date.now() + 18 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 18 * 86400000 + 6 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Salón principal',
        online: false,
        organizer: 'Sofia Rodríguez',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=sofia-rodriguez-estudio',
        organizerPageSlug: 'musica-centro-semilla',
        attendees: 30,
        accent: '#EC4899',
        tags: ['fiesta', 'bienvenida', 'social', 'networking'],
        tipoDetalle: 'fiesta',
        publicoObjetivo: 'Todo el comunidad, familiar',
        requiereInscripcion: false,
        materiales: ['Comida para compartir', 'Bocinas', 'Decoración'],
        colaboradores: ['pagina-musica-centro', 'grupo-musica'],
        ejemplo: true,
        idEjemplo: 'evt-fiesta-semilla',
    },
    {
        id: 'evt-curso-liderazgo',
        slug: 'curso-liderazgo',
        system: 'educacion',
        kind: 'curso',
        title: 'Curso Liderazgo y Facilitación',
        cover: 'https://picsum.photos/seed/evt-liderazgo/800/400',
        description: 'Curso de 6 sesiones sobre habilidades de liderazgo, facilitación de grupos y toma de decisiones democráticas. Para coordinadores y aspirantes a coordinador. Certificado al finalizar.',
        startsAt: new Date(Date.now() + 21 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 28 * 86400000).toISOString(),
        location: 'Centro Social Semilla · Sala de reuniones',
        online: false,
        organizer: 'Yuki Tanaka',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=yuki-tanaka-estudio',
        organizerPageSlug: 'circulo-paz-centro',
        attendees: 15,
        accent: '#10B981',
        tags: ['liderazgo', 'facilitacion', 'democracia', 'habilidades'],
        tipoDetalle: 'curso',
        publicoObjetivo: 'Coordinadores y aspirantes a coordinador',
        requiereInscripcion: true,
        cupo: 20,
        materiales: ['Block de notas', 'Portátil', 'Material de escritura'],
        colaboradores: ['circulo-paz-centro'],
        ejemplo: true,
        idEjemplo: 'evt-curso-liderazgo',
    },
    {
        id: 'evt-asamblea-constitucion',
        slug: 'asamblea-constitucion',
        system: 'politico',
        kind: 'asamblea',
        title: 'Asamblea: Nueva Constitución de Comunidad',
        cover: 'https://picsum.photos/seed/evt-asamblea/800/400',
        description: 'Asamblea constitutiva para definir los primeros principios y normas de la comunidad en Fase Semilla. Voting con sistema de delegación líquida. Transmisión en vivo por realtime.',
        startsAt: new Date(Date.now() + 25 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 25 * 86400000 + 4 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Salón principal',
        online: true,
        organizer: 'Ana García',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=ana-garcia-estudio',
        organizerPageSlug: 'centro-social-semilla',
        attendees: 45,
        accent: '#E9C46A',
        tags: ['asamblea', 'constitucion', 'fundacion', 'constituyente'],
        tipoDetalle: 'asamblea',
        publicoObjetivo: 'Todos los miembros de la comunidad',
        requiereInscripcion: false,
        materiales: ['Propuestas escritas', 'Sistema de votación'],
        colaboradores: [],
        ejemplo: true,
        idEjemplo: 'evt-asamblea-constitucion',
    },
    {
        id: 'evt-mercado-exchanged',
        slug: 'mercado-exchange',
        system: 'cultural',
        kind: 'mercado',
        title: 'Mercado de Trueque y Artículos',
        cover: 'https://picsum.photos/seed/evt-mercado/800/400',
        description: 'Mercado mensual de trueque de artículos, plantas, semillas y manualidades. Espacio para compartir excedentes y fortalecer la economía del don. Coordinado por María Silva.',
        startsAt: new Date(Date.now() + 28 * 86400000).toISOString(),
        endsAt: new Date(Date.now() + 28 * 86400000 + 5 * 3600000).toISOString(),
        location: 'Centro Social Semilla · Patio exterior',
        online: false,
        organizer: 'María Silva',
        organizerAvatar: 'https://api.dicebear.com/9.x/lorelei/svg?seed=maria-silva-estudio',
        organizerPageSlug: 'cooperativa-consumo',
        attendees: 25,
        accent: '#6366F1',
        tags: ['trueque', 'economia-solidaria', 'artesanias', 'intercambio'],
        tipoDetalle: 'mercado',
        publicoObjetivo: 'Todo el comunidad',
        requiereInscripcion: false,
        materiales: ['Artículos para trueque', 'Mesa y carteles'],
        colaboradores: ['maria-silva'],
        ejemplo: true,
        idEjemplo: 'evt-mercado-exchanged',
    },
];

// Propuestas de governance (simplificadas)
const propuestasData = [
    {
        id: 'prop-ejemplo-1',
        titulo: 'Ejemplo de propuesta de governance',
        meta: { tecnologiaApropiada: 'energía solar comunitaria', fuenteTecnologia: 'wiki-local' },
        votos_detalle: [],
        ejemplo: true,
        id_ejemplo: 'prop-ejemplo-1',
    } as any,
];

// Decisiones democráticas
const decisionesData = [
    {
        id: 'dec-ejemplo-1',
        propuesta_id: 'prop-ejemplo-1',
        titulo: 'Ejemplo decisión',
        estado: 'aprobada',
        fecha_decision: new Date().toISOString(),
        participacion: { total: 12, porcentaje: 80 },
        resultado: [{ opcion: 'si', votos: 10, porcentaje: 83.3 }],
        delegaciones: [],
        mandato: undefined,
        ejemplo: true,
        id_ejemplo: 'dec-ejemplo-1',
    } as any,
];

// Presupuesto común
const presupuestoData = {
    periodo: '2024',
    total_ingresos: 0,
    total_gastos: 0,
    saldo_final: 0,
    lineas: [],
    actualizado: new Date().toISOString(),
    ejemplo: true,
    id_ejemplo: 'presupuesto-ejemplo-1',
} as any;

// Entrada wiki
const wikiData = {
    id: 'wiki-ejemplo-1',
    titulo: 'Ejemplo entrada wiki',
    contenido: 'Contenido de ejemplo sobre tecnología apropiada',
    categoria: 'tecnologia',
    etiquetas: ['tecnologia', 'ejemplo'],
    fuente: 'https://ejemplo.local',
    verificada: false,
    enlaces_wiki: [],
    ejemplo: true,
    id_ejemplo: 'wiki-ejemplo-1',
} as any;

// Ruta de aprendizaje
const rutaData = {
    id: 'ruta-ejemplo-1',
    titulo: 'Ruta Ejemplo Computación',
    descripcion: 'Itinerario de aprendizaje en ciencias de la computación',
    categoria: 'educacion',
    etiquetas: ['computacion', 'itinerario'],
    hitos: [],
    ejemplo: true,
    id_ejemplo: 'ruta-ejemplo-1',
} as any;

// Reuniones
const reunionData = {
    id: 'reunion-ejemplo-1',
    titulo: 'Reunión de ejemplo',
    fecha: new Date().toISOString(),
    duracion_min: 90,
    lugar: 'Centro Social Semilla',
    asistentes: [],
    orden_del_dia: [],
    acuerdos: [],
    tareas: [],
    acta: 'Acta de ejemplo',
    ejemplo: true,
    id_ejemplo: 'reunion-ejemplo-1',
} as any;

// ── Modo limpiar ───────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const modoLimpiar = args.includes('--limpiar') || args.includes('-c');

async function main() {
    if (modoLimpiar) {
        console.log('🧹 Modo limpiar: elimininando cuenta de estudio y datos...');
        // Eliminar datos en orden que respete FK (tabla hija antes que padre)
        const tables = [
            'decisiones_democraticas', 'presupuesto_comun', 'entrada_wiki',
            'ruta_aprendizaje', 'reuniones', 'propuestas', 'grupos', 'paginas', 'perfiles', 'eventos'
        ];
        for (const t of tables) {
            const { error } = await supabase.from(t).delete().eq('ejemplo', true);
            if (error) console.warn(`Warning borrando ${t}:`, error.message);
            else console.log(`  • ${t} limpiado`);
        }
        // Cerrar sesión auth
        try { await supabase.auth.signOut(); } catch {}
        console.log('✅ Limpieza completada.');
        return;
    }

    // ── Modo siembra ─────────────────────────────────────────────────────────
    console.log('🌱 Modo siembra: creando cuenta de estudio y cargando datos...');

    // 1. Crear cuenta en auth (idempotente)
    console.log('Verificando/creando cuenta auth...');
    let userId: string | undefined;
    try {
        const { data, error } = await supabase.auth.signUp({
            email: TEST_EMAIL,
            password: TEST_PASSWORD,
        });
        if (error && error.status !== 409) {
            console.error('ERROR signup:', error.message);
        }
        userId = data.user?.id;
        // Si signup falló por usuario existe (409) o no hay userId, intentamos login
        if (!userId) {
            try {
                const { data: login, error: loginErr } = await supabase.auth.signInWithPassword({
                    email: TEST_EMAIL,
                    password: TEST_PASSWORD,
                });
                if (loginErr) {
                    console.error('ERROR signin (account may need signup first):', loginErr.message);
                } else {
                    userId = login.user?.id;
                }
            } catch (e: any) {
                console.warn('Warning: auth signin falló, continuando con inserciones de datos:', e.message);
            }
        }
        if (userId) {
            console.log('✅ Cuenta auth lista ->', userId);
        } else {
            console.warn('⚠️  No se pudo obtener userId de auth, continuando con inserciones de datos (usando service role)...');
        }
    } catch (e: any) {
        console.warn('Warning: error en auth operations, continuing with data inserts:', e.message);
    }

    // 2. Sembrar perfiles
    console.log('👥 Sembrando perfiles...');
    const perfilesInsert = perfilesEstudio.map((p: any) => ({
        id: p.id, nombre: p.nombre, handle: p.handle, avatar: p.avatar,
        bio: p.bio, procedencia: p.procedencia, intereses: p.intereses,
        rol: p.rol, fecha_union: p.fechaUnion, accent: p.accent,
        badges: p.badges, ejemplo: true, id_ejemplo: p.idEjemplo,
    }));
    const { error: pErr } = await supabase.from('perfiles').insert(perfilesInsert).select();
    if (pErr) console.error('Error perfiles:', pErr.message);
    else console.log(`  ✅ ${perfilesInsert.length} perfiles insertados`);

    // 3. Sembrar paginas
    console.log('📄 Sembrando paginas...');
    const paginasInsert = paginasEstudio.map((p: any) => ({
        id: p.id, slug: p.slug, name: p.name, kind: p.kind,
        description: p.description, descripcion_larga: p.descripcionLarga,
        tags: p.tags, accent: p.accent, avatar_url: p.avatarUrl,
        cover_url: p.coverUrl, member_count: p.memberCount, lat: p.lat,
        lng: p.lng, place_label: p.placeLabel,
        instalaciones: p.instalaciones, horario: p.horario,
        contacto_email: p.contacto?.email, contacto_telefono: p.contacto?.telefono,
        contacto_matriz: p.contacto?.matriz,
        enlaces_externos: p.enlacesExternos, ejemplo: true, id_ejemplo: p.idEjemplo,
    }));
    const { error: pgErr } = await supabase.from('paginas').insert(paginasInsert).select();
    if (pgErr) console.error('Error paginas:', pgErr.message);
    else console.log(`  ✅ ${paginasInsert.length} paginas insertadas`);

    // 4. Sembrar grupos
    console.log('👥 Sembrando grupos...');
    const gruposInsert = gruposEstudio.map((g: any) => ({
        id: g.id, slug: g.slug, name: g.name, kind: g.kind,
        description: g.description, proposito: g.proposito,
        reunion_habitual: g.reunionHabitual, coordinador: g.coordinador,
        accent: g.accent, avatar_url: g.avatarUrl, cover_url: g.coverUrl,
        member_count: g.memberCount, tags: g.tags,
        recursos_compartidos: g.recursosCompartidos, ejemplo: true, id_ejemplo: g.idEjemplo,
    }));
    const { error: gErr } = await supabase.from('grupos').insert(gruposInsert).select();
    if (gErr) console.error('Error grupos:', gErr.message);
    else console.log(`  ✅ ${gruposInsert.length} grupos insertados`);

    // 5. Sembrar eventos
    console.log('📅 Sembrando eventos...');
    const eventosInsert = eventosEstudio.map((e: any) => ({
        id: e.id, slug: e.slug, system: e.system, kind: e.kind,
        title: e.title, cover: e.cover, description: e.description,
        starts_at: e.startsAt, ends_at: e.endsAt, location: e.location,
        online: e.online, organizer: e.organizer, organizer_avatar: e.organizerAvatar,
        organizer_page_slug: e.organizerPageSlug, attendees: e.attendees,
        accent: e.accent, tags: e.tags, tipo_detalle: e.tipoDetalle,
        publico_objetivo: e.publicoObjetivo, requiere_inscripcion: e.requiereInscripcion,
        cupo: e.cupo, materiales: e.materiales, colaboradores: e.colaboradores,
        ejemplo: true, id_ejemplo: e.idEjemplo,
    }));
    const { error: eErr } = await supabase.from('eventos').insert(eventosInsert).select();
    if (eErr) console.error('Error eventos:', eErr.message);
    else console.log(`  ✅ ${eventosInsert.length} eventos insertados`);

    // 6. Sembrar propuestas
    console.log('📋 Sembrando propuestas...');
    const { error: prErr } = await supabase.from('propuestas').insert(propuestasData).select();
    if (prErr) console.error('Error propuestas:', prErr.message);
    else console.log(`  ✅ ${propuestasData.length} propuestas insertadas`);

    // 7. Sembrar decisiones democráticas
    console.log('✅ Sembrando decisiones democráticas...');
    const { error: dcErr } = await supabase.from('decisiones_democraticas').insert(decisionesData).select();
    if (dcErr) console.error('Error decisiones:', dcErr.message);
    else console.log(`  ✅ ${decisionesData.length} decisiones insertadas`);

    // 8. Sembrar presupuesto común
    console.log('💰 Sembrando presupuesto común...');
    const { error: pbErr } = await supabase.from('presupuesto_comun').insert(presupuestoData).select();
    if (pbErr) console.error('Error presupuesto:', pbErr.message);
    else console.log(`  ✅ presupuesto insertado`);

    // 9. Sembrar entrada wiki
    console.log('📚 Sembrando entrada wiki...');
    const { error: wkErr } = await supabase.from('entrada_wiki').insert(wikiData).select();
    if (wkErr) console.error('Error wiki:', wkErr.message);
    else console.log(`  ✅ entrada wiki insertada`);

    // 10. Sembrar ruta de aprendizaje
    console.log('🧭 Sembrando ruta de aprendizaje...');
    const { error: rtErr } = await supabase.from('ruta_aprendizaje').insert(rutaData).select();
    if (rtErr) console.error('Error ruta:', rtErr.message);
    else console.log(`  ✅ ruta insertada`);

    // 11. Sembrar reuniones
    console.log('📝 Sembrando reuniones...');
    const { error: rErr } = await supabase.from('reuniones').insert(reunionData).select();
    if (rErr) console.error('Error reunion:', rErr.message);
    else console.log(`  ✅ reunion insertada`);

    console.log('✅ Siembra completada.');
    console.log(`📍 Cuenta: ${TEST_EMAIL}`);
    console.log('🔑 Usa estas credenciales para iniciar sesión en http://localhost:3000');
    console.log(`   Email: ${TEST_EMAIL}`);
    console.log(`   Password: ${TEST_PASSWORD}`);
}

// Ejecutar
main().catch((err) => {
    console.error('Error fatal:', err);
    process.exit(1);
});