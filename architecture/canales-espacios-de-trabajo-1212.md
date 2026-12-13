# Cada canal de MetaGenesis es un espacio de trabajo · primera pieza (12-12)

Palabra de Maggasukha (12-12): «los otros canales deben tener sus propios folders y archivos… abribles desde ahí y
usables con todas las características editables de los archivos de la biblioteca de starseed os… incluyendo las
memorias y recuerdos por niveles de prioridad de los directores y agentes y los folders usados en cada parte y el
mismo código del programa como una IDE profesional». Por la noche añadió: los folders y archivos 3D y 2D deben ser
los de los cerebros de StarSeed OS, con su biblioteca sincronizada a MetaGenesis y vinculados a cada canal (nodo de
la Maggabox, esta Mac, Google Drive, Oracle A1, Cloudroom, GitHub y Google Colab), todos con enlaces a sus
ubicaciones, su historial de versiones y opciones para editar con un agente o bot de MetaGenesis.

Esta pieza es la primera, y solo de lectura: cada canal muestra sus carpetas y archivos, dónde viven y sus versiones.

## 1 · Modelo

Canal → **raíces**. Una raíz es una carpeta con nombre llano. Código: `src/lib/canales/espacio-canal.ts`.

| Campo | Qué es |
|---|---|
| `tipo` | `biblioteca` (documentos y reglas), `codigo` (programa), `memorias` (recuerdos y notas), `entregas` (lo producido) |
| `ruta` | carpeta real del repo, sin barra final; en la raíz `capa`, el nombre de la capa |
| `fuente` | `repo` (versionada) o `capa` (la capa «Producción StarSeed» de la Biblioteca) |
| `prefijos` | opcional: solo se ven los elementos del primer nivel cuyo nombre empiece así |

Raíces de hoy (todas comprobadas por una prueba que recorre el repo):

| Canal | Raíces |
|---|---|
| principal | `memory`, `architecture`, `.claude/agents` |
| general | `scripts/puente`, `src/components/mando`, `architecture` |
| audiovisual | capa Producción StarSeed, `memory/diseno`, `memory/produccion`, `design-system/starseed-system`, `architecture/diseno-referencias` |
| contactos | `scripts/puente` (`alcance_*`, `agente_alcance`, `peticiones_alcance`), `architecture` (`alcance-*`, `canal-contactos*`, `mensajeria-contactos*`), `.claude/agents` (`direccion-difusion`), `src/app/(app)/contactos` |

**Medios** (`mediosDe`): solo los que se pueden afirmar con lo que hay en el repo.
- Carpeta versionada: «Esta Mac» (copia de trabajo) y «GitHub» (`https://github.com/StarSeedSystem/starseed-system/tree|blob/main/<ruta>`).
- Capa de producción: «Biblioteca de StarSeed» (`/library?tab=personal&capa=produccion-starseed&ruta=…`), «Maggabox» (es su
  fuente) y «Google Drive (espejo)» (lo que refleja `scripts/puente/espejo_capa.py`; el enlace sale por archivo).
- Si no se sabe, no se pone. Oracle A1, Cloudroom y Colab no aparecen todavía (ver §3).

## 2 · Qué entra ahora

- Panel plegado «Carpetas y archivos del canal» dentro del canal (`src/components/mando/archivos-canal.tsx`, montado en
  `panel-chat-especializado.tsx`): raíces como pestañas, migas, lista (carpetas primero), vista de texto o código con
  números de línea, ficha para binarios, «Dónde está», «Versiones» (fecha, autor, asunto y enlace al commit).
- «Abrir en la Biblioteca» (solo en la capa de producción) y «Pedir un cambio a un agente»: escribe «Cambia `<ruta>`: » en
  el cuadro de mensaje de ESE canal. La persona termina la frase y la envía; el panel no manda nada solo.
- API de solo lectura `GET /api/mando/canales/archivos?canal=&ruta=&ver=lista|archivo|historial`, con la misma puerta
  (`guardianMando`) que las demás `/api/mando/*`. Lógica en `espacio-canal-servidor.ts` (solo servidor).
  Lista: tope 500 entradas. Archivo: tope 200 KB con aviso «recortado»; un binario da solo sus datos. Historial:
  `git log --follow -n 20` con `execFile` y argumentos en lista; sin git o sin versiones, lista vacía.
- Pendiente de montar: el canal **principal** se pinta en `chat-director.tsx`, no en el panel; se monta con
  `<ArchivosCanal canal="principal" onPedirCambio={…} />` en el cuadro de su propio chat.

## 3 · Qué queda para las siguientes piezas

1. **Árbol 3D/2D de los cerebros**: las mismas carpetas y archivos ramificados que los cerebros de StarSeed OS, con su biblioteca sincronizada.
2. **Edición en el sitio** con las herramientas de la Biblioteca y la Protomolécula (hoy solo se pide el cambio a un agente).
3. **Explorador de código completo tipo IDE**: buscar, abrir varias pestañas, comparar versiones, el programa entero.
4. **Memorias por prioridad** de cada director y agente, y los folders que usa cada parte.
5. **Estado de sincronía por medio en vivo**: Maggabox, Oracle A1, Cloudroom, Google Drive y Google Colab, con su enlace real.

## 4 · Reglas de seguridad (las cumple `rutaPermitida` y el servidor)

- Solo dentro de una raíz del canal. La raíz de otro canal se niega; las mayúsculas no abren otra raíz (`MEMORY/` no vale).
- Sin `..`, sin rutas absolutas ni de unidad (`C:`), sin `://`, sin `~`, sin caracteres nulos. También se niega si la ruta
  codificada (`%2e%2e`, y hasta cuatro capas de `%`) esconde esas trampas.
- Nunca, sin mirar mayúsculas: `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*credential*`, `*backup_code*`, `id_rsa*`,
  `.git/`, `node_modules/`, `.ssh/`, `.gnupg/` y carpetas `claves`, `keys`, `secrets`, `credentials`. Tampoco se listan.
- El servidor resuelve la ruta real y niega todo enlace simbólico que salga de la raíz (no se lista ni se abre).
- Solo lectura: esta pieza no escribe, borra ni ejecuta nada. Las lecturas son por lotes pequeños y con tope.
- Los errores van en llano y sin rutas del disco ni contenido de lo negado.
- Las pruebas usan carpetas temporales y lecturas inyectadas (`git`, capa); nunca red, GitHub ni carpetas reales del hogar.
