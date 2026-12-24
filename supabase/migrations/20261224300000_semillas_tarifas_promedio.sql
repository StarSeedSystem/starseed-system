-- Tarifas promedio para las pruebas (Maggasukha, 24-12-2026): una bebida media del Café ≈ 1 hora de 2 procesadores
-- compartidos y 4 GB. Fuente: src/lib/economia/habitual.ts. Es una fila nueva con su fecha: lo ya gastado no cambia.
-- La IA y la VPN conservan su valor. Para volver atrás se añade otra fila posterior; las antiguas no se editan.
insert into public.semillas_tarifas (desde, valores)
select '2026-12-24T01:40:00Z', valores || '{"almacenGbMes":1.6,"discoGbMes":15,"vcpuHora":1.35,"ramGbHora":0.68,"vcpuDedicadaHora":13,"ramDedicadaGbHora":3.3,"gpu24Hora":218,"gpu80Hora":706,"salidaGb":0.27}'::jsonb
from public.semillas_tarifas where desde <= '2026-12-24T01:40:00Z' order by desde desc limit 1
on conflict do nothing;
