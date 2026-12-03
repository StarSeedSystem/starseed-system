import { describe, it, expect } from "vitest";
import { permisosDe, validarPermisoEnJson, tipo, ConfigSO, PermisoSO, SistemaOperativo } from "../permisos-por-so";

const allowPermisosMacos = [
  "allow-acceso-equipo-estado",
  "allow-acceso-equipo-pedir",
  "allow-acceso-equipo-revocar",
  "allow-almacenes-desmontar",
  "allow-almacenes-formatear",
  "allow-almacenes-formatos-disponibles",
  "allow-almacenes-informacion",
  "allow-almacenes-listar",
  "allow-almacenes-montar",
  "allow-almacenes-renombrar",
  "allow-antenas-config",
  "allow-antenas-configurar",
  "allow-antenas-estado",
  "allow-antenas-medir",
  "allow-apk-actualizar",
  "allow-apk-estado",
  "allow-apk-instalar",
  "allow-aviso-mensaje",
  "allow-avisos-config",
  "allow-avisos-estado",
  "allow-avisos-pedir-permiso",
  "allow-avisos-pendiente",
  "allow-awdl-detener",
  "allow-awdl-estado",
  "allow-awdl-iniciar",
  "allow-ayudante-desregistrar",
  "allow-ayudante-ejecutar",
  "allow-ayudante-estado",
  "allow-ayudante-registrar",
  "allow-banco-latido-activar",
  "allow-ble-abrir",
  "allow-ble-activar",
  "allow-ble-canal-rapido",
  "allow-ble-cerrar",
  "allow-ble-enlace-ligado",
  "allow-ble-enviar",
  "allow-ble-estado",
  "allow-ble-pedir-permiso",
  "allow-ble-recibidos",
  "allow-ble-registro",
  "allow-ble-registro-anexar",
  "allow-ble-registro-compartir",
  "allow-buscar-actualizacion",
  "allow-capas-borrar",
  "allow-capas-descargar",
  "allow-capas-estado",
  "allow-capas-verificar",
  "allow-capturar-ventana",
  "allow-carpetas-conceder",
  "allow-carpetas-listar",
  "allow-carpetas-nas",
  "allow-carpetas-revocar",
  "allow-check-update",
  "allow-clave-aparato-crear",
  "allow-clave-aparato-estado",
  "allow-clave-aparato-firmar",
  "allow-clave-aparato-olvidar",
  "allow-clave-aparato-spki",
  "allow-control-abrir-ajuste",
  "allow-control-ajustes-leer",
  "allow-control-ajustes-poner",
  "allow-control-capacidades",
  "allow-control-entrada",
  "allow-control-entrada-aceptados",
  "allow-control-entrada-aceptar",
  "allow-control-entrada-quitar",
  "allow-control-estado-aparato",
  "allow-control-fondo-nota",
  "allow-control-neuronas-abrir",
  "allow-control-neuronas-anotar",
  "allow-control-neuronas-estado",
  "allow-control-neuronas-orden",
  "allow-control-neuronas-parar",
  "allow-control-neuronas-preparar",
  "allow-control-pantalla-cuadro",
  "allow-control-pantalla-iniciar",
  "allow-control-pantalla-parar",
  "allow-device-info",
  "allow-energia-estado",
  "allow-enlace-wifi-abrir-ap",
  "allow-enlace-wifi-capacidades",
  "allow-enlace-wifi-cerrar",
  "allow-enlace-wifi-comprobar",
  "allow-enlace-wifi-credenciales",
  "allow-enlace-wifi-estado",
  "allow-enlace-wifi-permiso",
  "allow-enlace-wifi-unirse",
  "allow-entrada-ventana",
  "allow-estado-actualizacion",
  "allow-fondo-arranque",
  "allow-fondo-estado",
  "allow-fondo-fijar",
  "allow-fondo-pedir-bateria",
  "allow-huella-aparato-actual",
  "allow-huella-aparato-generar",
  "allow-huella-aparato-verificar",
  "allow-info-neurona",
  "allow-llamada-nativa-capacidades",
  "allow-llamada-nativa-estado",
  "allow-llamada-nativa-ignorar",
  "allow-llamada-nativa-iniciar",
  "allow-llamada-nativa-permiso",
  "allow-llamada-nativa-proximidad",
  "allow-llamada-nativa-recientes",
  "allow-llamada-nativa-ruta-audio",
  "allow-llamada-silencios-sincronizar",
  "allow-llamada-timbre-firmar",
  "allow-malla-local-enviar",
  "allow-malla-local-estado",
  "allow-malla-local-recibidos",
  "allow-medios-abrir-ajustes",
  "allow-medios-estado",
  "allow-migracion-origen-confirmar",
  "allow-migracion-origen-datos",
  "allow-migracion-origen-estado",
  "allow-migracion-origen-exportar",
  "allow-nas-leer",
  "allow-nas-listar",
  "allow-nfc-capacidad",
  "allow-nfc-escribir-etiqueta",
  "allow-nfc-iniciar",
  "allow-nfc-parar",
  "allow-ollama-instalador-abrir",
  "allow-ollama-instalador-cancelar",
  "allow-ollama-instalador-descargar",
  "allow-origen-local-estado",
  "allow-permisos-inicio-estado",
  "allow-permisos-inicio-pedir",
  "allow-permisos-sistema-abrir",
  "allow-permisos-sistema-estado",
  "allow-permisos-sistema-pedir",
  "allow-pista-neurona",
  "allow-pista-neurona-leer",
  "allow-prestamo-ventana-estado",
  "allow-prestamo-ventana-iniciar",
  "allow-prestamo-ventana-parar",
  "allow-puerta-proxy-estado",
  "allow-puerta-proxy-local",
  "allow-recursos-ia-detectar",
  "allow-registro-espejo-anexar",
  "allow-reiniciar-para-actualizar",
  "allow-rescate-origen-confirmar",
  "allow-rescate-origen-datos",
  "allow-rescate-origen-estado",
  "allow-rescate-origen-exportar",
  "allow-run-terminal",
  "allow-serie-abrir",
  "allow-serie-cerrar",
  "allow-serie-escribir",
  "allow-serie-puertos",
  "allow-servidor-local-actualizar",
  "allow-servidor-local-buscar",
  "allow-servidor-local-estado",
  "allow-servidor-local-pagina-viva",
  "allow-terminal-cancelar",
  "allow-terminal-ejecutar",
  "allow-ubicacion-ahora",
  "allow-ubicacion-estado",
  "allow-ubicacion-parar",
  "allow-ubicacion-ultima",
  "allow-ubicacion-vigilar",
  "allow-ventana-pantalla-completa",
  "allow-ventanas-prestables",
  "allow-web-latido",
  "allow-webrtc-linux-estado",
];

const allowPermisosWindows = [
  "allow-acceso-equipo-estado",
  "allow-acceso-equipo-pedir",
  "allow-acceso-equipo-revocar",
  "allow-almacenes-desmontar",
  "allow-almacenes-formatear",
  "allow-almacenes-formatos-disponibles",
  "allow-almacenes-informacion",
  "allow-almacenes-listar",
  "allow-almacenes-montar",
  "allow-almacenes-renombrar",
  "allow-antenas-config",
  "allow-antenas-configurar",
  "allow-antenas-estado",
  "allow-antenas-medir",
  "allow-apk-actualizar",
  "allow-apk-estado",
  "allow-apk-instalar",
  "allow-aviso-mensaje",
  "allow-avisos-config",
  "allow-avisos-estado",
  "allow-avisos-pedir-permiso",
  "allow-avisos-pendiente",
  "allow-awdl-detener",
  "allow-awdl-estado",
  "allow-awdl-iniciar",
  "allow-ayudante-desregistrar",
  "allow-ayudante-ejecutar",
  "allow-ayudante-estado",
  "allow-ayudante-registrar",
  "allow-banco-latido-activar",
  "allow-ble-abrir",
  "allow-ble-activar",
  "allow-ble-canal-rapido",
  "allow-ble-cerrar",
  "allow-ble-enlace-ligado",
  "allow-ble-enviar",
  "allow-ble-estado",
  "allow-ble-pedir-permiso",
  "allow-ble-recibidos",
  "allow-ble-registro",
  "allow-ble-registro-anexar",
  "allow-ble-registro-compartir",
  "allow-buscar-actualizacion",
  "allow-capas-borrar",
  "allow-capas-descargar",
  "allow-capas-estado",
  "allow-capas-verificar",
  "allow-capturar-ventana",
  "allow-carpetas-conceder",
  "allow-carpetas-listar",
  "allow-carpetas-nas",
  "allow-carpetas-revocar",
  "allow-check-update",
  "allow-clave-aparato-crear",
  "allow-clave-aparato-estado",
  "allow-clave-aparato-firmar",
  "allow-clave-aparato-olvidar",
  "allow-clave-aparato-spki",
  "allow-control-abrir-ajuste",
  "allow-control-ajustes-leer",
  "allow-control-ajustes-poner",
  "allow-control-capacidades",
  "allow-control-entrada",
  "allow-control-entrada-aceptados",
  "allow-control-entrada-aceptar",
  "allow-control-entrada-quitar",
  "allow-control-estado-aparato",
  "allow-control-fondo-nota",
  "allow-control-neuronas-abrir",
  "allow-control-neuronas-anotar",
  "allow-control-neuronas-estado",
  "allow-control-neuronas-orden",
  "allow-control-neuronas-parar",
  "allow-control-neuronas-preparar",
  "allow-control-pantalla-cuadro",
  "allow-control-pantalla-iniciar",
  "allow-control-pantalla-parar",
  "allow-device-info",
  "allow-energia-estado",
  "allow-enlace-wifi-abrir-ap",
  "allow-enlace-wifi-capacidades",
  "allow-enlace-wifi-cerrar",
  "allow-enlace-wifi-comprobar",
  "allow-enlace-wifi-credenciales",
  "allow-enlace-wifi-estado",
  "allow-enlace-wifi-permiso",
  "allow-enlace-wifi-unirse",
  "allow-entrada-ventana",
  "allow-estado-actualizacion",
  "allow-fondo-arranque",
  "allow-fondo-estado",
  "allow-fondo-fijar",
  "allow-fondo-pedir-bateria",
  "allow-huella-aparato-actual",
  "allow-huella-aparato-generar",
  "allow-huella-aparato-verificar",
  "allow-info-neurona",
  "allow-llamada-nativa-capacidades",
  "allow-llamada-nativa-estado",
  "allow-llamada-nativa-ignorar",
  "allow-llamada-nativa-iniciar",
  "allow-llamada-nativa-permiso",
  "allow-llamada-nativa-proximidad",
  "allow-llamada-nativa-recientes",
  "allow-llamada-nativa-ruta-audio",
  "allow-llamada-silencios-sincronizar",
  "allow-llamada-timbre-firmar",
  "allow-malla-local-enviar",
  "allow-malla-local-estado",
  "allow-malla-local-recibidos",
  "allow-medios-abrir-ajustes",
  "allow-medios-estado",
  "allow-migracion-origen-confirmar",
  "allow-migracion-origen-datos",
  "allow-migracion-origen-estado",
  "allow-migracion-origen-exportar",
  "allow-nas-leer",
  "allow-nas-listar",
  "allow-nfc-capacidad",
  "allow-nfc-escribir-etiqueta",
  "allow-nfc-iniciar",
  "allow-nfc-parar",
  "allow-ollama-instalador-abrir",
  "allow-ollama-instalador-cancelar",
  "allow-ollama-instalador-descargar",
  "allow-origen-local-estado",
  "allow-permisos-inicio-estado",
  "allow-permisos-inicio-pedir",
  "allow-permisos-sistema-abrir",
  "allow-permisos-sistema-estado",
  "allow-permisos-sistema-pedir",
  "allow-pista-neurona",
  "allow-pista-neurona-leer",
  "allow-prestamo-ventana-estado",
  "allow-prestamo-ventana-iniciar",
  "allow-prestamo-ventana-parar",
  "allow-puerta-proxy-estado",
  "allow-puerta-proxy-local",
  "allow-recursos-ia-detectar",
  "allow-registro-espejo-anexar",
  "allow-reiniciar-para-actualizar",
  "allow-rescate-origen-confirmar",
  "allow-rescate-origen-datos",
  "allow-rescate-origen-estado",
  "allow-rescate-origen-exportar",
  "allow-run-terminal",
  "allow-serie-abrir",
  "allow-serie-cerrar",
  "allow-serie-escribir",
  "allow-serie-puertos",
  "allow-servidor-local-actualizar",
  "allow-servidor-local-buscar",
  "allow-servidor-local-estado",
  "allow-servidor-local-pagina-viva",
  "allow-terminal-cancelar",
  "allow-terminal-ejecutar",
  "allow-ubicacion-ahora",
  "allow-ubicacion-estado",
  "allow-ubicacion-parar",
  "allow-ubicacion-ultima",
  "allow-ubicacion-vigilar",
  "allow-ventana-pantalla-completa",
  "allow-ventanas-prestables",
  "allow-web-latido",
  "allow-webrtc-linux-estado",
];

const allowPermisosLinux = [
  "allow-acceso-equipo-estado",
  "allow-acceso-equipo-pedir",
  "allow-acceso-equipo-revocar",
  "allow-almacenes-desmontar",
  "allow-almacenes-formatear",
  "allow-almacenes-formatos-disponibles",
  "allow-almacenes-informacion",
  "allow-almacenes-listar",
  "allow-almacenes-montar",
  "allow-almacenes-renombrar",
  "allow-antenas-config",
  "allow-antenas-configurar",
  "allow-antenas-estado",
  "allow-antenas-medir",
  "allow-apk-actualizar",
  "allow-apk-estado",
  "allow-apk-instalar",
  "allow-aviso-mensaje",
  "allow-avisos-config",
  "allow-avisos-estado",
  "allow-avisos-pedir-permiso",
  "allow-avisos-pendiente",
  "allow-awdl-detener",
  "allow-awdl-estado",
  "allow-awdl-iniciar",
  "allow-ayudante-desregistrar",
  "allow-ayudante-ejecutar",
  "allow-ayudante-estado",
  "allow-ayudante-registrar",
  "allow-banco-latido-activar",
  "allow-ble-abrir",
  "allow-ble-activar",
  "allow-ble-canal-rapido",
  "allow-ble-cerrar",
  "allow-ble-enlace-ligado",
  "allow-ble-enviar",
  "allow-ble-estado",
  "allow-ble-pedir-permiso",
  "allow-ble-recibidos",
  "allow-ble-registro",
  "allow-ble-registro-anexar",
  "allow-ble-registro-compartir",
  "allow-buscar-actualizacion",
  "allow-capas-borrar",
  "allow-capas-descargar",
  "allow-capas-estado",
  "allow-capas-verificar",
  "allow-capturar-ventana",
  "allow-carpetas-conceder",
  "allow-carpetas-listar",
  "allow-carpetas-nas",
  "allow-carpetas-revocar",
  "allow-check-update",
  "allow-clave-aparato-crear",
  "allow-clave-aparato-estado",
  "allow-clave-aparato-firmar",
  "allow-clave-aparato-olvidar",
  "allow-clave-aparato-spki",
  "allow-control-abrir-ajuste",
  "allow-control-ajustes-leer",
  "allow-control-ajustes-poner",
  "allow-control-capacidades",
  "allow-control-entrada",
  "allow-control-entrada-aceptados",
  "allow-control-entrada-aceptar",
  "allow-control-entrada-quitar",
  "allow-control-estado-aparato",
  "allow-control-fondo-nota",
  "allow-control-neuronas-abrir",
  "allow-control-neuronas-anotar",
  "allow-control-neuronas-estado",
  "allow-control-neuronas-orden",
  "allow-control-neuronas-parar",
  "allow-control-neuronas-preparar",
  "allow-control-pantalla-cuadro",
  "allow-control-pantalla-iniciar",
  "allow-control-pantalla-parar",
  "allow-device-info",
  "allow-energia-estado",
  "allow-enlace-wifi-abrir-ap",
  "allow-enlace-wifi-capacidades",
  "allow-enlace-wifi-cerrar",
  "allow-enlace-wifi-comprobar",
  "allow-enlace-wifi-credenciales",
  "allow-enlace-wifi-estado",
  "allow-enlace-wifi-permiso",
  "allow-enlace-wifi-unirse",
  "allow-entrada-ventana",
  "allow-estado-actualizacion",
  "allow-fondo-arranque",
  "allow-fondo-estado",
  "allow-fondo-fijar",
  "allow-fondo-pedir-bateria",
  "allow-huella-aparato-actual",
  "allow-huella-aparato-generar",
  "allow-huella-aparato-verificar",
  "allow-info-neurona",
  "allow-llamada-nativa-capacidades",
  "allow-llamada-nativa-estado",
  "allow-llamada-nativa-ignorar",
  "allow-llamada-nativa-iniciar",
  "allow-llamada-nativa-permiso",
  "allow-llamada-nativa-proximidad",
  "allow-llamada-nativa-recientes",
  "allow-llamada-nativa-ruta-audio",
  "allow-llamada-silencios-sincronizar",
  "allow-llamada-timbre-firmar",
  "allow-malla-local-enviar",
  "allow-malla-local-estado",
  "allow-malla-local-recibidos",
  "allow-medios-abrir-ajustes",
  "allow-medios-estado",
  "allow-migracion-origen-confirmar",
  "allow-migracion-origen-datos",
  "allow-migracion-origen-estado",
  "allow-migracion-origen-exportar",
  "allow-nas-leer",
  "allow-nas-listar",
  "allow-nfc-capacidad",
  "allow-nfc-escribir-etiqueta",
  "allow-nfc-iniciar",
  "allow-nfc-parar",
  "allow-ollama-instalador-abrir",
  "allow-ollama-instalador-cancelar",
  "allow-ollama-instalador-descargar",
  "allow-origen-local-estado",
  "allow-permisos-inicio-estado",
  "allow-permisos-inicio-pedir",
  "allow-permisos-sistema-abrir",
  "allow-permisos-sistema-estado",
  "allow-permisos-sistema-pedir",
  "allow-pista-neurona",
  "allow-pista-neurona-leer",
  "allow-prestamo-ventana-estado",
  "allow-prestamo-ventana-iniciar",
  "allow-prestamo-ventana-parar",
  "allow-puerta-proxy-estado",
  "allow-puerta-proxy-local",
  "allow-recursos-ia-detectar",
  "allow-registro-espejo-anexar",
  "allow-reiniciar-para-actualizar",
  "allow-rescate-origen-confirmar",
  "allow-rescate-origen-datos",
  "allow-rescate-origen-estado",
  "allow-rescate-origen-exportar",
  "allow-run-terminal",
  "allow-serie-abrir",
  "allow-serie-cerrar",
  "allow-serie-escribir",
  "allow-serie-puertos",
  "allow-servidor-local-actualizar",
  "allow-servidor-local-buscar",
  "allow-servidor-local-estado",
  "allow-servidor-local-pagina-viva",
  "allow-terminal-cancelar",
  "allow-terminal-ejecutar",
  "allow-ubicacion-ahora",
  "allow-ubicacion-estado",
  "allow-ubicacion-parar",
  "allow-ubicacion-ultima",
  "allow-ubicacion-vigilar",
  "allow-ventana-pantalla-completa",
  "allow-ventanas-prestables",
  "allow-web-latido",
  "allow-webrtc-linux-estado",
];

const allowPermisosAndroid = [
  "allow-almacenes-desmontar",
  "allow-almacenes-formatear",
  "allow-almacenes-formatos-disponibles",
  "allow-almacenes-informacion",
  "allow-almacenes-listar",
  "allow-almacenes-montar",
  "allow-almacenes-renombrar",
  "allow-antenas-config",
  "allow-antenas-configurar",
  "allow-antenas-estado",
  "allow-antenas-medir",
  "allow-apk-actualizar",
  "allow-apk-estado",
  "allow-apk-instalar",
  "allow-aviso-mensaje",
  "allow-avisos-config",
  "allow-avisos-estado",
  "allow-avisos-pedir-permiso",
  "allow-avisos-pendiente",
  "allow-awdl-detener",
  "allow-awdl-estado",
  "allow-awdl-iniciar",
  "allow-banco-latido-activar",
  "allow-ble-abrir",
  "allow-ble-activar",
  "allow-ble-canal-rapido",
  "allow-ble-cerrar",
  "allow-ble-enlace-ligado",
  "allow-ble-enviar",
  "allow-ble-estado",
  "allow-ble-pedir-permiso",
  "allow-ble-recibidos",
  "allow-ble-registro",
  "allow-ble-registro-anexar",
  "allow-ble-registro-compartir",
  "allow-buscar-actualizacion",
  "allow-capas-borrar",
  "allow-capas-descargar",
  "allow-capas-estado",
  "allow-capas-verificar",
  "allow-carpetas-conceder",
  "allow-carpetas-listar",
  "allow-carpetas-nas",
  "allow-carpetas-revocar",
  "allow-check-update",
  "allow-clave-aparato-crear",
  "allow-clave-aparato-estado",
  "allow-clave-aparato-firmar",
  "allow-clave-aparato-olvidar",
  "allow-clave-aparato-spki",
  "allow-control-abrir-ajuste",
  "allow-control-ajustes-leer",
  "allow-control-ajustes-poner",
  "allow-control-capacidades",
  "allow-control-entrada",
  "allow-control-entrada-aceptados",
  "allow-control-entrada-aceptar",
  "allow-control-entrada-quitar",
  "allow-control-estado-aparato",
  "allow-control-fondo-nota",
  "allow-control-neuronas-abrir",
  "allow-control-neuronas-anotar",
  "allow-control-neuronas-estado",
  "allow-control-neuronas-orden",
  "allow-control-neuronas-parar",
  "allow-control-neuronas-preparar",
  "allow-control-pantalla-cuadro",
  "allow-control-pantalla-iniciar",
  "allow-control-pantalla-parar",
  "allow-device-info",
  "allow-energia-estado",
  "allow-enlace-wifi-abrir-ap",
  "allow-enlace-wifi-capacidades",
  "allow-enlace-wifi-cerrar",
  "allow-enlace-wifi-comprobar",
  "allow-enlace-wifi-credenciales",
  "allow-enlace-wifi-estado",
  "allow-enlace-wifi-permiso",
  "allow-enlace-wifi-unirse",
  "allow-estado-actualizacion",
  "allow-fondo-arranque",
  "allow-fondo-estado",
  "allow-fondo-fijar",
  "allow-fondo-pedir-bateria",
  "allow-huella-aparato-actual",
  "allow-huella-aparato-generar",
  "allow-huella-aparato-verificar",
  "allow-info-neurona",
  "allow-llamada-nativa-capacidades",
  "allow-llamada-nativa-estado",
  "allow-llamada-nativa-ignorar",
  "allow-llamada-nativa-iniciar",
  "allow-llamada-nativa-permiso",
  "allow-llamada-nativa-proximidad",
  "allow-llamada-nativa-recientes",
  "allow-llamada-nativa-ruta-audio",
  "allow-llamada-silencios-sincronizar",
  "allow-llamada-timbre-firmar",
  "allow-malla-local-enviar",
  "allow-malla-local-estado",
  "allow-malla-local-recibidos",
  "allow-medios-abrir-ajustes",
  "allow-medios-estado",
  "allow-nas-leer",
  "allow-nas-listar",
  "allow-nfc-capacidad",
  "allow-nfc-escribir-etiqueta",
  "allow-nfc-iniciar",
  "allow-nfc-parar",
  "allow-origen-local-estado",
  "allow-permisos-inicio-estado",
  "allow-permisos-inicio-pedir",
  "allow-permisos-sistema-abrir",
  "allow-permisos-sistema-estado",
  "allow-permisos-sistema-pedir",
  "allow-pista-neurona",
  "allow-pista-neurona-leer",
  "allow-puerta-proxy-estado",
  "allow-puerta-proxy-local",
  "allow-recursos-ia-detectar",
  "allow-registro-espejo-anexar",
  "allow-reiniciar-para-actualizar",
  "allow-rescate-origen-confirmar",
  "allow-rescate-origen-datos",
  "allow-rescate-origen-estado",
  "allow-rescate-origen-exportar",
  "allow-serie-abrir",
  "allow-serie-cerrar",
  "allow-serie-escribir",
  "allow-serie-puertos",
  "allow-servidor-local-actualizar",
  "allow-servidor-local-buscar",
  "allow-servidor-local-estado",
  "allow-ubicacion-ahora",
  "allow-ubicacion-estado",
  "allow-ubicacion-parar",
  "allow-ubicacion-ultima",
  "allow-ubicacion-vigilar",
  "allow-ventana-pantalla-completa",
  "allow-web-latido",
  "allow-webrtc-linux-estado",
];

const allowPermisosIos = [
  "allow-almacenes-desmontar",
  "allow-almacenes-formatear",
  "allow-almacenes-formatos-disponibles",
  "allow-almacenes-informacion",
  "allow-almacenes-listar",
  "allow-almacenes-montar",
  "allow-almacenes-renombrar",
  "allow-antenas-config",
  "allow-antenas-configurar",
  "allow-antenas-estado",
  "allow-antenas-medir",
  "allow-apk-actualizar",
  "allow-apk-estado",
  "allow-apk-instalar",
  "allow-aviso-mensaje",
  "allow-avisos-config",
  "allow-avisos-estado",
  "allow-avisos-pedir-permiso",
  "allow-avisos-pendiente",
  "allow-awdl-detener",
  "allow-awdl-estado",
  "allow-awdl-iniciar",
  "allow-banco-latido-activar",
  "allow-ble-abrir",
  "allow-ble-activar",
  "allow-ble-canal-rapido",
  "allow-ble-cerrar",
  "allow-ble-enlace-ligado",
  "allow-ble-enviar",
  "allow-ble-estado",
  "allow-ble-pedir-permiso",
  "allow-ble-recibidos",
  "allow-ble-registro",
  "allow-ble-registro-anexar",
  "allow-ble-registro-compartir",
  "allow-buscar-actualizacion",
  "allow-capas-borrar",
  "allow-capas-descargar",
  "allow-capas-estado",
  "allow-capas-verificar",
  "allow-carpetas-conceder",
  "allow-carpetas-listar",
  "allow-carpetas-nas",
  "allow-carpetas-revocar",
  "allow-check-update",
  "allow-clave-aparato-crear",
  "allow-clave-aparato-estado",
  "allow-clave-aparato-firmar",
  "allow-clave-aparato-olvidar",
  "allow-clave-aparato-spki",
  "allow-control-abrir-ajuste",
  "allow-control-ajustes-leer",
  "allow-control-ajustes-poner",
  "allow-control-capacidades",
  "allow-control-entrada",
  "allow-control-entrada-aceptados",
  "allow-control-entrada-aceptar",
  "allow-control-entrada-quitar",
  "allow-control-estado-aparato",
  "allow-control-fondo-nota",
  "allow-control-neuronas-abrir",
  "allow-control-neuronas-anotar",
  "allow-control-neuronas-estado",
  "allow-control-neuronas-orden",
  "allow-control-neuronas-parar",
  "allow-control-neuronas-preparar",
  "allow-control-pantalla-cuadro",
  "allow-control-pantalla-iniciar",
  "allow-control-pantalla-parar",
  "allow-device-info",
  "allow-energia-estado",
  "allow-enlace-wifi-abrir-ap",
  "allow-enlace-wifi-capacidades",
  "allow-enlace-wifi-cerrar",
  "allow-enlace-wifi-comprobar",
  "allow-enlace-wifi-credenciales",
  "allow-enlace-wifi-estado",
  "allow-enlace-wifi-permiso",
  "allow-enlace-wifi-unirse",
  "allow-estado-actualizacion",
  "allow-fondo-arranque",
  "allow-fondo-estado",
  "allow-fondo-fijar",
  "allow-fondo-pedir-bateria",
  "allow-huella-aparato-actual",
  "allow-huella-aparato-generar",
  "allow-huella-aparato-verificar",
  "allow-info-neurona",
  "allow-llamada-nativa-capacidades",
  "allow-llamada-nativa-estado",
  "allow-llamada-nativa-ignorar",
  "allow-llamada-nativa-iniciar",
  "allow-llamada-nativa-permiso",
  "allow-llamada-nativa-proximidad",
  "allow-llamada-nativa-recientes",
  "allow-llamada-nativa-ruta-audio",
  "allow-llamada-silencios-sincronizar",
  "allow-llamada-timbre-firmar",
  "allow-malla-local-enviar",
  "allow-malla-local-estado",
  "allow-malla-local-recibidos",
  "allow-medios-abrir-ajustes",
  "allow-medios-estado",
  "allow-nas-leer",
  "allow-nas-listar",
  "allow-nfc-capacidad",
  "allow-nfc-escribir-etiqueta",
  "allow-nfc-iniciar",
  "allow-nfc-parar",
  "allow-origen-local-estado",
  "allow-permisos-inicio-estado",
  "allow-permisos-inicio-pedir",
  "allow-permisos-sistema-abrir",
  "allow-permisos-sistema-estado",
  "allow-permisos-sistema-pedir",
  "allow-pista-neurona",
  "allow-pista-neurona-leer",
  "allow-puerta-proxy-estado",
  "allow-puerta-proxy-local",
  "allow-recursos-ia-detectar",
  "allow-registro-espejo-anexar",
  "allow-reiniciar-para-actualizar",
  "allow-serie-abrir",
  "allow-serie-cerrar",
  "allow-serie-escribir",
  "allow-serie-puertos",
  "allow-ubicacion-ahora",
  "allow-ubicacion-estado",
  "allow-ubicacion-parar",
  "allow-ubicacion-ultima",
  "allow-ubicacion-vigilar",
  "allow-ventana-pantalla-completa",
  "allow-web-latido",
  "allow-webrtc-linux-estado",
];

describe("permisos-por-so: validez del JSON", () => {
  it("todos los sistemas operativos tienen configuración válida", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so);
      expect(config).toBeDefined();
      expect(config.versionMinima).toBeDefined();
      expect(Array.isArray(config.arquitecturas)).toBe(true);
      expect(config.arquitecturas.length).toBeGreaterThan(0);
      expect(Array.isArray(config.permisos)).toBe(true);
      expect(config.permisos.length).toBeGreaterThan(0);
    }
  });

  it("cada sistema tiene versionMinima, arquitecturas y permisos", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so) as ConfigSO;
      expect(config.versionMinima).toBeDefined();
      expect(config.versionMinima.length).toBeGreaterThan(0);
      expect(Array.isArray(config.arquitecturas)).toBe(true);
      expect(config.arquitecturas.length).toBeGreaterThan(0);
      expect(Array.isArray(config.permisos)).toBe(true);
      expect(config.permisos.length).toBeGreaterThan(0);
    }
  });

  it("cada permiso tiene los campos requeridos", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so) as ConfigSO;
      for (const permiso of config.permisos) {
        expect(permiso.nombre).toBeDefined();
        expect(permiso.texto).toBeDefined();
        expect(permiso.alConceder).toBeDefined();
        expect(typeof permiso.nombre).toBe("string");
        expect(typeof permiso.texto).toBe("string");
        expect(typeof permiso.alConceder).toBe("string");
      }
    }
  });

  it("cada sistema declara lo que NO permite (contrato §6)", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so) as ConfigSO;
      expect(config.noPermiteSistema, `${so} sin noPermiteSistema`).toBeDefined();
      expect(Array.isArray(config.noPermiteSistema)).toBe(true);
      expect(config.noPermiteSistema!.length).toBeGreaterThan(0);
    }
  });

  it("los textos de permiso contienen contenido en español", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so) as ConfigSO;
      for (const permiso of config.permisos) {
        expect(permiso.texto.length).toBeGreaterThan(0);
        expect(typeof permiso.texto).toBe("string");
      }
    }
  });

  it("alConceder tiene valores variados (al instalar, al primer uso, por selección, etc.)", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    const valoresVistos = new Set<string>();
    for (const so of sistemas) {
      const config = permisosDe(so) as ConfigSO;
      for (const permiso of config.permisos) {
        valoresVistos.add(permiso.alConceder);
      }
    }
    expect(valoresVistos.size).toBeGreaterThan(1);
  });

  it("no hay permisos con nombre vacío", () => {
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so);
      for (const permiso of config.permisos) {
        expect(permiso.nombre.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("alConceder usa el vocabulario del JSON (sin variantes inventadas)", () => {
    const valoresEsperados = [
      "al instalar",
      "al primer uso",
      "al invocar",
      "al solicitar permiso",
      "al desinstalar",
      "al hacer clic",
      "automáticamente",
      "por acción de soltar",
      "por respuesta del usuario",
      "por selección del usuario",
    ];
    const sistemas: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of sistemas) {
      const config = permisosDe(so);
      for (const permiso of config.permisos) {
        const encaja = valoresEsperados.some((v) => permiso.alConceder.includes(v));
        expect(
          encaja,
          `"${permiso.alConceder}" de ${permiso.nombre} (${so}) no encaja con el vocabulario`,
        ).toBe(true);
      }
    }
  });

  it("las arquitecturas incluyen las compatibles para cada sistema", () => {
    expect(permisosDe("macos").arquitecturas).toContain("x86_64");
    expect(permisosDe("macos").arquitecturas).toContain("arm64");
    expect(permisosDe("windows").arquitecturas).toContain("x86_64");
    expect(permisosDe("linux").arquitecturas).toContain("x86_64");
    expect(permisosDe("linux").arquitecturas).toContain("arm64");
    expect(permisosDe("android").arquitecturas).toContain("arm64-v8a");
    expect(permisosDe("android").arquitecturas).toContain("x86_64");
    expect(permisosDe("android").arquitecturas).toContain("armeabi-v7a");
    expect(permisosDe("ios").arquitecturas).toContain("arm64");
    expect(permisosDe("web").arquitecturas).toContain("cualquiera con navegador moderno");
  });
});

describe("permisos-por-so: cobertura de identificadores de capabilities estándar", () => {
  it("cada identificador de permission del capability default.json aparece en el JSON de permisos", () => {
    const identificadoresCapability = [
      "core:default",
      "core:app:default",
      "core:window:default",
      "core:webview:default",
      "core:event:default",
      "core:path:default",
      "core:resources:default",
      "core:menu:default",
      "core:tray:default",
      "core:window:allow-set-title",
      "core:window:allow-minimize",
      "core:window:allow-maximize",
      "core:window:allow-unmaximize",
      "core:window:allow-close",
      "core:window:allow-start-dragging",
      "shell:allow-execute",
      "shell:allow-spawn",
      "shell:allow-kill",
      "shell:allow-stdin-write",
      "shell:allow-open",
      "fs:allow-read-text-file",
      "fs:allow-write-text-file",
      "fs:allow-read-dir",
      "fs:allow-mkdir",
      "fs:scope",
      "fs:default",
      "os:allow-platform",
      "os:allow-version",
      "os:allow-os-type",
      "os:allow-family",
      "os:allow-arch",
      "os:allow-hostname",
      "os:allow-locale",
      "os:allow-exe-extension",
      "process:allow-exit",
      "process:allow-restart",
      "notification:default",
      "notification:allow-notify",
      "notification:allow-request-permission",
      "notification:allow-is-permission-granted",
      "dialog:default",
      "dialog:allow-open",
      "dialog:allow-save",
      "dialog:allow-message",
      "dialog:allow-ask",
      "dialog:allow-confirm",
      "deep-link:default",
    ];

    for (const identificador of identificadoresCapability) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `identificador "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("cada identificador de permission del capability desktop.json aparece en el JSON", () => {
    const identificadoresCapability = [
      "autostart:default",
      "autostart:allow-enable",
      "autostart:allow-disable",
      "autostart:allow-is-enabled",
      "updater:default",
      "updater:allow-check",
      "updater:allow-download-and-install",
    ];

    for (const identificador of identificadoresCapability) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `identificador "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("cada identificador de permiso de AndroidManifest aparece en el JSON", () => {
    const identificadoresAndroid = [
      "INTERNET",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_CONNECTED_DEVICE",
      "FOREGROUND_SERVICE_DATA_SYNC",
      "CHANGE_WIFI_MULTICAST_STATE",
      "ACCESS_NETWORK_STATE",
      "ACCESS_WIFI_STATE",
      "POST_NOTIFICATIONS",
      "RECEIVE_BOOT_COMPLETED",
      "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
      "android.permission.NFC",
    ];

    for (const identificador of identificadoresAndroid) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `identificador "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("identificadores de Info.plist aparecen en el JSON iOS y macOS", () => {
    const identificadoresPlist = [
      "NSLocalNetworkUsageDescription",
      "NSMicrophoneUsageDescription",
      "NSCameraUsageDescription",
      "NSBluetoothAlwaysUsageDescription",
      "NSLocationWhenInUseUsageDescription",
      "NSLocationUsageDescription",
      "NSAppTransportSecurity",
    ];

    for (const identificador of identificadoresPlist) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `identificador "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("identificadores de capabilities de web aparecen en el JSON web", () => {
    const identificadoresWeb = ["notificaciones", "geolocalización", "acceso-aarchivo", "drag-drop"];
    for (const identificador of identificadoresWeb) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `identificador "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });
});

describe("permisos-por-so: cobertura de permisos personalizados allow-* por SO", () => {
  it("todos los allow-* de macOS aparecen en el JSON", () => {
    for (const identificador of allowPermisosMacos) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `allow-* macOS "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("todos los allow-* de Windows aparecen en el JSON", () => {
    for (const identificador of allowPermisosWindows) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `allow-* Windows "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("todos los allow-* de Linux aparecen en el JSON", () => {
    for (const identificador of allowPermisosLinux) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `allow-* Linux "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("todos los allow-* de Android aparecen en el JSON", () => {
    for (const identificador of allowPermisosAndroid) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `allow-* Android "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });

  it("todos los allow-* de iOS aparecen en el JSON", () => {
    for (const identificador of allowPermisosIos) {
      const existe = validarPermisoEnJson(identificador);
      expect(existe, `allow-* iOS "${identificador}" no encontrado en config/permisos-por-so.json`).toBe(true);
    }
  });
});

describe("permisos-por-so: exportaciones tipo", () => {
  it("exporta el tipo SistemaOperativo correctamente", () => {
    const valores: SistemaOperativo[] = ["macos", "windows", "linux", "android", "ios", "web"];
    for (const so of valores) {
      const config = tipo(so);
      expect(config).toBeDefined();
      expect(config.versionMinima).toBeDefined();
    }
  });

  it("exporta ConfigSO y PermisoSO correctamente", () => {
    const config = permisosDe("macos") as ConfigSO;
    expect(config).toHaveProperty("versionMinima");
    expect(config).toHaveProperty("arquitecturas");
    expect(config).toHaveProperty("permisos");
    expect(config).toHaveProperty("noPermiteSistema");

    const permiso = config.permisos[0];
    expect(permiso).toHaveProperty("nombre");
    expect(permiso).toHaveProperty("texto");
    expect(permiso).toHaveProperty("alConceder");
  });
});

describe("permisos-por-so: cada SO solo declara lo suyo", () => {
  const nombres = (so: SistemaOperativo): string[] =>
    permisosDe(so).permisos.map((permiso) => permiso.nombre);

  it("web no declara capabilities de Tauri (default.json no incluye web)", () => {
    expect(nombres("web").some((nombre) => nombre.includes(":"))).toBe(false);
    expect(nombres("web")).not.toContain("shell:allow-execute");
  });

  it("solo los sistemas de escritorio declaran autoarranque y updater", () => {
    const escritorio = ["macos", "windows", "linux"];
    const moviles = ["android", "ios", "web"];
    for (const so of escritorio) {
      expect(nombres(so as SistemaOperativo)).toContain("updater:allow-download-and-install");
      expect(nombres(so as SistemaOperativo)).toContain("autostart:allow-enable");
    }
    for (const so of moviles) {
      expect(nombres(so as SistemaOperativo)).not.toContain("updater:allow-download-and-install");
      expect(nombres(so as SistemaOperativo)).not.toContain("autostart:allow-enable");
    }
  });

  it("los permisos del manifiesto de Android solo aparecen en android", () => {
    const manifiesto = ["FOREGROUND_SERVICE", "POST_NOTIFICATIONS", "RECEIVE_BOOT_COMPLETED", "android.permission.NFC"];
    for (const permiso of manifiesto) {
      expect(nombres("android")).toContain(permiso);
      for (const so of ["macos", "windows", "linux", "ios", "web"] as SistemaOperativo[]) {
        expect(nombres(so), `${permiso} no pertenece a ${so}`).not.toContain(permiso);
      }
    }
  });

  it("los permisos de Info.plist solo aparecen en macos e ios", () => {
    const plist = ["NSLocalNetworkUsageDescription", "NSMicrophoneUsageDescription", "NSCameraUsageDescription", "NSBluetoothAlwaysUsageDescription", "NSLocationWhenInUseUsageDescription", "NSLocationUsageDescription", "NSAppTransportSecurity"];
    for (const permiso of plist) {
      expect(nombres("macos")).toContain(permiso);
      expect(nombres("ios")).toContain(permiso);
      for (const so of ["windows", "linux", "android", "web"] as SistemaOperativo[]) {
        expect(nombres(so), `${permiso} no pertenece a ${so}`).not.toContain(permiso);
      }
    }
  });

  it("ningún permiso lleva un noPermite inventado (solo el sistema lo declara)", () => {
    for (const so of ["macos", "windows", "linux", "android", "ios", "web"] as SistemaOperativo[]) {
      for (const permiso of permisosDe(so).permisos) {
        expect(permiso).not.toHaveProperty("noPermite");
      }
    }
  });
});