# Guías de introducción: todo el sistema explicado con ejemplos vivos para perfiles nuevos (Ola 1021G)

Petición de Alex (2026-10-21): «en las ventanas de introducción en las guías a perfiles nuevos del funcionamiento del
sistema debe incluir las explicaciones dinámicas también de la Protomolécula, de las redes mesh, las capas de
conciencia, las neuronas de los cerebros y los 3 pilares de la red social (las funciones principales de cada área
dentro de cada parte de política, educación y cultura), y una introducción a la Librería y Biblioteca, Genesis y
PoliGenesis y sus opciones de personalización ilimitadas con base a los principios y fundamentos y seguridad y
privacidad».

> **Actualización (Ola 1025U · GUIA1025U, 2026-10-26):** lo de §1 y §4 es la historia de cómo se llegó aquí. Hoy hay UN
> catálogo de pasos que recorren a la vez la introducción de la ventana de acceso y el recorrido de Aurora: ver **§6**.

## 1. Lo que hay hoy (hasta la Ola 1021)

- **Tour de Aurora** (`src/components/onboarding/aurora-guide.tsx`): 12 pasos (`orbe`, cuatro de Trinity,
  `gestos-hibridos`, `escritorio`, `dashboard`, `astraura`, `perfil`, `cerebros`, `libreria`), cada uno con su
  demostración animada (`aurora-guide-demos.tsx` → `StepDemo`), voz opcional de Aurora, «Ir/mostrar» y «Hazlo por mí».
- **Guía de la red** (último paso del asistente, `areas-explicadas.tsx`): 15 tarjetas con «qué es · cómo funciona ·
  por dónde empezar».
- **Sin cubrir:** Protomolécula, capas de conciencia, la neurona como aparato, los tres pilares (salvo `/decisiones`
  y `/hub`), Genesis y PoliGenesis, y la personalización segura.
- **Textos que contradicen el código de hoy:** la tarjeta de Cerebros habla de «varios cerebros» y lleva a
  `/cerebros` (hoy: un cerebro por cuenta, sección `/cerebro`, pestañas Privados/Públicos); el paso y la tarjeta
  de la Librería mezclan Librería y Biblioteca; la tarjeta de la Red Mesh solo habla de LoRa.

## 2. Reglas de contenido

- **Una sola fuente de textos**, que usan a la vez el tour y las tarjetas: `src/lib/onboarding/guia-temas-sistema.ts`
  y `guia-temas-red.ts` (puros). Cada tema: `{key, titulo, cuerpo, voz, ruta, preguntaAurora, puntos[]}`.
- **Honestidad:** nada que no exista se explica como si existiera. Lo que está en camino se dice «en camino». La
  verificación biométrica de «una persona, una voz» aún no existe: no se menciona como hecho.
- **Dinámicas:** cada tema tiene su mini demostración animada (framer-motion, en bucle suave, respeta reduced-motion)
  y su «Hazlo por mí» o «Ir» a la ruta real. Se adapta al aparato (táctil, ratón, híbrido) como el resto del tour.
- **Cuentas que ya vieron la guía** reciben UNA vez por versión el aviso «Novedades de la guía: N temas nuevos», que
  abre el tour en el primer tema nuevo (regla de propagación: lo nuevo llega también a las cuentas existentes). La
  versión 3 (INT1222) trae `malla`, `internet-gratuito` y `terminos`; la 4 (`GUIA_VERSION`, SEM1224), `servidores-starseed`.

## 3. Textos (fuente de verdad; `voz` es la versión corta que narra Aurora)

**protomolecula** · Protomolécula · `/protomolecula`
- cuerpo: «La Protomolécula es la función universal de creación: une programas abiertos de imagen, audio, vídeo, 3D,
  físicas y realidad extendida bajo un mismo panel de parámetros. Cada creación es una molécula viva hecha de átomos
  (herramientas), que puedes manejar a mano, dictando o pidiéndoselo a Astraura. Cita en vez de copiar, y su orbe 4D
  te acompaña: arrástrala al borde izquierdo para apagarla.»
- voz: «La Protomolécula une programas abiertos de imagen, audio, vídeo y 3D en un solo panel. Tus creaciones son
  moléculas vivas hechas de átomos.»
- puntos: moléculas con su ámbito (personal, perfil, grupo, pública) · átomos = herramientas, con su grado de
  integración · a mano, por dictado o con Astraura · la IA propone y tú aceptas · orbe 4D de geometría sagrada.
- preguntaAurora: «Aurora, abre la Protomolécula»

**malla** · Redes mesh · `/red-mesh`
- cuerpo: «Tus aparatos forman una malla: se vinculan solos cuando hay dos o más conectados de tu cuenta y se
  hablan por el camino que mejor vaya en cada momento: Bluetooth, Wi‑Fi, cable, código QR o radio LoRa
  (Meshtastic), también sin internet. Cada aparato es neurona y a la vez relevo, así que uno alcanza a otro pasando
  por los de en medio. Por radio viajan mensajes cortos, nunca audio. Con otras cuentas solo hay vínculo si las dos
  lo aceptan, y nada privado viaja sin cifrar.»
- voz: «La malla une tus aparatos por el mejor camino que haya, incluso sin internet: Bluetooth, Wi‑Fi, cable,
  código QR o radio LoRa. Cada uno sirve de relevo a los demás.»
- puntos: autovínculo de tus neuronas · cada aparato es también relevo · sin internet: QR o código · LoRa para
  texto corto · el camino se elige solo entre todas las antenas · posición apagada por defecto y tú decides qué
  retransmites.
- preguntaAurora: «Aurora, abre la red mesh»

**internet-gratuito** · Internet gratuito para todos · `/red-mesh`
- cuerpo: «Con el internet gratuito, los aparatos y nodos que aceptan reparten la conexión que les sobra. Los nodos
  y routers preparados abren un Wi‑Fi sin clave, «StarSeed Internet Libre», al que se conecta cualquier teléfono u
  ordenador, con o sin cuenta. El trato es parejo: en cada antena, lo que usas de la malla y lo que ofreces tienen
  el mismo límite por segundo, que sube o baja solo según la capacidad y la batería. Entre aparatos con StarSeed OS
  los datos viajan cifrados, y tu red de casa queda fuera del alcance de los demás. Los datos móviles limitados no
  se comparten salvo que tú escribas cuánto. Puedes aceptar los ajustes automáticos o configurar cada nodo y
  neurona.»
- voz: «El internet gratuito reparte la conexión que sobra. Lo que usas y lo que ofreces tienen el mismo límite,
  que se ajusta solo, y tus datos móviles limitados no se tocan. Acepta los ajustes automáticos o configura cada
  aparato.»
- puntos: mitad para ti y mitad para los demás en cada antena · se ajusta solo a la capacidad y la batería · datos
  limitados, solo si tú escribes el tope · por cable, antena USB o la misma antena · en un Wi‑Fi abierto te protege
  el candado de cada web (HTTPS) · los teléfonos, Windows y Mac ayudan como relevo; el Wi‑Fi abierto lo dan nodos
  Linux y routers · los aparatos de otras cuentas se unen solos y solo para internet: no ven quién eres ni tus
  archivos.
- preguntaAurora: «Aurora, abre el internet gratuito»

**capas-conciencia** · Capas de conciencia · Ajustes → Inteligencia
- cuerpo: «Astraura piensa en cuatro capas: local (tu aparato), malla (tus otras neuronas), nube y colectiva. Puedes
  encender o apagar cada una y decir cuánto prefieres lo local; si apagas la malla, nada entra ni sale por ella. Lo
  pesado lo prestan servidores de la red cuando tu aparato no puede, y tus datos viajan con capas de seguridad:
  identidad propia, cifrado de extremo a extremo y claves que cambian solas.»
- voz: «Astraura piensa en cuatro capas: local, malla, nube y colectiva. Tú decides cuáles usa.»
- puntos: los cuatro puntos de la píldora en el chat · lo local primero · servidores que prestan capacidad · cifrado de
  extremo a extremo · la capa colectiva está en camino.
- preguntaAurora: «Aurora, enséñame mis capas de conciencia»

**neuronas-cerebro** · Neuronas y cerebro · `/cerebro`
- cuerpo: «Cada aparato donde usas StarSeed es una neurona, y cada forma de abrirlo (navegador, app) es un medio.
  Tus neuronas alimentan tu cerebro: memorias, baúles, conexiones, IA, permisos y servidores. Tienes un cerebro por
  cuenta, con su parte privada y la pública de tus grupos y páginas; puedes fusionar cerebros o vincularlos por
  telepatía sin mezclarlos.»
- voz: «Cada aparato es una neurona de tu cerebro. Tu cerebro guarda memorias, conexiones y permisos.»
- puntos: neurona = aparato, medio = forma de abrirlo · un cerebro por cuenta, privado y público · fusionar o
  telepatía · privacidad y cifrado por memoria o carpeta · Google Drive como medio de memoria.
- preguntaAurora: «Aurora, abre mi cerebro»

**pilar-politica** · Política: gobierno directo · `/network/politics`
- cuerpo: «Aquí no hay representantes: propones leyes y proyectos, los debates con enmiendas y votas. Puedes delegar
  tu voto en quien sepa de un tema y retirarlo cuando quieras. El poder se reparte en Legislativo (decisiones en vivo
  y el Consejo de Aurora), Ejecutivo (mandatos aprobados y recursos comunes) y Judicial (constitucionalidad y Círculos
  de Paz para mediar, nunca castigar).»
- voz: «En Política propones, debates y votas sin intermediarios, y puedes delegar tu voto y retirarlo cuando quieras.»
- puntos: nueva propuesta · voto líquido revocable · solo se ejecuta lo que cumple tiempo, participación y umbral ·
  votos públicos · Círculos de Paz.
- preguntaAurora: «Aurora, llévame a Política»

**pilar-educacion** · Educación: aprender juntos · `/network/education`
- cuerpo: «La red de categorías y temas y el Mapa del Conocimiento (en lista, 2D o 3D) te llevan a lo que quieres
  aprender. En Estudio con Aurora tienes guías e itinerarios, exámenes con insignias, grupos de estudio, tareas y
  proyectos, y la Biblioteca universal a un toque.»
- voz: «En Educación exploras el Mapa del Conocimiento y estudias con Aurora: itinerarios, exámenes con insignias y
  grupos de estudio.»
- puntos: mapa del conocimiento · estudio con Aurora · insignias por lo aprendido · grupos de estudio · aulas con
  agentes en camino.
- preguntaAurora: «Aurora, llévame a Educación»

**pilar-cultura** · Cultura: crear y encontrarse · `/network/culture`
- cuerpo: «Publica y crea en el Lienzo Universal o en una pizarra, mira lo que está en vivo, sigue tendencias y la
  agenda de encuentros, y entra al Multiverso inmersivo. Tu obra es una entidad única: se comparte por referencia y
  sus cambios llegan a todas partes.»
- voz: «En Cultura creas, compartes y te encuentras: publicaciones, en vivo, agenda y el Multiverso.»
- puntos: para ti, siguiendo, tendencias, explorar · en vivo y mapa global · agenda de encuentros · Multiverso ·
  crear en el Lienzo o la pizarra.
- preguntaAurora: «Aurora, llévame a Cultura»

**libreria-biblioteca** · Librería y Biblioteca · `/library`
- cuerpo: «La Librería es el catálogo en línea de toda la red: apps, repos, diseños y recursos que se actualizan solos
  desde sus fuentes. Tu Biblioteca es lo que tú (o tu página, grupo o comunidad) guardas: referencias organizadas en
  carpetas, nunca copias, así que siempre ves la última versión.»
- voz: «La Librería es el catálogo de toda la red; tu Biblioteca, lo que tú guardas de él.»
- puntos: instalar y actualizar solas · repos de la comunidad y de GitHub · biblioteca por persona o grupo ·
  referencias, no copias · versiones y comentarios.
- preguntaAurora: «Aurora, abre la Librería»

**genesis** · Genesis y PoliGenesis · `/genesis`
- cuerpo: «Genesis es tu taller del sistema: pides en tus palabras un cambio de perfil, páginas, apariencia, dock o
  widgets, o un agente nuevo, y ves la propuesta antes de aceptarla; siempre puedes deshacer. PoliGenesis hace lo
  mismo para grupos y páginas: si el grupo es democrático (lo normal), cada cambio es una propuesta que se vota.»
- voz: «En Genesis pides cambios del sistema en tus palabras; en PoliGenesis, tu grupo los decide votando.»
- puntos: Mi Genesis · vista previa y deshacer · PoliGenesis democrático o con roles · MetaGenesis es el código del OS
  (para desarrolladores).
- preguntaAurora: «Aurora, abre Genesis»

**personalizacion-segura** · Personalización ilimitada y segura · Genesis y Ajustes
- cuerpo: «Puedes rehacer tu interfaz entera con la IA, compartirla y usar la de otros, porque la interfaz es un dato,
  no un programa: nadie ejecuta código de nadie. Hay un núcleo que nada puede quitar: salida siempre, identidad
  soberana, permisos visibles, navegación fundamental, voto íntegro, datos honestos y deshacer. Lo personal es
  privado y cifrado; lo que ejerce poder público, transparente.»
- voz: «Puedes cambiarlo todo y compartirlo, con un núcleo de seguridad que nada quita.»
- puntos: la interfaz es un dato · núcleo intocable de siete reglas · lo compartido se revisa antes de instalar ·
  memoria personal › perfil › grupo › pública · tu clave no sale de tu aparato.
- preguntaAurora: «Aurora, ¿qué puedo personalizar?»

Correcciones de textos existentes: el paso y la tarjeta `cerebros` pasan a `neuronas-cerebro` (ruta `/cerebro`); el
paso y la tarjeta `libreria` usan `libreria-biblioteca`; la tarjeta `/red-mesh` usa `malla`.

## 4. Tareas del enjambre (cola `cola-guias-introduccion-1021.json`)

GUI1021A (textos del sistema), GUI1021B (textos de la red), GUI1021C (pasos nuevos en el tour), GUI1021D y GUI1021E
(demostraciones animadas), GUI1021F (las demostraciones en el tour), GUI1021G (tarjetas de la Guía de la red),
GUI1021H (aviso de novedades para cuentas que ya vieron la guía).

## 5. La guía completa sin cuenta y en cualquier medio (Alex, 2026-10-21)

«Esa guía de introducción completa debe poder ser ejecutable en cualquier medio desde la ventana de inicio de sesión
y en Ajustes y en cada ventana que solicite inicio de sesión, incluso sin tener que crear una cuenta.»

Lo que hay hoy: `AuroraGuide` está montada en el layout raíz (todas las rutas salvo `/voces`), pero su panel va en
`z-[95]` y la pantalla de acceso (`AuthGate`, z 200) y la bienvenida (`WelcomeWindow`, z 210) la tapan; Ajustes ya
tiene «Ver la guía» (`guide-button-toggle.tsx`), pero solo con sesión; y unas 30 ventanas dicen «Inicia sesión
para…» con su propio texto suelto y sin ningún acceso a la guía.

- **Una sola puerta:** `src/lib/onboarding/guia-acceso.ts` → `abrirGuia({desde, temaInicial?})` lanza el evento
  `starseed:open-guide` (el mismo de siempre) con de dónde se abre (`login`, `bienvenida`, `ajustes`, `aviso`,
  `boton`) y, si se quiere, el tema por el que empezar.
- **Sin cuenta (modo invitado):** la guía entera funciona: textos, demostraciones animadas y voz si el aparato la tiene
  (si el puente de Aurora no está cargado, va en texto y lo dice). «Ir» y «Hazlo por mí» se sustituyen por
  «Disponible al entrar» (detrás está la pantalla de acceso); lo visto se guarda en el aparato y, al entrar con una
  cuenta, se une a la marca de la cuenta. El último paso ofrece «Crear cuenta», «Entrar» y «Explorar sin cuenta».
- **Por encima de cualquier ventana de acceso:** abierta desde una de ellas, la guía se pinta por encima (z 240) y al
  cerrarla se vuelve a la misma ventana, sin perder lo escrito.
- **Dónde está el botón:** «Conoce StarSeed (sin cuenta)» en `AuthGate` (Entrar y Crear cuenta), en la bienvenida y en
  el aviso de retomar sesión; en Ajustes, «Ver la guía de introducción» con la lista de temas para empezar por
  cualquiera; y en cada aviso «Inicia sesión para…», que pasa a ser UN componente común (`AvisoSesion`: el texto, el
  botón de iniciar sesión y «Conoce StarSeed»). Una guardia impide nuevos avisos sueltos.
- **Cualquier medio:** web, PWA y app nativa (la misma interfaz), móvil y tableta (diseño adaptable, táctil, teclado,
  movimiento reducido); en XR, desde los paneles 2D del hub. En sesión inmersiva de WebXR el DOM no se ve: la guía se
  abre al salir de ella (dicho como tal, no prometido dentro).

Tareas (cola `cola-guias-sin-cuenta-1021.json`): GUI1021I (puerta común y modo invitado, puro), GUI1021J (la guía
sin cuenta y por encima del acceso), GUI1021K1 y K2 (botones en las ventanas de acceso), GUI1021L (`AvisoSesion`),
GUI1021M1–M5 (los avisos sueltos pasan al componente común), GUI1021N (guardia), GUI1021O (Ajustes con lista de temas).

## 6. Un solo catálogo para todas las guías (Ola 1025U · GUIA1025U, Alex 2026-10-26)

«A la guía introducción le faltan varios pasos que no sé por qué no aparecen completos desde cualquier medio, creando
o no la cuenta.» Causa, medida en el código: había **dos guías con pasos distintos** (la introducción de la ventana de
acceso, con 4 pasos, y el recorrido de Aurora, con 12) y **diez demostraciones hechas** (Protomolécula, malla, capas
de conciencia, neuronas, los tres pilares, Librería y Biblioteca, Genesis y personalización segura) que ningún paso
usaba, porque el tour quedó con sus pasos de antes y las demostraciones solo se enchufaron en el modo «temas».

### 6.1 El catálogo

`src/lib/onboarding/guia-completa.ts` (puro: sin React, sin `node:*`, sin almacén) es la ÚNICA lista de pasos. Cada paso:
`{id, capitulo, titulo, texto, voz, demo, acento (Trinity), puntos?, tarjetas?, ruta? | borde?, irEtiqueta?, pregunta?,
textoPorPerfil?, vozPorPerfil?, conSesion?}`. Los textos del sistema y de la red **no se copian**: salen de
`guia-temas-sistema.ts` y `guia-temas-red.ts` (§3). Lo que NO vive en el catálogo, a propósito: iconos, selectores del
foco y las acciones de «Hazlo por mí» (son de la interfaz de Aurora).

| # | Capítulo | Pasos |
|---|---|---|
| 1 | Bienvenida | `bienvenida`, `que-es` |
| 2 | Trinity y gestos | `orbe`, `trinity-zenith`, `trinity-horizon`, `trinity-logic`, `trinity-anchor`, `gestos-hibridos` |
| 3 | El sistema | `protomolecula`, `malla`, `internet-gratuito` (se decide), `capas-conciencia`, `neuronas-cerebro`, `servidores-starseed` (se decide) |
| 4 | La red | `pilar-politica`, `pilar-educacion`, `pilar-cultura` |
| 5 | Librería y Biblioteca | `libreria-biblioteca` |
| 6 | Genesis y PoliGenesis | `genesis` |
| 7 | Personalización segura | `personalizacion-segura` |
| 8 | Tu espacio | `escritorio`, `dashboard`, `astraura`, `perfil`, `cerebros` («Tu cerebro», `/cerebro`) |
| 9 | Tu cuenta | `terminos` (se acepta), `cuenta` («Crea tu cuenta o entra»; con sesión, «Tu cuenta, tu espacio») |

**Pasos con decisión** (`PASOS_CON_DECISION`, INT1222): `internet-gratuito`, `servidores-starseed` (SEM1224: usos y capas opcionales, no contrata nada) y `terminos` llevan, bajo la explicación, una
pieza donde la persona elige (`onboarding/paso-interactivo.tsx`, cargada a demanda por `DecisionPaso`). Es la misma en la
ventana de acceso y en la guía de Aurora. Nada viene marcado y se puede seguir sin decidir; crear la cuenta sí pide los
términos. Reglas en `internet-gratuito-malla-1222.md` §3 (INT1222-J) y §10.

Las páginas `/login`, `/bienvenida` y el portero de sesión se marcan con `data-ss-primer-plano`: las ventanas que se abren
solas (sistemas de Astraura, voz, permisos) esperan. Sin esa marca tapaban la guía a los pocos segundos de entrar.

Las demostraciones se cargan **a demanda** (`onboarding/demo-paso.tsx` → `DemoPaso`, `React.lazy` + marco quieto +
límite de error: si una no carga, el paso sigue sin ella). Salen de `demos-sistema.tsx` (`DEMOS_SISTEMA`),
`demos-red.tsx` (`DEMOS_RED`) y `aurora-guide-demos.tsx` (`StepDemo`, cuyas claves lista `CLAVES_STEPDEMO`). La demo
`libreria` vieja se retiró: la Librería y la Biblioteca tienen la suya (`libreria-biblioteca`).
`AuroraGuide` cuelga del layout raíz y ya no arrastra esos archivos a todas las rutas.

**Guardia de huérfanas** (`lib/onboarding/__tests__/guia-completa-catalogo.test.ts` y
`components/onboarding/__tests__/guia-completa-demos.test.tsx`): falla si una demostración exportada en
`DEMOS_SISTEMA`, `DEMOS_RED` o `StepDemo` no la usa ningún paso, si un paso pide una que no existe, si cada lista de
claves no coincide con la del componente, o si la ruta de un «Ir» no tiene página en `src/app`. **Regla:** una
demostración nueva = su clave en el componente + un paso en el catálogo, o la prueba se pone roja.

### 6.2 Quién lo recorre y dónde se abre

| Quién | Cómo | Con cuenta | Sin cuenta |
|---|---|---|---|
| Ventana de acceso (`auth/ventana-acceso.tsx`: `/login`, `/bienvenida`, primer arranque, «Ver la introducción» de la tarjeta de bienvenida) | `ContenidoAcceso` sobre `PASOS_GUIA` | — (con sesión no se pinta) | Todos los pasos; el formulario es el último |
| Guía de Aurora (`onboarding/aurora-guide.tsx`: Ajustes, «Conoce StarSeed», botón flotante, avisos «Inicia sesión para…») | `abrirGuia({desde, temaInicial?})` → `starseed:open-guide` | Todos los pasos con voz, «Ir» y «Hazlo por mí»; el final lleva a su espacio | Todos los pasos; «Ir»/«Hazlo por mí» a zonas con cuenta pasan a «Disponible al entrar»; el final ofrece crear cuenta, entrar o explorar |

`temaInicial` es el id de **cualquier** paso (también `bienvenida`, `orbe`, `escritorio`…); sin él, la guía retoma por
donde se quedó. `Ajustes → Reproducir guía del sistema` usa esa misma puerta y añade «Empezar por…» (un capítulo).

Los dos recorridos enseñan lo mismo, con las mismas piezas (`onboarding/guia-completa-ui.tsx`):
- **Índice de capítulos** accesible (`IndiceGuia`: botón con `aria-expanded`, lista con el capítulo en curso y sus
  pasos, Esc lo cierra) y **barra de capítulos** (`BarraCapitulos`: nueve tramos de 44 px; 24 puntos no caben a 360 px);
- **«Paso N de {total}»** (`etiquetaProgreso`, anunciado con `aria-live`);
- **«Saltar a crear cuenta»** en cada paso (menos en el último, donde ya está el formulario) y **«Explorar sin cuenta»**
  siempre a mano;
- **Retomar donde se quedó** (`guia-progreso.ts`, clave local `starseed.guia.completa.progreso.v1`, se guarda el **id**
  del paso, no su posición, para que añadir pasos no desplace a nadie). Llegar al último paso lo borra; el primero no se
  guarda. Es un dato del aparato: no viaja con la cuenta (sin cuenta no hay a dónde enviarlo). «Empezar de nuevo» lo olvida;
- **Teclado**: flechas pasan de paso (no dentro del formulario ni cuando la guía de Aurora está por encima), Esc cierra
  (con el foco en el índice, solo el índice); **dedo**: deslizar pasa de paso (`useDeslizarPasos`, salvo en la práctica
  de gestos y el formulario); **`prefers-reduced-motion`**: las demostraciones llegan quietas y la ventana solo se funde;
- **360 px y dianas de 44 px**: la tarjeta de Aurora se desplaza por dentro (`max-h` + `overflow-y-auto`); el pie de la
  ventana de acceso queda pegado abajo (`sticky`) para que «Siguiente» no se pierda con un paso largo.

### 6.3 Sin cuenta y con cuenta (`hooks/use-hay-sesion.ts`)

`useHaySesion(activo)` devuelve `true` (cuenta real: con correo y no anónima), `false` o `null` (aún no se sabe: no se
quita nada). Lee la sesión local y se suscribe a los cambios; los módulos de Supabase se cargan a demanda. En el
catálogo, `irNecesitaCuenta(paso)` dice si el «Ir» de un paso necesita cuenta (cualquier ruta salvo `/escritorios`, que
se usa sin ella; abrir un borde Trinity nunca la pide).

Final de la guía de Aurora sin cuenta: «Crear cuenta», «Entrar» y «Explorar sin cuenta».
- Desde `/login` o `/bienvenida` (`desde: "login" | "bienvenida"`) el formulario ya está detrás: la guía cierra y le pide a
  esa página la pestaña con `pedirAccesoDesdeGuia(accion)` → evento `starseed:guia-accion` (`{accion: "crear-cuenta" |
  "entrar"}`), que `PaginaAcceso` atiende.
- Desde cualquier otro sitio abre LA ventana de acceso: `abrirPrimerArranque("acceso", "signup" | "signin")`.
- «Explorar sin cuenta» deja la marca y lleva a los escritorios (`explorar-sin-cuenta.ts`).
Con sesión, el último paso es «Tu cuenta, tu espacio» y termina en «Ir a mi espacio» (`/escritorios`).

### 6.4 Límites, dichos como tales

- La guía de Aurora (z 95) **no puede abrirse encima de la ventana de acceso en forma de diálogo** (un diálogo modal de
  Radix lo impide, z 120/121): por eso la propia ventana lleva la guía completa y, en `/login` y `/bienvenida` (página,
  z 90), «Conoce StarSeed» abre la de Aurora por encima.
- Dentro de la ventana de acceso (diálogo), Esc la cierra entera: es el comportamiento de siempre de un diálogo.
- «Disponible al entrar» se decide por la ruta del paso (`irNecesitaCuenta`), no por probar cada página: es una
  suposición prudente y está en un solo sitio.
- El progreso es local al aparato.
