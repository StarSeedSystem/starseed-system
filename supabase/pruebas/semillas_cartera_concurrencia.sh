#!/usr/bin/env bash
# 1.000 gastos a la vez contra un saldo que solo alcanza para 300. Base local y VACÍA:
#   PGHOST=/tmp/pg PGDATABASE=prueba bash supabase/pruebas/semillas_cartera_concurrencia.sh
set -euo pipefail
aqui="$(cd "$(dirname "$0")" && pwd)"
psql -qAt -v ON_ERROR_STOP=1 -f "$aqui/semillas_cartera.sql" >/dev/null
d=00000000-0000-0000-0000-00000000000d
psql -qAt -v ON_ERROR_STOP=1 -c "insert into auth.users values ('$d')" -c "select semillas_dar('$d','regalo',100,now()+interval '1 day','a'), semillas_dar('$d','comprada',200,null,'b')" >/dev/null
guion="$(mktemp)"; trap 'rm -f "$guion"' EXIT
# 500 claves distintas pedidas unas dos veces cada una: el rechazo por saldo es lo esperado, no un error.
cat > "$guion" <<SQL
\\set k random(1, 500)
do \$\$ begin perform semillas_liquidar(semillas_reservar('$d','ia',1,'k:k'), 1); exception when raise_exception then if sqlerrm not like '%suficientes%' then raise; end if; end \$\$;
SQL
pgbench -n -c 50 -j 4 -t 20 -f "$guion" | grep -E "actually processed|failed"
psql -qAt -v ON_ERROR_STOP=1 <<SQL
do \$\$ begin
  assert (select count(*) from semillas_reservas where dueno = '$d') = 300, 'se cobran 300 y ni uno más';
  assert (select sum(restante) from semillas_lotes where dueno = '$d') = 0;
  assert (select sum(cantidad) from semillas_movimientos where dueno = '$d') = 0;
end \$\$;
select 'semillas_cartera_concurrencia: bien';
SQL
