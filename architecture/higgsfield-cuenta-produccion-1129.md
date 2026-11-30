# Higgsfield · cuenta de producción @maggasukha, Blender en la malla y Poly Haven · contrato y cola HGF1129

**Fecha:** 2026-11-29 · **Sustituye en lo que choque a** `architecture/higgsfield-aprobado-1113.md` (sus reglas de
aprobación siguen vigentes).

## 1. Pedido de Maggasukha (2026-11-29, chat de producción)

1. **Cambiar la cuenta vinculada de Higgsfield** de la de la Fundación a la cuenta **@maggasukha** (plan Plus,
   **1000 créditos al mes**) en todos los medios de MetaGenesis: nodos y neuronas, Hermes, Claude, Antigravity y los
   canales de producción. Trasladar los proyectos y contextos con sus configuraciones.
2. **Usar los créditos con inteligencia y solo en proyectos aprobados por Maggasukha**, desde cualquier medio del
   canal de producción audiovisual y diseño, con modelos y contextos preparados profesionalmente para cada pieza.
3. **La CLI de Higgsfield instalada en todos los nodos y neuronas de producción y desarrollo**, y **en la librería de
   StarSeed OS como opción instalable en cualquier medio**.
4. **Poly Haven** (https://polyhaven.com, CC0) como referencia de texturas, HDRI, modelos y escenarios.
5. **Blender gratis en todos los nodos** (Mac, Oracle A1, la malla p2p) como herramienta principal. **Las GPU de
   alquiler de Higgsfield solo en casos muy concretos, con aprobación y supervisión de Maggasukha.**
6. **Orden de trabajo:** idea bien desarrollada → guion profesional → storyboard → plan descriptivo de cada escena →
   bocetos profesionales en Blender local → carpetas categorizadas con assets, referencias, enlaces y archivos →
   aprobación → traducción a vídeo profesional en Higgsfield.
7. **Modelos:** probablemente **MAGI-2** (económico, buena calidad, eficiente), pero cada caso se elige con los
   lanzamientos nuevos, con **sugerencias automáticas por proyecto**.

## 2. Hecho por la dirección (Claude) el 2026-11-29, provisional y fuera del repo

- **Cuenta:** el conector de Claude ya usa la cuenta nueva (workspace `fdbc7ecf…`, Plus, 1000,4 créditos). Claude Code
  de la Mac usa ese mismo conector. Hermes y Antigravity no tienen Higgsfield propio: usan la CLI del nodo.
- **Proyectos trasladados:** los 8 proyectos de Cinema Studio se recrearon en la cuenta nueva con su nombre, color,
  emoji y descripción, más una carpeta nueva **«00 Bocetos Blender»**. La cuenta vieja no tenía archivos, Soul IDs ni
  subidas: solo estructura. Respaldo completo: `~/.starseed/produccion/higgsfield/respaldo-cuenta-fundacion-2026-11-29.json`.
- **Mapa vivo:** `~/.starseed/produccion/higgsfield/proyectos.json` (claves iguales; `anterior` = id viejo) y
  `cuenta.json` (perfil, workspace, plan, créditos al mes). El mapa viejo queda en `proyectos-fundacion-2026-11-13.json`.
- **CLI 1.2.2 con la cuenta nueva:** Mac ✅ y Maggabox ✅ (binario oficial verificado por sha256, sin node ni sudo:
  `~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh`; inicio de sesión por túnel al puerto 8765:
  `hf-login-remoto.sh`). **A1: pendiente**, estaba colgado y sin SSH. La sesión de la Fundación de la Mac queda
  guardada aparte (600).
- **Guardia v2** (`~/.local/bin/higgsfield` en Mac y Maggabox; fuente: `~/.starseed/herramientas/a1-guiones/higgsfield-guardia.sh`):
  - sin aprobación solo pasa lo que no gasta: cuenta, workspace, modelos, presets, voces, auth, `generate cost/list/get/wait`,
    proyectos, carpetas y assets (salvo borrar), `upload`, `soul-id list/get`, `workflow list/get`;
  - para generar, `HIGGSFIELD_APROBACION=<id>` debe existir en un `aprobaciones.json` con estado «aprobada», quién y
    cuándo, **y su sha256 debe coincidir con la orden exacta**. La v1 dejaba pasar cualquier valor.
  - Probado: sin id, con id falso, con la aprobación de prueba vieja y con la orden cambiada → código 3. Con una
    aprobación válida en un directorio temporal y `echo` como binario → pasa.
- **Datos de prueba apartados:** las pruebas de HGF1113 escribieron `propuestas.json`, `presupuestos.json` y
  `gasto.jsonl` falsos en `~/.starseed/produccion/higgsfield/`; se movieron a `pruebas-1113/`.
- **Cotizaciones reales** (CLI, no gastan): `~/.starseed/produccion/higgsfield/cotizaciones-2026-11-29.json`.

| Modelo (clip de 5 s) | Créditos | Uso |
|---|---|---|
| **MAGI-2** `magi_2` · 1080p · audio | **12,5** (2,5/s; 30 s = 75) | Planos finales desde fotogramas de Blender (inicio y fin) |
| Seedance 2.0 Mini · 720p | 5 | Borradores de movimiento |
| Grok Video 1.5 Lite · 720p | 5 | Borradores |
| MiniMax H3 Max · 768p | 12,5 | Alternativa |
| FLUX 3 Video · 1080p | 40 | Continuación y fotogramas intermedios |
| Seedance 2.0 · 1080p | 60 | Identidad y referencias |
| Cinema Studio 3.0 · 1080p | 65 | Plano clave aprobado |
| Seedance 2.5 · 720p / 1080p | 35 / 80 | Multi-plano |
| Cinema Studio 4.0 · 1080p | 80 | Solo planos clave con motivo |

Con 1000 créditos al mes caben ≈400 s (≈6,5 min) de planos finales MAGI-2. MAGI-2: `start_image` no se combina con
referencias; `end_image` exige `start_image`; 4-30 s; solo 1080p.

**Blender:** Mac 5.2.3 LTS con Metal ✅. Maggabox (Debian 13 x86_64, 4 núcleos, 3 GB de RAM, 390 GB libres): sin
Blender, sin sudo ni librerías X/GL; falta una orden de Maggasukha (`sudo apt install -y blender`, 4.3.2). A1: por
comprobar cuando vuelva. **Poly Haven:** la API responde 200 desde la Mac y la Maggabox.

**Hallazgos para el enjambre** (las tareas los resuelven):
- `higgsfield_aprobado.py` comprueba la sesión con `HIGGSFIELD_API_KEY`, que es la API de pago aparte, y no pasa
  `HIGGSFIELD_APROBACION` al lanzar: la guardia lo bloquearía siempre.
- `higgsfield_sync.py` tiene el id del proyecto de marca viejo escrito a mano (`b229e2b5…`) e inventa `project_id`
  con `uuid4()` en vez de crear el proyecto.
- `starseed_memory_root/produccion/higgsfield/propuestas.json` tiene 15 propuestas «pendiente»: casi todas son las
  mismas dos repetidas a diario, con sintaxis inválida (`higgsfield generate seedance_2_0` en vez de
  `generate create`) y créditos inventados, no cotizados.

## 3. Reglas que no cambian

1. Nada se genera sin una aprobación de Maggasukha por pieza o por presupuesto de proyecto. La propuesta lleva
   proyecto, pieza, modelo y motivo, la orden exacta, las tomas y los créditos **cotizados** con `generate cost`.
2. Una llamada nunca se repite para «reintentar». Se registra el gasto real y se avisa al 80 % del tope.
3. El símbolo de StarSeed no se genera con IA; los colores salen de los tokens; nada se publica sin su palabra; su
   nombre no va en el material oficial. **Ningún correo de cuenta en el repo**: se dice «cuenta de producción
   @maggasukha».
4. Sesiones y tokens solo en `~/.config/higgsfield` de cada nodo (600). Nunca en el repo, Drive, Supabase, registros
   ni Telegram. Cada nodo inicia su propia sesión; no se copian credenciales entre nodos.
5. Las GPU de alquiler de Higgsfield nunca se alquilan solas: necesitan aprobación con GPU, horas máximas, precio por
   hora cotizado y parada automática.

## 4. Flujo de producción profesional (lo siguen todos los agentes)

| Etapa | Qué sale | Dónde | Gasta |
|---|---|---|---|
| 0. Idea | Tesis, público, emoción, duración, formato, fase de la Matriz | paquete › `00 Guion` | No |
| 1. Guion profesional | Guion por escenas con voz, texto en pantalla y sonido | `00 Guion` (versiones; la aprobada marcada) | No |
| 2. Storyboard | Viñetas por plano y animática | `01 Storyboard` | No |
| 3. Plan de escenas | Por escena: plano, lente, movimiento, luz y paleta (tokens), duración, sonido, referencias, modelo previsto | `02 Escenas/escenas.json` + `.md` | No |
| 4. Bocetos en Blender local | `.blend`, fotogramas de inicio y fin 1920×1080, animática 3D; materiales y HDRI de Poly Haven | `03 Bocetos Blender` y Higgsfield «00 Bocetos Blender» (subir no gasta) | No |
| 5. Referencias y assets | Imágenes, enlaces, texturas, HDRI, modelos, audio y tipografías con licencia y URL | `04 Referencias`, `05 Assets` y Higgsfield «01 Referencias» | No |
| 6. Aprobación | Maggasukha aprueba el paquete y el presupuesto de créditos del proyecto | `paquete.json` | No |
| 7. Higgsfield | Borradores 720p y planos finales (MAGI-2 por defecto) desde los fotogramas de Blender | `06 Higgsfield` (prompts, cotizaciones, aprobaciones); Higgsfield 02, 03 y 04 | **Sí, con aprobación** |
| 8. Montaje | Montaje, etalonaje por fase, mezcla y exportes 16:9 y 9:16 | `07 Montaje y finales` | No |

- El paquete vive en Drive, en «Pláticas y videos › Videos › Proyectos en desarrollo › <proyecto>»; se reutiliza la
  carpeta que ya exista. Lo pesado (`.blend`, renders, HDRI) va al almacén de la Maggabox
  (`~/StarSeed-almacen/pesados/produccion/<proyecto>`) con un enlace en Drive.
- `paquete.json` guarda la etapa, versión, estado (borrador, en revisión, aprobado) y aprobador de cada etapa. **Ningún
  agente propone gasto en Higgsfield mientras las etapas 1 a 5 no estén aprobadas;** entonces propone el siguiente
  paso del flujo, que no gasta.
- **Elección de modelo por plano:** primero borrador barato (Seedance 2.0 Mini o Grok Lite a 720p, 5 créditos cada 5 s)
  solo si el movimiento es dudoso; el final, en MAGI-2 1080p con el fotograma de Blender como `start_image`, y
  `end_image` si el plano lo pide. Un modelo premium necesita motivo escrito en la propuesta.
- **Blender primero y gratis:** Mac (Metal, EEVEE o Cycles GPU), A1 y Maggabox (Cycles CPU sin pantalla), repartido
  por capacidad (`~/.starseed/capacidades-nodos.json`). Las GPU de Higgsfield solo con aprobación (regla 5).

## 5. Cola HGF1129 (`starseed_memory_root/olas/cola-hgf1129.json`, adelantada por orden de Maggasukha)

| Tarea | Qué |
|---|---|
| HGF1129A | Cuenta nueva en el repo: sin ids ni correos escritos a mano; el mapa y la cuenta se leen de `~/.starseed/produccion/higgsfield/`; docs al día |
| HGF1129B | `higgsfield_aprobado.py` coherente con la guardia: sesión por CLI, `HIGGSFIELD_APROBACION` al lanzar, presupuesto mensual de la cuenta, gasto real cruzado con `account transactions`, pruebas en directorios temporales; guardia v2 versionada con pruebas |
| HGF1129C | Propuestas de calidad: sin duplicados, sintaxis real, créditos cotizados, puerta del paquete; las 15 pendientes repetidas pasan a «sustituida» |
| HGF1129D | Catálogo vivo de modelos y precios, con sugerencias automáticas por proyecto cuando sale un modelo o cambia un precio |
| HGF1129E | Paquete de producción por proyecto (`paquete_produccion.py` + `paquete.json`) en Drive, la Maggabox y Higgsfield |
| HGF1129F | Blender en la malla (`instalar_blender_nodo.py`, `blender_trabajo.py`) y cliente de Poly Haven (`polyhaven.py`) |
| HGF1129G | GPU de Higgsfield: aprobación de tipo «gpu» con tope de horas y créditos, y parada automática; nunca alquiler solo |
| HGF1129H | Librería de StarSeed OS: Higgsfield CLI (y Blender) instalables en cualquier medio; `instalar_higgsfield.py` para nodos |
| HGF1129I | Contextos de los agentes de diseño y producción: flujo, costes, MAGI-2, Poly Haven, GPU y la skill `claude-video-studio` sin la API de pago |
| HGF1129J | Mando: panel de Higgsfield con créditos del mes, gasto por proyecto, propuestas para aprobar o rechazar y modelos sugeridos |
