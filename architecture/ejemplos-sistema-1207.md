# EJM1207 · Ejemplos reales en el sistema para grabar los vídeos (#12 «El Taller Holográfico» y siguientes)

**Pedido de Maggasukha (07-12-2026, 20:16 y 20:22):** donde falten ejemplos en el sistema (grupos, páginas y cada función de cada widget o de lo que se vaya a mostrar), que se vea funcional: hacer los ejemplos desde el programa, con una cuenta de estudio, con datos e información de ejemplo pero reales de cada función, antes de grabar. Si hace falta arreglar o mejorar funciones, lo desarrollan los agentes de MetaGenesis desde el canal de diseño mientras la dirección sigue con el resto de la producción; después se une y se graba lo que falte.

**Encarga:** la dirección audiovisual (Claude, canal Audiovisual y diseño). **Prioridad:** alta, sin bloquear las olas en curso.

## 1. Qué se va a grabar (lista de funciones)

La fuente es la sección 2 de `HOLO1206/17-guion-v3/fuentes/os-en-la-pieza.md` (en la Mac: `~/.starseed/produccion/taller/HOLO1206/`). Resumen:

- **Cultura:** Red Cultural (`/network/culture`, Agenda Unificada, «Para ti» y «Siguiendo», tendencias); buscador de páginas, grupos y comunidades; Galería; Pizarra; Documentos y presentaciones; Estudio; Llamadas; Estudio de Voces; En vivo; Juegos en vivo; Multiverso (`/multiverso`), Mundo de los avatares (`/mundo-avatares`), Sala XR (`/sala-xr`); Biblioteca; Traductor.
- **Educación:** Ecosistema Educativo (`/network/education`), Red de Conocimiento (árbol, mapa 2D, galaxia 3D); Ruta de Ciencias de la Computación con «Crear mi itinerario»; Wiki neuronal; Laboratorio; Habilidades; Insignias; Mentoría híbrida; Notas.
- **Política:** Ecosistema Político (`/network/politics`: Legislativo, Ejecutivo, Judicial, «Nueva propuesta», Propuestas del mapa y sus estados); Decisiones · Ontocracia y Delegación Líquida; Programas en vivo (encuesta, lista, kanban, contador de votos, inscripción, reunión con orden del día, acuerdos y tareas); Tabla de datos.
- **Común:** la cuenta con varios perfiles; Inicio y los paneles de cada pilar; Astraura y su voz Aurora; Agenda.

## 2. Reglas

1. **Datos de ejemplo, pero reales.** Lo que dice un dato del mundo (un curso, una cifra, un artículo de la wiki, una lengua del traductor) es verdadero y lleva su fuente. Las personas, grupos y comunidades son ficticios, adultos, de orígenes diversos, sin estereotipos y **sin nombres de personas reales**. Todo lo ficticio lleva la marca «ejemplo» en sus datos (no hace falta mostrarla en pantalla si estorba).
2. **Escenario del ejemplo:** una comunidad ficticia en Fase Semilla, su centro social (cafetería, cocina abierta, ludoteca, FabLab, rincón acústico) y dos comunidades hermanas en Fase Fruto; con los grupos, páginas, eventos, propuestas, decisiones, rutas y tablas que esa vida produce. Usa el catálogo `HOLO1206/20-tecnologias/catalogo-tecno.md` para que las propuestas, proyectos y tablas hablen de tecnologías apropiadas reales (energía comunitaria, agua de lluvia, compostaje, FabLab, red mesh…).
3. **Nada en producción sin la palabra de Maggasukha.** Todo se hace y se prueba en **localhost** (servidor de desarrollo y, si hace falta, Supabase local con `supabase/`). La cuenta de estudio se crea solo en local, con credenciales de prueba guardadas en el archivo de semillas del proyecto (nunca claves reales ni de producción). Una cuenta en producción la crea Maggasukha, con su contraseña, si la quiere.
4. **Sin push, sin despliegue, sin borrar datos.** Commits locales. Nada de claves en el código.
5. **Privacidad:** en pantalla nunca aparecen el nombre civil de Maggasukha, su correo, rutas con su usuario, IPs ni datos de otras cuentas.
6. **Lo que aún no existe se dice «en desarrollo»**; no se simula como si funcionara para todos.
7. **Cada arreglo se verifica funcionando en localhost** (prueba o captura) antes de darlo por hecho.
8. El símbolo StarSeed nunca se genera con IA: se usa el PNG oficial.

## 3. Entregables

- `docs/ejemplos/inventario-1207.md`: cada función de la lista, qué se ve hoy (vacía, rota, lenta, bien) y qué ejemplo necesita.
- `src/lib/ejemplos/estudio/`: los datos de ejemplo, tipados, con su fuente cuando son datos del mundo.
- `scripts/ejemplos/sembrar-estudio.*`: siembra idempotente de la cuenta de estudio y sus datos en local (y su limpieza).
- Los arreglos de las funciones que no sirvan para grabar, con su prueba.
- `docs/ejemplos/guion-de-grabacion-1207.md`: por función, la ruta, el estado inicial y los pasos a grabar (para el grabador determinista de la biblia técnica §7), con una captura de comprobación de cada una en `docs/ejemplos/capturas/`.
- Aviso a la dirección por el canal de diseño cuando esté listo, con el inventario y las capturas.

## 4. Tareas (cola `cola-EJM1207.json`)

A inventario → B datos → C siembra y cuenta → D, E, F arreglos por pilar → G guion de grabación y comprobación.
