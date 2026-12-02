# Biblioteca: perfil de la cuenta y capas de la cuenta sincronizadas (BIB1201 · 01-12-2026)

Contrato de la dirección (Claude), por petición de Maggasukha (chat de producción, 01-12 17:52): «en la biblioteca hay un
error, dice que mi cuenta todavía no tiene un perfil en el botón Cerebros de contexto; debería detectar mi cuenta con mi
perfil y los vínculos del cerebro StarSeed […] y venir los folders completos organizados de todo StarSeed de cada área y
canal de producción, como los de Google Drive, sincronizados desde la Maggabox, actualizados automáticamente desde
cualquier medio». Se apoya en lo que existe: `src/lib/profiles/profiles.ts`, `src/lib/library/library-brains.ts`,
`src/lib/storage/` (carpetas vinculadas, carpetas remotas, driver de neurona), `src/lib/almacenes/`,
`architecture/almacenes-cerebros.md`, `scripts/puente/sincronizar_capa_personal.py` (PRO1130D),
`scripts/puente/cerebro_fuentes_sync.py` (CER1201Sa) y `contexto_agente.py` (PRO1130Fb). Se amplía, no se reescribe.

## 1. Diagnóstico (medido el 01-12 con SQL de solo lectura)

1. **«Tu cuenta todavía no tiene ningún perfil»**: `LibraryBrainsPopover` usa `useActiveProfile()` → `listMyProfiles()`
   → tabla `os_account_profiles`. En la base REAL del OS (la de `NEXT_PUBLIC_SUPABASE_URL` de `.env.local`) esa tabla
   está **vacía: 0 facetas para las 4 cuentas** (`alexbordon`, `maleespejel`, `maggasukha`, `terrancecarter3607`); los
   perfiles reales viven en `os_profiles` (`handle`, `display_name`, `avatar_url`, `cover_url`, `bio`, `visibility`,
   `kind = sovereign`, `is_default`) y en `profiles`. Las facetas nunca se migraron ni se crean solas.
   - Nada se reparó a mano en la base de producción (la escritura con la clave de servicio no está autorizada): la
     faceta la crea BIB1201A desde la sesión de cada cuenta (RLS `account = auth.uid()`), o la persona en Ajustes →
     Perfiles. Ojo: el proyecto de Supabase «StarSeed OS» del conector de Claude NO es el que usa la app.
2. **Sin carpetas de la cuenta en la Biblioteca**: las carpetas vinculadas se guardan en `localStorage` del aparato
   (`starseed.almacenamiento…`, `carpetas-vinculadas.ts`): no viajan con la cuenta ni a otros medios. La capa
   «Producción StarSeed» existe en la Maggabox (`~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed`,
   `capa.json` con 14 proyectos y su carpeta de Drive) y en Drive (raíz `1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY`), pero la
   Biblioteca no tiene ni registro por cuenta ni vista que la lea. PRO1130Fb solo tocó el contexto de los agentes.
3. `sincronizar_capa_personal.py` existe pero **no está programado** (no hay launchd ni timer) y solo sube fichas y
   ligeros; no hay manifiesto vivo que la Biblioteca pueda leer.

## 2. Principio

- La cuenta es la identidad: lo que se abre en cualquier medio con la cuenta de Maggasukha trae su perfil, sus
  cerebros y sus capas, sin configurar nada en cada aparato.
- **Datos privados nunca a Supabase**: en Supabase solo va el **puntero** de cada capa (id, nombre, nodo, ruta
  relativa, id de la carpeta raíz de Drive, canal de MetaGenesis que la administra). El árbol y los archivos se leen
  en vivo del nodo (Maggabox) por la malla/relevo que ya existe, o de Drive con el token del usuario en el cliente.
- Nada se pierde ni se pisa: conflictos = dos variaciones y aviso; los borrados no se propagan solos.

## 3. Tareas

### BIB1201A · Perfil por defecto automático (prioridad 99)
- `profiles.ts`: `asegurarPerfilPorDefecto()`; si `listMyProfiles()` devuelve `[]` con sesión, crea la faceta por
  defecto desde `os_profiles` (o `profiles`) de la cuenta: `handle` (si choca con el UNIQUE global, sin handle),
  `name = display_name`, avatar, portada, bio, `visibility`, `kind personal`, `is_default true`. Idempotente, nunca
  lanza, una sola vez por sesión (cerrojo en memoria). `useMyProfiles` la usa en su primera carga.
- Migración **sin aplicar** (la aplica la dirección tras revisarla): `supabase/migrations/…_bib1201a_perfil_por_defecto.sql`
  con el relleno de facetas que faltan y un disparador `AFTER INSERT ON os_profiles` que crea la faceta si no existe.
- El popover ya no dice «no tiene perfil» mientras se asegura (estado «Preparando tu perfil…»).
- Pruebas vitest con Supabase simulado: cuenta sin facetas → se crea una; con facetas → no toca nada; choque de handle.

### BIB1201B · «Capas de mi cuenta» en la Biblioteca (prioridad 97)
- `src/lib/library/capas-cuenta.ts`: registro por cuenta en `entity_state(user:<uid>, 'library-capas')` con SOLO
  punteros. Semilla: «Producción StarSeed» (nodo `maggabox`, ruta `capas_privadas/maggasukha/produccion-starseed`,
  Drive `1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY`, canal «Producción audiovisual · diseño»). Se suman las capas que publique
  BIB1201C.
- Vista en «Mi biblioteca» (`library/page.tsx` + `components/library/capas-cuenta-panel.tsx`): árbol categorías →
  proyectos → etapas → archivos, leído del `manifiesto.json` de la capa: (1) por el transporte de neurona/relevo que ya
  usan control remoto y almacenes (no inventes uno), (2) si el nodo no está en línea, de Drive con el token del usuario
  (`carpetas-remotas.ts`). Insignias por archivo: Maggabox · Drive · en ambos · difiere · fuera de línea. Abrir: Doc de
  Drive o descarga desde el nodo. Se refresca al cambiar la versión del manifiesto. Nunca una lista vacía fingiendo que
  no hay nada: se dice qué falta (nodo fuera de línea, sesión de Drive caducada).
- Los cerebros de contexto del perfil activo pueden leer estas capas (acceso lectura por defecto).
- Pruebas: registro, fusión de manifiestos, insignias, estados sin nodo y sin Drive.

### BIB1201C · Sincronía viva Drive ↔ Maggabox de todas las capas de la cuenta (prioridad 97)
- Amplía `sincronizar_capa_personal.py` (no lo dupliques) y crea `scripts/puente/capas_cuenta.py`:
  - registro `~/.starseed/produccion/capas-cuenta.json` (capas: Producción StarSeed; y, por inventario de Drive, las
    áreas de StarSeed de «Pláticas y videos», la Fundación, la identidad y el resto de carpetas raíz de StarSeed,
    cada una en `capas_privadas/maggasukha/<área>`; las nuevas entran como «propuesta» en el informe hasta que la
    dirección las active);
  - por capa: listar Drive (desde el A1, que tiene las credenciales; nunca se copian credenciales entre nodos) y la
    Maggabox (ssh de `mb.sh`); crear las carpetas que falten en ambos lados; Docs de Drive → `.md` + enlace en la
    Maggabox; archivos ligeros nuevos de la Maggabox (≤ 25 MB, tipos de `EXTENSIONES_LIGERAS`) → Drive; pesados se
    quedan en la Maggabox con su índice `pesados.md` en Drive; conflicto → las dos versiones como variaciones y aviso;
    borrados: se marca «ausente desde», no se borra;
  - escribe `manifiesto.json` versionado en la raíz de cada capa (árbol con ids de Drive, sha256, tamaño, mtime,
    origen y enlace) para la Biblioteca (BIB1201B) y para `contexto_agente.py` (los agentes saben qué hay por proyecto
    y etapa), y la lista de capas para el registro de la cuenta.
- Programación: cada 30 min desde la pasada del director cuando la Mac está encendida; sin la Mac, desde el A1 cuando
  alcance la Maggabox por la malla (si no la alcanza, solo el lado Drive y se dice).
- Pruebas sin red: árbol simulado de Drive y de la Maggabox, conflictos, pesados, borrados, manifiesto.

## 4. Reglas

Pruebas de cada archivo; tsc; sin dependencias npm nuevas; nada de datos privados en Supabase, modelos de pago ni
contenedores compartidos; credenciales solo en su nodo (600); nada se publica fuera de su cuenta; verificación en
localhost con la cuenta de Maggasukha antes de dar algo por hecho.
