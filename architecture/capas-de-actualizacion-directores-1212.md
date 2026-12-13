# Contrato · Capas de actualización: quién decide y quién aprueba (2026-12-12, noche)

Palabra de Maggasukha (dueño y desarrollador), 12-12: «los directores deben decidir inteligentemente pero sin
esperar; cuando cada tarea acabe deben analizar en qué capa de actualización se debe realizar; las compilaciones de
versiones de prueba u oficiales deben enlistarse y evitar realizar tantas a menos de que sea importante; se debe
avisar al canal principal y preguntar cuando sea oportuno y siempre especificar por qué medio se actualiza algo;
todas las que requieran compilación deben ser aprobadas [por él]; las que puedan aplicarse directamente en todos
los medios sin compilar ni reinstalar las apps tienen permiso de los directores; toda esa información de cada capa
con sus cambios en línea de tiempo de versiones debe aparecer en MetaGenesis con vínculos directos a los canales
de producción».

Se apoya en `architecture/actualizaciones-por-capas-y-niveles.md` (capas datos|interfaz|sw|servicios|modelos|nativa)
y en lo que ya corre: `scripts/puente/autopublicar.py` (web), `director_pruebas.py` + `director_pruebas_logica.py`
(compilaciones de prueba; cola `~/.starseed/produccion/pruebas-peticiones/<id>.json`), `director_lanzamientos.py`
(oficiales), `acciones-de-alex.py` (acciones aprobables), `sincronizador_direccion.publicar_en_canal_especializado`.

## 1 · Capa de un lote (función pura, por las rutas cambiadas)

| Capa | Rutas (ejemplos) | Medio por el que llega | ¿Reinstalar? | Quién decide |
|---|---|---|---|---|
| `datos` | `starseed_memory_root/**`, `memory/**`, `architecture/**`, `docs/**`, `*.md`, `config/**` que se lee en caliente | datos en vivo (Mac, A1, Maggabox, Supabase) | No | directores |
| `servicios` | `scripts/**` (sobre todo `scripts/puente/**`), `deploy/**`, `.github/workflows/**` salvo native-build | servicios de MetaGenesis (Mac, A1, Maggabox): se recargan solos | No | directores |
| `modelos` | `config/capas-astraura.json`, manifiestos de modelos | descarga verificada en cada neurona | No | directores |
| `sw` | `public/sw-*.js`, `src/lib/pwa/**` | web (GitHub → Vercel) | No | directores |
| `interfaz` | `src/**`, `public/**`, `package.json`, `package-lock.json`, `next.config.*`, `tailwind.*`, `tsconfig.json` | web (GitHub → Vercel) y pantalla de MetaGenesis (la compila el A1) | No | directores |
| `nativa` | `native/**` (p. ej. `native/src-tauri/**`), `.github/workflows/native-build.yml`, iconos/permisos de la app | compilación de las apps (prueba u oficial) y actualización desde dentro o reinstalación | Sí | **Maggasukha aprueba** |

Un lote puede tener varias capas. Orden de gravedad: nativa > interfaz > sw > modelos > servicios > datos.
Las pruebas (`test_*.py`, `__tests__/**`, `*.test.ts(x)`) siguen a la capa de lo que prueban y no cuentan solas
(un lote solo de pruebas es `datos`). Lo que no encaje en nada: `datos`.

## 2 · Qué hace un director al publicarse un lote

1. Clasifica el lote (rutas entre el último sha publicado y el nuevo).
2. Capas sin reinstalar: se aplican solas por su medio (lo de hoy) y se anota UNA fila por capa en el registro.
3. Si hay capa `nativa`: NO se compila. El cambio entra en la **lista de compilaciones** (un grupo abierto por
   canal: `pruebas`), acumulando; se compila solo el último sha del grupo cuando Maggasukha lo apruebe.
4. UN aviso por lote al canal Principal (con espejo a Telegram), en llano, que SIEMPRE dice el medio:
   «Actualización aplicada · interfaz y servicios · por la web (Vercel) y los servicios de la Mac y el A1 · 7
   cambios: … · no hace falta reinstalar nada». Y si abrió o creció la lista: «Hay 3 cambios que solo llegan con
   una compilación de prueba de las apps (capa nativa). ¿Apruebas compilarla?» — la pregunta se hace una vez al
   abrir el grupo y como mucho se recuerda cada 12 h; con `importante` se pregunta en el acto.

## 3 · Lista de compilaciones y aprobación

- Toda petición `compilar` (prueba) que no venga del dueño queda `esperando-aprobacion`. Los directores, Hermes,
  Claude y las órdenes MCP (`mcp_director_ordenes._h_compilar`) piden; nunca aprueban.
- Viene del dueño (y vale como aprobada) solo: el botón de MetaGenesis con su sesión
  (`/api/mando/lanzamientos/pruebas/control`), `director_pruebas.py pedir … --aprobada-por-dueno` en SU terminal, o
  aprobar la acción en `acciones-de-alex` / botón «Aprobar» de la lista.
- Agrupar: mientras un grupo espera, las peticiones nuevas se suman a él (se guarda la lista de cambios y manda el
  sha más reciente). Tope: 2 compilaciones de prueba al día salvo `importante` (config en `config/lanzamientos.json`:
  `pruebas.tope_dia`, `pruebas.recordar_h`). Aprobada una, compila la última, nunca las intermedias.
- Oficiales: siguen su camino actual (prueba aprobada → oficial, con la aprobación que ya existe); nada se
  etiqueta ni se lanza sin esa aprobación.

## 4 · Registro único

`starseed_memory_root/mando/versiones-capas.jsonl` (una línea por hecho, solo añadir, con cerrojo):
`{t, capa, medio, sha, desde_sha, n_commits, resumen, cambios:[asuntos…≤12], estado, canal, tareas:[ids], quien}`
con `estado ∈ aplicada | en-lista | esperando-aprobacion | aprobada | compilando | publicada | rechazada | fallida`
y `canal ∈ principal | general | audiovisual | contactos` (el canal de producción al que pertenece el cambio: por
el prefijo de la tarea o las rutas; por defecto `general`).

## 5 · MetaGenesis

Publicación › Actualizaciones: «Línea de versiones por capa» (qué llegó, por qué medio, cuándo, con enlace al
canal de producción —pestaña Director, canal— y al commit) y «Compilaciones en lista» (grupo abierto, cambios
acumulados, botones Aprobar / Rechazar que usan lo que ya existe). Nada de números inventados: cada fila sale del
registro, de `autopublicar-estado.json`, de `lanzamientos-estado.json` o de las peticiones de prueba.
