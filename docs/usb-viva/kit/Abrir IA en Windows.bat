@echo off
rem Abre el modelo ligero en Windows. Solo se escucha dentro de la propia computadora.
cd /d "%~dp0"
set MOTOR=windows
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set MOTOR=windows-arm
echo Abriendo la IA. La primera vez tarda uno o dos minutos. Para terminar, cierra esta ventana.
start "" /b cmd /c "timeout /t 45 >nul & start http://127.0.0.1:4729"
"Motor-de-IA\%MOTOR%\llama-server.exe" -m "Modelos-de-IA\Qwen3.5-2B-Q4_K_M.gguf" --host 127.0.0.1 --port 4729 -c 4096 --reasoning-budget 0
pause
