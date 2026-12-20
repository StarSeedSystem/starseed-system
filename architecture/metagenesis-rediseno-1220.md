# MetaGenesis por temas · rediseño de la navegación (MGX1220)

> Petición de Maggasukha (17-12): «MetaGenesis está muy confuso con tantas ventanas y pestañas en primer
> plano». Pide mejor acomodo de menús y opciones **por tema**, nombres y títulos más estéticos,
> entendibles, balanceados e intuitivos, y más y mejores opciones inteligentes (plugins, herramientas,
> habilidades, conexiones, proyectos, chats como Astraura, contextos y mapas).
> Ya estaba hecho en main y no se repite: GEN1217A (opciones Genesis/PoliGenesis/MetaGenesis al abrir
> Genesis), CLK1217A/B (animación del clic e interruptor) y MetaGenesis en ventana nueva.
> La tarea de plan MGX1217P nunca se completó: este documento la sustituye.

Reglas que se respetan en todo el plan (metagenesis.md):
- **No se desactiva ni elimina nada** de los diseños ni de las funciones. Se reordena, se renombra lo que se
  lee y se pliega; nada desaparece.
- **Nunca se renombra un `value`.** Lo viejo se resuelve por alias. Un `value` desconocido fallaba en silencio.
- Nombre visible «Genesis»/«MetaGenesis», nunca «Mando» (los identificadores de código se quedan).
- Estética Trinity Liquid Crystal: noche `#0A0F1D`, zenith `#007FFF` (sky), horizonte `#10B981`, lógica
  `#FFBF00`, anchor `#DC143C`; sin emojis como iconos; cursor pointer; transiciones 150–300 ms.

---

## 1. Inventario real (main eb15c835)

### 1.1 Qué se ve al abrir `/metagenesis` (de arriba abajo)

| # | Bloque | Archivo | En primer plano |
|---|---|---|---|
| 1 | Aviso «abierta en ventana nueva» | `components/metagenesis/aviso-ventana-nueva.tsx` | solo si viene de `?ventana=nueva` |
| 2 | Cabecera «MetaGenesis · Dirección y Producción» + enlace «Secciones y ajustes» | `app/(app)/metagenesis/page.tsx` | siempre |
| 3 | MetaGenesis autónoma (medios, el trabajo ahora, lo último que decidió, pedir algo) | `components/metagenesis/metagenesis-autonoma.tsx` | siempre |
| 4 | Puerta de acceso remoto (tarjetas de cuenta/permiso/base de datos/motor) | `components/mando/metagenesis-remoto.tsx` | solo si falta algo |
| 5 | Aviso de autocuración · guardián de pantalla | `aviso-autocuracion.tsx`, `guardian-pantalla.tsx` | solo si actúan |
| 6 | Reactivar directores | `reactivador-directores.tsx` | siempre |
| 7 | Chat de la dirección | `chat-director.tsx` | siempre |
| 8 | Banner de bloqueos del sistema | `banner-bloqueos-sistema.tsx` | si hay bloqueos |
| 9 | «Pulso del trabajo» + Verificar procesos | `centro-mando.tsx` | siempre |
| 10 | 4 familias de medidores (El trabajo ahora · Lo que sale · Modelos y créditos · Esta Mac y los nodos): **27 pastillas + IDEs** y el panel de la que se abra | `centro-mando.tsx`, `medidor-abrible.tsx`, `medidor-ides.tsx` | siempre |
| 11 | Consumo y créditos | `medidor-consumo.tsx` | siempre |
| 12 | Aviso de la neurona | `centro-mando.tsx` | si hay aviso |
| 13 | Navegación de pestañas: **7 familias** + fila de la familia (2–8 pestañas) + buscar + plegar todo | `navegacion-pestanas-metagenesis.tsx` | siempre |
| 14 | Ventanas de la pestaña activa (1–2 `VentanaPestana` plegables) | `centro-mando.tsx` | siempre |
| 15 | Control de voz + orbe del asistente | `voz-del-mando`, `orbe-asistente.tsx` | siempre (flotante) |
| 16 | Crear enjambre de Genesis (asistente de 4 pasos) | `crear-enjambre.tsx` | siempre, al final |

**Al abrir:** 11 bloques fijos (2, 3, 6, 7, 9, 10, 11, 13, 14, 15, 16) más hasta 5 condicionales; 28 botones
de medidor; 7 familias y entre 2 y 8 pestañas en la fila (Procesos abre «Trabajo»: 3).

### 1.2 Las 32 pestañas antes del rediseño

| Familia antes | `value` | Nombre antes | Qué hace (panel) |
|---|---|---|---|
| Trabajo | `procesos` | Procesos | `PanelProcesos` (ramificación, diseñador de olas, espacios) + `PanelSuenos` (Imaginación profunda) |
| Trabajo | `director` | Director | `ControlDirectores` (Director de orquestación) |
| Trabajo | `olas` | Olas e informes | `PanelOlas` |
| Publicación | `commits` | Commits pendientes | `PanelPublicaciones` (publicar OS/Astraura con confirmación) |
| Publicación | `publicar` | Publicar | `PanelPublicacion` (producción, autopublicación) |
| Publicación | `actualizaciones` | Actualizaciones | `ActualizacionesMetaGenesis` + `PanelMejorasNeurona` |
| Medios | `flota` | Flota | `PanelFlota` |
| Medios | `novedades-modelos` | Novedades de modelos | `PanelNovedadesModelos` (vigía de modelos; tiene subpestañas) |
| Medios | `higgsfield` | Higgsfield | `PanelHiggsfield` |
| Medios | `neurona` | Neurona | `PanelNeurona` (memoria, disco, Drive) |
| Medios | `servidor` | Servidor 1.58 | `PanelServidor` |
| Medios | `produccion-audiovisual` | Audiovisual y diseño | `PanelChatEspecializado canal="audiovisual"` |
| Medios | `voces` | Voces | `PanelVoces` |
| Medios | `aprendizaje` | Aprendizaje | `PanelAprendizaje` |
| Agentes | `astra` | Astra | `PanelAstra` |
| Agentes | `taller` | Taller del agente | `PanelTaller` (habilidades, conexiones, prompts, plugins, MCP) |
| Agentes | `areas` | Áreas | `PanelAreas` |
| Agentes | `contextos` | Contextos | `PanelContextos` |
| Agentes | `memorias` | Memorias | `PanelMemorias` |
| Agentes | `entornos` | Entornos | `PanelEntornos` |
| Agentes | `reportes` | Reportes | `PanelReportes` (con insignia de críticos sin ver) |
| Agentes | `chat` | Chat | `ChatOrquestacion` (asistente técnico + bus) |
| Comunidad | `canales` | Canales StarSeed | `PanelCanales` |
| Comunidad | `metageminis` | MetaGeminis | `MetaGeminisPanel` (agente social; subpestañas) |
| Comunidad | `oficina` | Oficina 3D | `OficinaMando` |
| Infraestructura | `espacios` | Espacios y nodos | `EspaciosNodos` |
| Infraestructura | `capas-red` | Capas | `PanelCapasRed` |
| Infraestructura | `recursos-red` | Recursos de la red | `PanelRecursosRed` |
| Ajustes | `ajustes_director` | Directores | ajustes del director |
| Ajustes | `ajustes` | General | `PanelConfiguracionMetaGenesis` |
| Ajustes | `accesos` | Accesos | `AjustesAccesos` |
| Ajustes | `tunel-metagenesis` | Túnel MetaGenesis | estado del túnel |

Subpestañas internas encontradas: `chat-director` (1 lista), `metageminis-panel`, `panel-novedades-modelos` (2),
`panel-imaginacion`, `archivos-canal` (2). No se tocan en la parte 1.

### 1.3 Problemas medidos

1. Familias desiguales: **Medios con 8** y **Agentes con 8**, Publicación con 3; «Medios» mezclaba modelos,
   voz, servidor, neurona, audiovisual y aprendizaje.
2. Familias que no dicen qué hay dentro («Medios», «Comunidad», «Infraestructura»); «Comunidad» juntaba
   canales con la Oficina 3D.
3. **Destinos rotos en silencio:** los medidores mandaban a `lanzamientos` («Ver Centro de Versiones») y
   `mapa-medios` («Ver mapa de medios»), y había enlaces a `?pestana=metagenesis` y `?pestana=acciones`:
   ninguno era una pestaña y todos caían en Procesos sin decirlo.
4. Demasiados bloques fijos encima de las pestañas (chat, reactivador, 28 pastillas, consumo): las pestañas
   quedan a varias pantallas de la cabecera.

---

## 2. La nueva arquitectura de información

Ocho temas, **2–5 secciones cada uno**, con una frase que dice qué hay dentro. Fuente única:
`src/lib/mando/metagenesis-temas.ts` (`TEMAS_METAGENESIS`, `SECCIONES_METAGENESIS`, `ALIAS_PESTANAS`,
`resolverPestana`, `pestanasPorTema`). El id de tema no pisa ningún `value`.

| Tema (id) | Frase | Secciones (en orden) |
|---|---|---|
| **Tareas y olas** (`tareas`) | Lo que el enjambre está haciendo ahora: procesos en marcha, olas e informes y la oficina 3D donde se le ve trabajar. | Procesos en marcha · Olas e informes · Oficina 3D (P3) |
| **Enjambre y agentes** (`enjambre`) | Quién trabaja y cómo se suma: el director, la flota gratuita, Astra, el taller de agentes y crear un enjambre. | Director de orquestación · Flota gratuita · Astra · Taller del agente · Crear enjambre (P3) |
| **Chats y dirección** (`direccion`) | Hablar con la dirección y los canales: chat de orquestación, canales, audiovisual y reportes. | Chat de orquestación · Canales StarSeed · Audiovisual y diseño · Reportes · MetaGeminis |
| **Versiones y publicación** (`versiones`) | Lo que sale hacia el repositorio y las neuronas. | Commits pendientes · Publicar · Versiones por capas |
| **Conocimiento** (`conocimiento`) | Lo que saben los agentes: contextos, memorias, áreas, entornos y aprendizaje. | Contextos · Memorias · Áreas · Entornos · Aprendizaje |
| **Modelos y herramientas** (`herramientas`) | Con qué se trabaja: modelos nuevos, Higgsfield, voces y el servidor 1.58. | Modelos nuevos · Higgsfield · Voces · Servidor 1.58 |
| **Red y nodos** (`red`) | Dónde corre todo: esta neurona, espacios y nodos, capas de red, recursos y túnel. | Esta neurona · Espacios y nodos · Capas de red · Recursos de la red · Túnel de acceso |
| **Ajustes** (`configuracion`) | Cómo se comporta MetaGenesis: ajustes generales, directores y accesos. | General · Directores · Accesos |

Primer plano de la navegación: **8 temas** (antes 7) y **≤ 5 secciones** a la vista (antes hasta 8), con la
frase del tema activo debajo. La búsqueda y «Plegar todo» se quedan igual.

### 2.1 Tabla de equivalencias viejo → nuevo

| `value` (no cambia) | Antes (familia › nombre) | Ahora (tema › nombre) |
|---|---|---|
| `procesos` | Trabajo › Procesos | Tareas y olas › Procesos en marcha |
| `olas` | Trabajo › Olas e informes | Tareas y olas › Olas e informes |
| `director` | Trabajo › Director | Enjambre y agentes › Director de orquestación |
| `flota` | Medios › Flota | Enjambre y agentes › Flota gratuita |
| `astra` | Agentes › Astra | Enjambre y agentes › Astra |
| `taller` | Agentes › Taller del agente | Enjambre y agentes › Taller del agente |
| `oficina` | Comunidad › Oficina 3D | Tareas y olas › Oficina 3D (P3; antes de P3, Enjambre y agentes) |
| `crear-enjambre` (nuevo, P3) | — (asistente fijo al final de la página) | Enjambre y agentes › Crear enjambre |
| `chat` | Agentes › Chat | Chats y dirección › Chat de orquestación |
| `canales` | Comunidad › Canales StarSeed | Chats y dirección › Canales StarSeed |
| `produccion-audiovisual` | Medios › Audiovisual y diseño | Chats y dirección › Audiovisual y diseño |
| `reportes` | Agentes › Reportes | Chats y dirección › Reportes |
| `metageminis` | Comunidad › MetaGeminis | Chats y dirección › MetaGeminis |
| `commits` | Publicación › Commits pendientes | Versiones y publicación › Commits pendientes |
| `publicar` | Publicación › Publicar | Versiones y publicación › Publicar |
| `actualizaciones` | Publicación › Actualizaciones | Versiones y publicación › Versiones por capas |
| `contextos` | Agentes › Contextos | Conocimiento › Contextos |
| `memorias` | Agentes › Memorias | Conocimiento › Memorias |
| `areas` | Agentes › Áreas | Conocimiento › Áreas |
| `entornos` | Agentes › Entornos | Conocimiento › Entornos |
| `aprendizaje` | Medios › Aprendizaje | Conocimiento › Aprendizaje |
| `novedades-modelos` | Medios › Novedades de modelos | Modelos y herramientas › Modelos nuevos |
| `higgsfield` | Medios › Higgsfield | Modelos y herramientas › Higgsfield |
| `voces` | Medios › Voces | Modelos y herramientas › Voces |
| `servidor` | Medios › Servidor 1.58 | Modelos y herramientas › Servidor 1.58 |
| `neurona` | Medios › Neurona | Red y nodos › Esta neurona |
| `espacios` | Infraestructura › Espacios y nodos | Red y nodos › Espacios y nodos |
| `capas-red` | Infraestructura › Capas | Red y nodos › Capas de red |
| `recursos-red` | Infraestructura › Recursos de la red | Red y nodos › Recursos de la red |
| `tunel-metagenesis` | Ajustes › Túnel MetaGenesis | Red y nodos › Túnel de acceso |
| `ajustes` | Ajustes › General | Ajustes › General |
| `ajustes_director` | Ajustes › Directores | Ajustes › Directores |
| `accesos` | Ajustes › Accesos | Ajustes › Accesos |

«Commits pendientes» conserva su nombre a propósito: los botones de los medidores dicen «Publicar Astraura
1.58 (Commits pendientes)».

### 2.2 Alias (`ALIAS_PESTANAS`) — nunca se borra uno

| Alias | Abre | De dónde viene |
|---|---|---|
| `lanzamientos`, `versiones` | `actualizaciones` | medidor Versiones «Ver Centro de Versiones» |
| `mapa-medios` | `espacios` | medidor Almacenamiento «Ver mapa de medios» |
| `metagenesis` | `procesos` | `oracle-consumo-resumen.tsx` «Ver en Consumo y créditos» (el consumo vive en el pulso) |
| `acciones` | `procesos` | `agente_sintesis.py` «Acciones de Maggasukha» (ver MGX1220B) |
| `chats`, `orquestacion` | `chat` | palabras con que se pide |
| `audiovisual` · `canal` | `produccion-audiovisual` · `canales` | íd. |
| `proyectos`, `mapas` | `contextos` | íd. (MGX1220F los lleva a «Proyectos y mapas») |
| `memoria` · `modelos` · `nodos` · `tunel` · `directores` · `general` | `memorias` · `novedades-modelos` · `espacios` · `tunel-metagenesis` · `ajustes_director` · `ajustes` | íd. |
| id de tema (`tareas`, `enjambre`, `direccion`, `versiones`*, `conocimiento`, `herramientas`, `red`, `configuracion`) | su primera sección | `?pestana=<tema>` o `?tema=<tema>` |

\* `versiones` como alias manda a `actualizaciones`, que es la primera sección que importa de ese tema.

`resolverPestana` acepta mayúsculas y espacios. Lo desconocido devuelve `null` y la consola cae en Procesos
como siempre; la guardia de pruebas impide que un `?pestana=` de `src/` o un «ir a» de un medidor apunte a
algo que no se resuelve.

### 2.3 Primer plano y segundo nivel

- **Primer nivel (siempre a la vista):** los 8 temas, con el número de secciones y la frase del activo.
- **Segundo nivel:** las secciones del tema (2–5), en una fila; la búsqueda las cruza todas.
- **Tercer nivel:** las ventanas plegables de cada sección (`genesis.<pestana>.<panel>`), como hasta ahora.
- Móvil: la hoja de `MenuListaMovil` sigue con todas, con el tema como pista.

### 2.4 Accesibilidad

- Temas: `<nav aria-label="Temas de MetaGenesis">` con botones `aria-pressed`; **←/→, Inicio y Fin** mueven
  el foco y abren el tema; `title` con la frase.
- Secciones: `TabsList` de Radix con `aria-label="Secciones de <tema>"` (o «Secciones encontradas» al buscar);
  flechas nativas de Radix.
- Foco visible en temas y secciones (`focus-visible:ring-2 ring-sky-300/80` sobre `#0A0F1D`, contraste > 3:1).
- El contador de cada tema sube a `text-white/60` y lleva `aria-label="N secciones"`.

---

## 3. Parte 1 (hecha en esta rama, MGX1220A)

- `src/lib/mando/metagenesis-temas.ts` (nuevo, puro): catálogo, alias, `resolverPestana`, `pestanasPorTema`.
- `src/components/mando/centro-mando.tsx`: `PESTANAS = pestanasPorTema()`; la pestaña inicial, el modo lite y
  `alCambiarPestana` (también los «ir a» de los medidores) pasan por `resolverPestana`; acepta `?tema=`.
- `src/components/mando/navegacion-pestanas-metagenesis.tsx`: frase del tema, teclado en los temas, foco
  visible, etiquetas accesibles. Misma estructura y estilo Trinity (sky sobre noche).
- Pruebas: `src/lib/mando/__tests__/metagenesis-temas.test.ts` y
  `src/components/mando/__tests__/metagenesis-temas-navegacion.test.tsx` (rojo con la consola de main, verde
  con la nueva).
- `metagenesis.md` §11: regla de la navegación por temas.

---

## 4. Propuestas que cambian algo muy visible (aprobadas por Maggasukha el 20-12 · MGX1220P1–P5)

Maggasukha las vio y las aprobó («se aprueba»). Cada una lleva su prueba (rojo → verde) y su commit
`1220 · Claude · MGX1220P<n>`. Nada se quita: lo que se pliega sigue montado (avisos y sondeos vivos).

- **P1 · Cabecera más ligera — hecha.** «MetaGenesis autónoma», «Reactivar directores» y el «Chat de la
  dirección» van en una franja plegable **«Dirección ahora»** (`components/mando/franja-direccion.tsx`):
  abierta la primera vez y recordada después (`starseed.metagenesis.franja-direccion`, `localStorage` con
  try/catch). El reactivador y el chat siguen siendo de la consola (`CentroMando`, con su puerta remota)
  y se pintan dentro de la franja por un portal; sin franja (pruebas, otros usos) salen donde estaban.
  Plegar OCULTA (`hidden`), no desmonta: el chat sigue recibiendo y la autónoma sigue sondeando.
  La usan `/metagenesis` y la consola MetaGenesis de `/genesis` (`consola-metagenesis.tsx`).
- **P2 · Pulso compacto — hecha.** Las 4 familias de medidores enseñan por defecto solo las pastillas en
  aviso o peligro (y la que esté abierta) y, por familia, «N van bien» (y «N midiendo» si aún no hay dato).
  El botón «Ver los N medidores» (N real: pastillas + IDEs) despliega la vista de siempre, idéntica; «Ver solo
  los avisos» vuelve. Se recuerda (`starseed.metagenesis.pulso-compacto`). Lógica pura en
  `lib/mando/pulso-compacto.ts`; piezas en `components/mando/pulso-compacto.tsx`.
- **P3 · Crear enjambre como sección — hecha.** `value` nuevo **`crear-enjambre`** en «Enjambre y agentes»
  (alias `crear`, `nuevo-enjambre`). Para no pasar de 5 secciones por tema (regla de §2), **Oficina 3D pasa
  a «Tareas y olas»** (es donde se VE trabajar al enjambre); su `value` `oficina` no cambia. En el sitio de
  antes (al final de la consola) queda el enlace «Crear enjambre →», que abre la sección. Si el asistente
  está apagado en la neurona (`NEXT_PUBLIC_STARSEED_MANDO_TODOS`), la sección lo dice en vez de quedar vacía.
- **P4 · Iconos y acento por tema — hecha.** lucide: ListChecks (tareas), Bot (enjambre), MessagesSquare
  (dirección), GitBranch (versiones), BookOpen (conocimiento), Wrench (herramientas), Network (red),
  Settings (ajustes). Acento Trinity (`ACENTO_DE_TEMA`): zenith `#007FFF` dirección y conocimiento;
  horizonte esmeralda tareas y enjambre; lógica ámbar versiones, herramientas y red; anchor carmesí ajustes.
- **P5 · «Temas» en la cabecera — hecha.** «Secciones y ajustes» pasa a «Temas» y, al pulsarlo, baja a la
  navegación y pone el foco en el tema activo (`enfocarTemaActivo`); sin JavaScript sigue bajando a las pestañas.

## 5. Opciones inteligentes nuevas (cola del enjambre)

Lo que Maggasukha pidió y aún no tiene sección propia —plugins, habilidades, conexiones, proyectos, mapas,
chats como Astraura— entra como secciones nuevas DENTRO de sus temas, reutilizando lo que ya existe (Taller
del agente, `/conexiones`, Contextos, canales). Cola: `architecture/metagenesis-rediseno-1220-cola.json`.
Cada tarea: ≤ 3 archivos, ≤ 120 líneas cambiadas, prueba propia, `vitest` de nombre-genesis y de
`metagenesis-temas` antes de integrar.
