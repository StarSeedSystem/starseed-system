# Contrato · Edificios (05-12-2026)

Petición de Maggasukha (05-12). «Edificios» es una sección y un concepto central de StarSeed OS para el funcionamiento de los cerebros y la gestión de la información de redes, páginas, grupos y comunidades, en los usos de MetaGenesis, PoliGenesis y Genesis.

## 1. Qué es

- **Edificio**: entorno de trabajo configurable y personalizable de un dueño: cuenta, perfil, página, grupo, comunidad, entidad, organización, proyecto, evento o publicación. Sirve para administrar contenidos, nodos, servidores, recursos y operaciones, y para organizar áreas de trabajo y desarrollo interconectadas.
- **Piso**: un área del edificio especializada en una función. Los pisos NO forman una pila ni una jerarquía: son nodos de un grafo multidimensional y multicapa, como un cerebro. «Piso 3» es un nombre, no un rango.
- **Vínculo**: relación con tipo entre pisos, cerebros, carpetas, archivos y formatos: `contiene`, `sincroniza`, `alimenta`, `ejecuta`, `refleja`. Un vínculo puede cruzar edificios.

## 2. Qué lleva un piso

1. **Carpetas y archivos dinámicos**: vistas vivas sobre datos reales (una fuente + un formato), funcionales en tiempo real y adaptadas al contexto. Si la fuente no tiene datos, se dice; nunca se inventan.
2. **Piezas ejecutables**: comandos, programas, bots, agentes y cerebros, cada uno con su permiso.
3. **Permisos de acceso**: quién ve, edita y ejecuta; público, privado o por grupos (públicos y privados). Por defecto, privado.
4. **Asignación**: a un nodo, o a varios nodos y neuronas; y la capa de transmisión por la que se sincroniza.
5. **Vista**: 2D, 3D o 4D (§3), elegible por piso y por persona.

## 3. Las tres vistas

- **2D** — tableros: tablas, gráficas y pizarras con información dinámica ordenada en tiempo real.
- **3D** — las interconexiones y sincronizaciones en tiempo real de cada piso o área de trabajo. Reutiliza el motor de redes 3D del Multiverso 5D (`architecture/multiverso-5d.md`); no se escribe otro.
- **4D** — recorrido animado de formato libre, tipo videojuego, con AR y VR (StarSeed XR) y las posibilidades del Multiverso 5D.

## 4. Dónde vive

- Lógica PURA en `src/lib/edificios/` (tipos, validación, operaciones, plantillas, permisos): sin `node:*`, sin red, probada sin navegador.
- Página `src/app/(app)/edificios/`. Entradas desde Cerebros (un cerebro puede vincularse a un piso o ser un piso), desde Genesis, PoliGenesis y MetaGenesis (cada uno con su edificio por defecto) y como nodo del Multiverso 5D.
- Guardado local primero, igual que los cerebros (`src/lib/cerebros/`), con clave versionada y migración de lo guardado (regla del OS: toda mejora migra las configuraciones que ya existen). La sincronización por cuenta y por la malla llega en la fase E5.
- Identidad Trinity Liquid Crystal, accesible, y con modo eco (sin animación continua cuando el rendimiento es «eficiente»).

## 5. Fases

| Fase | Entrega |
|---|---|
| E1 | Modelo puro: edificio, piso, vínculo, pieza, permiso; plantillas de piso; edificio por defecto de MetaGenesis, Genesis y PoliGenesis; pruebas |
| E2 | Página en 2D: lista de edificios, pisos como grafo y como tablero, carpetas y archivos dinámicos con datos reales, permisos básicos |
| E3 | Vista 3D de interconexiones y sincronizaciones sobre el motor del Multiverso 5D |
| E4 | Asignar pisos a nodos y neuronas, elegir capa de transmisión, ejecutar comandos, bots y agentes desde un piso con permiso |
| E5 | Sincronización por cuenta y por la malla; edificios de páginas, grupos, comunidades, entidades, organizaciones, proyectos, eventos y publicaciones |
| E6 | Vista 4D con AR y VR |

## 6. Edificio por defecto de MetaGenesis (para probar con datos reales)

Pisos: Dirección (canales y directores), Enjambre (colas, agentes, medios), Pruebas (plan y rondas), Publicación (puertas y versiones), Nodos (Mac, A1, Maggabox, Cloudroom, nube) y Biblioteca. Sus carpetas dinámicas leen del mando (`/api/mando/*`) y dicen de qué medio vienen.

## 7. Lo que no se hace

No se impone jerarquía entre pisos. No se muestran datos inventados. No se duplica el motor 3D. No se rompe lo guardado al cambiar el modelo. Nada público sin que el dueño lo decida.
