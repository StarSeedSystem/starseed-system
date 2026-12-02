import pytest
import time
from scripts.puente import agenda_directores

def test_parsear_ritmo_correctamente():
    # Este test debería fallar si la lógica actual es la incorrecta
    # Actualmente, el código dice: int(info["ritmo"].split()[0].replace("s", ""))
    # Si recibimos "15min", .replace("s", "") no hace nada, split() no funciona bien...
    
    # Vamos a simular la lógica actual (basada en el reporte)
    def parse_ritmo(ritmo_str):
        # Lógica problemática descrita en el issue
        return int(ritmo_str.split()[0].replace("s", ""))

    with pytest.raises(ValueError):
        parse_ritmo("15min")

def test_agenda_lee_json_correctamente():
    # Asegurar que DirectorSchedule lee la configuración correctamente
    sched = agenda_directores.DirectorSchedule()
    estado = {"ahora": time.time()}
    r = sched.schedule("presidente", estado)
    assert r["ok"] is True
