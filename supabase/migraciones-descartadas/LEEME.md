# Migraciones descartadas: NO aplicar

- `20261129120000_limpiar_relevo_eventos*.sql` (SUP1129B): creaba un trabajo nocturno que quitaba de `relevo_eventos`
  lo de más de 3 días **sin copia**. Maggasukha decidió el 29-11 otra cosa: 7 días y con copia resumida en la
  Maggabox (`architecture/historial-eventos.md`, `scripts/puente/historial_eventos.py`). Se conserva solo como
  referencia.
