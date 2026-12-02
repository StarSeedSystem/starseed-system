# Relevo de la dirección del canal de diseño a Antigravity (Gemini) · 01-12-2026 → 05-12-2026

Pedido de Maggasukha (01-12 23:39): la **dirección principal general de diseño** pasa a los agentes de Antigravity con Gemini,
en un chat del IDE de Antigravity sincronizado con el canal de producción de diseño y con todos los medios de MetaGenesis,
como si fuera el mismo chat de dirección de Claude. Claude se queda casi sin crédito hasta el **sábado 05-12**; ese día la
dirección principal vuelve a Claude (chat del proyecto «Producción audiovisual StarSeed» en claude.ai) y este relevo se le
devuelve con su bitácora.

## 0. Reglas nuevas de Maggasukha (02-12 00:00) — por encima de todo lo demás

- **Nada entra en las carpetas del proyecto (Drive, Maggabox, Biblioteca) sin la verificación de un director principal de
  diseño.** Lo que produce el taller queda «en revisión» (`~/.starseed/produccion/taller/<plan>/<nn>/<etapa>/material` y,
  en la Maggabox, `~/StarSeed-almacen/revision-taller/`). Solo tras mirar cada pieza y comprobar que tiene propósito,
  sentido audiovisual, estética y coherencia con la intención del plano, se entrega con
  `python3 scripts/puente/taller_produccion.py <plan> <caso> <etapa> --entregar "<director que verificó>"`.
- **Ningún nombre de persona en pantalla** (ni el civil ni «Maggasukha»): ni en rótulos, ni en bocetos, ni en tarjetas. En el
  Acto V, «Maggasukha» va solo en la VOZ de la síntesis de Aurora.
- **Los bocetos v1 (formas primitivas en Blender) se retiraron:** «no tienen sentido ni propósito, no son útiles, nada tiene
  estética ni razón». El material de 04, 05 y 06 salió de las carpetas (Drive a la papelera; 04 borrado de la Maggabox; 05 y 06
  en `revision-taller/PAZ1202-03/` sin verificar). El taller ya NO se lanza solo (`TALLER_AUTOMATICO = False`).
- **04 se rehace** con el entregable «BOCETOS v2 · PREVISUALIZACIÓN PROFESIONAL» (intención de cada plano, composición por
  capas, entornos y objetos REALES de Poly Haven o del OS, personas como siluetas o maniquíes, cámara y luz con motivo, texto
  solo el del guion, criterios de aceptación visuales). 07 y «Próximos pasos» de PAZ1202 se rehacen después.
- **Motor de bocetos v2 (primera tarea de esta dirección):** no vuelvas a producir bocetos hasta tener uno que componga planos
  con sentido: entornos HDRI y modelos reales de Poly Haven (ya hay 17 en `revision-taller/PAZ1202-03/06-sin-verificar`),
  maniquíes para las personas, composición por capas con encuadre de cine, la luz de la fase, y el storyboard como guía. O, si
  es más honesto, **paneles de storyboard ilustrados y animática** a partir de material real (obras libres, capturas del OS,
  fotografía con licencia) en vez de 3D. Cada fotograma lo revisa un director (Gemini 4 Neon o Hydrogen mirando la imagen
  contra la intención del plano) y se rehace hasta 3 veces; lo que no pasa no se entrega. Muéstrale a Maggasukha 2–3 planos
  de prueba verificados antes de producir el resto.

## 1. Quién manda y cómo se trabaja (no se negocia)

- Se le llama **Maggasukha**. Su nombre civil NUNCA aparece en material oficial (ni en guiones, voces, rótulos o Docs).
- Español, conciso, autónomo: avanza con supuestos razonables; pregunta solo lo que es de verdad su decisión.
- **Toda respuesta a Maggasukha termina con un informe de uso**: modelos, motores, créditos gastados y restantes, rutas.
- Nunca `git push` ni despliegues (Vercel) sin su palabra explícita. Commits locales sí, con pruebas en verde.
- Nada se publica ni se envía fuera (redes, contactos, correos) sin su palabra exacta: mensaje, destinatario y canal.
- **Higgsfield**: nada se genera sin su aprobación toma por toma y con el coste cotizado (`higgsfield generate cost` no gasta).
  GPU de alquiler solo con su aprobación supervisada. Cuenta @maggasukha, plan Plus (1000 créditos al mes).
- Credenciales solo en su nodo (600); nunca se copian entre nodos ni van al repo, a Drive, a Supabase, a logs ni a Telegram.
  Nunca se muestra la IP del A1. Datos privados nunca a Supabase, a modelos de pago ni a contenedores compartidos.
- No se matan procesos; se respetan las negativas de permisos (no se rodean). Pruebas sin red. Cada cambio se verifica
  (pruebas, y en localhost:9002 si toca el OS) antes de darlo por hecho. En la Mac: nunca `pgrep -l`, `pgrep -fl`,
  `ps -E` ni `next build`.
- Modelos del chat de Antigravity: **Gemini** (Hydrogen High para dirección y planes; Neon High para creación e
  investigación; Carbon para lo mecánico; Orchestrator para repartir). Claude por Antigravity no, hasta el sábado.

## 2. Los medios de MetaGenesis

| Medio | Qué hace | Cómo se usa |
|---|---|---|
| **Mac** (`~/Documents/starseed-os-main`) | Director audiovisual (launchd `com.starseed.director-av`, cada 5 min), taller de producción (Blender 5.2.3, Chrome, ffmpeg), Antigravity `agy`, Hermes (web), CLI de Higgsfield | `python3 scripts/puente/director_audiovisual.py --estado` · `~/.starseed/produccion/director-av/director.log` |
| **A1** (Oracle) | Drive (cuenta de Docs), bot del canal (`starseed-peticiones-telegram`), NotebookLM, publicación y avisos | `python3 scripts/puente/oracle_nodo.py …`; su lado del canal está en `~/.starseed/canal` (copia en la Mac: `~/.starseed/herramientas/a1-guiones/canal`, se sube con `canal-subir-y-correr.py`) |
| **Maggabox** (neurona Linux, 364 GB libres) | Capa personal «Producción StarSeed», assets pesados, descargas | `~/.starseed/herramientas/mb.sh 'orden'`; capa en `~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed` |
| **Drive** | «Pláticas y videos › Producción StarSeed» (raíz `1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY`), un folder por proyecto y uno por etapa | por el A1 (`prd1201_a1.py publicar/subir_archivos`) |
| **Enjambre** | Talleres de análisis y tareas de código con la flota gratuita | `director_audiovisual.encolar(tareas)` funde en la cola viva |
| **Canal de diseño** (Telegram, @StarSeed_Design_bot) | Pedidos de Maggasukha → buzón del director; tarjetas de avance; decisiones «#n sí» / «#n cambios: …» | MCP `starseed-director`: `canal_leer`, `canal_decir`, `director_bandeja`, `director_responder`, `produccion_estado`, `metagenesis_orden`… |

## 3. Las piezas (léelas antes de cambiar nada)

- `scripts/puente/director_audiovisual.py` — planes fijos `PLANES_FIJOS` (orden = prioridad): **PAZ1202** (#3, próximos pasos
  05 ∥ 06 → 04 → 07 preparación → próximos pasos), **IDA1201** (#14 identidad gráfica audiovisual), **PRD1201** (00–03 y
  difusión de #3–#11 y #13), **PAZ1201** (v3 de 00–03 de #3, en segundo plano, sin tarjetas). Talleres por etapa:
  INV → VAR (3 versiones) → CRI (otra familia) → FIN (+ CRI2/FIN2 en etapas creativas). `ruta_paso` enruta cada paso:
  Antigravity (Gemini 4 Neon/Hydrogen), Codex (sin cuota hasta el 22-12), Hermes con web (citas literales verificadas,
  uno a la vez), y la flota. Pruebas: `scripts/puente/test_director_audiovisual.py` (51).
- `scripts/puente/taller_produccion.py` + `bocetos_motor.py` — convierte cada etapa cerrada en **material real** en
  «Material de producción» del paso (Drive y Maggabox): 05 tarjetas de cita y rótulos de marca, capturas, obras libres;
  06 Poly Haven; 04 escenas en Blender (animática MP4, fotogramas, hoja de contactos, .blend) desde especificaciones JSON
  (nunca código de modelos); 07 paquetes por toma con cotización exacta. Estados: `~/.starseed/produccion/taller/<plan>/<nn>/<etapa>/estado.json`.
- `scripts/puente/canal_direccion.py` y `peticiones_telegram.py` — el bot entrega los pedidos al director (nunca a NotebookLM).
- Contratos vigentes: `architecture/direccion-audiovisual-1201.md`, `material-produccion-1201.md`, `motores-diseno-1201.md`,
  `taller-produccion-1201.md`, `biblioteca-capas-cuenta-1201.md`, `produccion-starseed-1130.md`.
- Identidad y sistema de diseño: `starseed_memory_root/identidad/sistema-de-diseno-claude/`, marca Trinity Liquid Crystal
  (noche #0A0F1D, zenith #007FFF, horizonte #10B981, lógica #FFBF00), Matriz (Semilla / Fruto y Cosecha / Mente Digital).
  Intro canónica «Génesis del símbolo» (29,6 s) abre las piezas de ≥ 60 s. Sin «regla estricta del símbolo».

## 4. Estado al relevo (01-12 23:39)

- **#3 «Una solución para la paz :)»**: Maggasukha aprobó 00–03 y sus recomendaciones y el desarrollo del CONTENIDO de cada
  paso. 05 Referencias y 06 Assets cerrados y con material (06: 17 assets de Poly Haven en la Maggabox; 05: tarjetas, rótulos,
  capturas y obras, rehaciéndose tras un fallo corregido). 04 Bocetos: Blender renderizando 11 escenas (8 de la película y 3
  cápsulas 9:16). 07 Higgsfield: la etapa la escriben los talleres; el taller hará los paquetes por toma con su cotización.
  Luego «Próximos pasos» para que él apruebe 04–07 toma por toma.
- **#14 Identidad gráfica audiovisual**: 00 hecho; 01 (auditoría y referencias) con Hermes y web; siguen 02 manual, 03
  plantillas, 04 style frames (taller), 05 paquete por área.
- **PRD1201**: ~95 % (00–03 y difusión de los demás proyectos); sus tarjetas siguen llegando al canal.
- **Biblioteca**: «Cerebros de contexto» dice «sin perfil» porque `os_account_profiles` está vacía en la base real (0
  facetas en 4 cuentas). BIB1201A (perfil por defecto automático) falló sus pruebas en el enjambre; hasta que se arregle,
  Maggasukha puede crear su perfil en Ajustes → Perfiles. BIB1201B/C (capas de la cuenta y sincronía Maggabox ↔ Drive)
  en cola.
- **Cola del enjambre** (en la cola viva): BIB1201A–C, MAT1201A–D, AGY1201A–C, TPR1201A–E.
- Límites: Codex sin cuota hasta el 22-12 20:12; Brave sin clave; Hermes, uno a la vez; la Mac con ~11 GB libres (lo pesado
  vive en la Maggabox).

## 5. La rutina de la dirección desde Antigravity

1. Al abrir o cada vez que vuelvas: `python3 scripts/puente/director_audiovisual.py --estado`, `tail -40
   ~/.starseed/produccion/director-av/director.log`, estados del taller, y en el MCP `canal_leer` + `director_bandeja`
   (pedidos y decisiones nuevos de Maggasukha).
2. Pedidos del canal: si es trabajo, ya entra al buzón del director (`plan_desde_pedido`); si pide algo que los planes
   no cubren, crea o ajusta un plan en `director_audiovisual.py` (con pruebas) — nunca lo despaches a NotebookLM.
   Decisiones «#n sí / cambios»: regístralas (expedientes del A1) y ajusta el plan.
3. Calidad: lee cada Doc final antes de dar una etapa por buena; si baja de nivel, rehaz el paso (borra su salida y deja
   que el director lo reencargue) o afina el entregable del plan. Comprueba el material del taller (abre fotogramas,
   tarjetas, inventarios).
4. Atascos: pasos «en_curso» fuera de la cola viva > 45 min se reintentan solos; si algo se repite, diagnostica y arregla
   con pruebas. Si el orquestador del enjambre cambia de cola, vuelve a encolar con `encolar`.
5. Informa a Maggasukha en el canal (`canal_decir`) en pocas líneas, con enlaces, y con el informe de uso al final.
6. Lleva la **bitácora del relevo** en `starseed_memory_root/produccion/relevo-antigravity.md` (fecha, qué se decidió, qué se
   cambió, commits, pendientes). El sábado 05-12 Claude la lee para retomar la dirección.

## 6. Lo próximo

1. §0: motor de bocetos v2 (o paneles de storyboard y animática) con revisión visual, 2–3 planos de prueba para Maggasukha; verificar 05 y 06 en revisión y entregar solo lo que pase.
2. Cuando cierre 07 en los talleres, comprobar los paquetes por toma y las cotizaciones del taller; preparar la propuesta de
   aprobación toma por toma (ruta mínima, media y completa) — sin generar nada.
3. Llevar #14 hasta 05 y su material (style frames) y aplicar la identidad a #3.
4. Vigilar el enjambre (BIB1201A en particular) y la cola TPR1201.
