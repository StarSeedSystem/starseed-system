import pytest
from pathlib import Path
from scripts.puente.historial_poda import plan_poda, aplicar_poda

def test_plan_poda_vacio():
    indice = {"partes": []}
    plan = plan_poda(indice, 1000000.0)
    assert plan["podar"] == []
    assert plan["conservar"] == 0

def test_plan_poda_logica():
    ahora = 1000000.0
    # 20 partes, las 8 más viejas con >180 días, las 12 más recientes con <180 días
    # Parte i: fecha = ahora - (180 + i) * 86400 (días atrás)
    partes = [
        {"id": i, "fecha": ahora - (180 + i) * 86400, "ruta": f"p{i}", "bytes": 100}
        for i in range(20)
    ]
    indice = {"partes": partes}
    
    # dias_conservar=180, minimo_partes=12
    # Partes i=12..19: fecha = ahora - (180+12+).. => la más joven es i=19: ahora - 199*86400
    # (ahora - fecha) = 199*86400 > 180*86400 => estas SÍ se podan
    # Partes i=0..11: fecha = ahora - (180+i)*86400, la más vieja es i=0: 180*86400 => NO se podan (exactamente al límite o menor)
    # Con > comparison: i=0: ahora - fecha = 180*86400 NO > 180*86400 => conservar
    # i=12: ahora - fecha = 192*86400 > 180*86400 => podar
    plan = plan_poda(indice, ahora, dias_conservar=180, minimo_partes=12)
    
    assert len(plan["podar"]) == 8
    assert plan["conservar"] == 12
    assert plan["bytes_liberados"] == 800

def test_plan_poda_sin_fecha():
    # Partes sin fecha válida se conservan
    indice = {"partes": [{"id": 1, "ruta": "p1", "bytes": 50}]}  # sin "fecha"
    plan = plan_poda(indice, 1000000.0)
    assert plan["podar"] == []
    assert plan["conservar"] == 1

def test_aplicar_poda_sin_aprobacion():
    plan = {"podar": []}
    res = aplicar_poda(plan, Path("/tmp"), aprobado_por_dueno=False)
    assert res["aplicado"] is False
    assert res["motivo"] == "falta la aprobación del dueño"

def test_aplicar_poda_con_borrar_falso():
    plan = {"podar": [{"id": "1", "ruta": "/tmp/segura.txt", "bytes": 100}]}
    res = aplicar_poda(plan, Path("/tmp"), aprobado_por_dueno=True, borrar=lambda p: None)
    assert res["aplicado"] is True
    assert res["podadas"] == 1

def test_aplicar_poda_ruta_salida_raiz():
    # Ruta con .. fuera de raiz debe omitirse
    plan = {"podar": [{"id": "1", "ruta": "/home/../../etc/passwd", "bytes": 100}]}
    res = aplicar_poda(plan, Path("/tmp"), aprobado_por_dueno=True)
    assert res["aplicado"] is True
    assert res["podadas"] == 0
    assert res["bytes_liberados"] == 0
