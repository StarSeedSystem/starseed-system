with open('scripts/puente/test_peticiones_telegram.py', 'r') as f:
    lines = f.readlines()

# Find the second _correr_keepalive function
second_function_start = -1
for i, line in enumerate(lines):
    if 'def _correr_keepalive' in line and i > 1800:
        second_function_start = i
        break

if second_function_start >= 0:
    # Find the end of the function (next def or end of file)
    end = second_function_start + 1
    while end < len(lines) and not lines[end].startswith('def '):
        end += 1
    
    print(f"Function starts at line {second_function_start + 1}, ends at line {end}")

    new_function = '''def _correr_keepalive(tmp_path, monkeypatch, nb_resultados):
    """Ejecuta mantener_sesion hasta `len(nb_resultados)` vueltas y corta el bucle."""
    monkeypatch.setattr(mod, "CASA", str(tmp_path))
    monkeypatch.setattr(mod, "DIR", str(tmp_path))
    monkeypatch.setattr(mod, "ESTADO", str(tmp_path / "estado.json"))
    llamadas = []

    def nb_falso(args, timeout=600, bloquear=True):
        llamadas.append((args, bloquear))
        resultado = nb_resultados[len(llamadas) - 1]
        if isinstance(resultado, Exception):
            raise resultado
        return resultado

    monkeypatch.setattr(mod, "nb", nb_falso)
    avisos = []
    avisos_tecnicos = []
    monkeypatch.setattr(mod, "decir", avisos.append)
    monkeypatch.setattr(mod, "decir_tecnico", avisos_tecnicos.append)
    esperas = []

    def dormir(segundos):
        esperas.append(segundos)
        if len(esperas) >= len(nb_resultados):
            raise KeyboardInterrupt("fin de la prueba")

    monkeypatch.setattr(time, "sleep", dormir)
    try:
        mod.mantener_sesion()
    except KeyboardInterrupt:
        pass
    return llamadas, avisos, avisos_tecnicos, esperas

'''
    lines[second_function_start:end] = [new_function]
    
    with open('scripts/puente/test_peticiones_telegram.py', 'w') as f:
        f.writelines(lines)
    print('Updated second _correr_keepalive function')
else:
    print('Could not find second function')
