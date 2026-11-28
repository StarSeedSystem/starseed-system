# direccion/salida · avisos de la dirección sin la Mac

Rama aparte (sin el código de StarSeed OS). Sirve para que la dirección de MetaGenesis publique en el **canal
principal** aunque la Mac no esté enlazada o esté apagada.

**Cómo se usa:** deja un archivo nuevo en `avisos/` con este nombre y contenido:

    avisos/20261128T234500Z-prueba-70-lista.json
    {"canal": "principal", "de": "director-presidente", "texto": "…hasta 3500 caracteres…"}

Al empujarlo, el flujo `.github/workflows/direccion-aviso.yml` lo publica con el bot del canal principal.

**Quién puede:** solo la cuenta `alexbordongarrigos` (el flujo no corre con ninguna otra), como mucho 5 avisos por
empuje. La clave del bot está en el entorno `direccion` de GitHub Actions, que solo admite esta rama.

**Lo que no hace todavía:** dejar el aviso en el registro del canal de la Mac (`canal.jsonl`); se recoge al volver.
