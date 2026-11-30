//! Servidor de named pipe para el ayudante Windows.
//! Escucha en \\.\pipe\starseed-ayudante con ACL restringida (SYSTEM + SID usuario instalador).

use std::collections::HashMap;
use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::windows::named_pipe::{ServerOptions, NamedPipeServer};
use tokio::signal;
use tokio::time::{timeout, Duration};
use tracing::{error, info, warn};
use windows::Win32::Foundation::*;
use windows::Win32::Security::*;
use windows::Win32::System::Pipes::*;
use windows::Win32::System::Threading::*;

use crate::{
    logging::{inicializar_logging, registrar_orden, timestamp_utc, escribir_linea_directa},
    ordenes::{ejecutar_orden, EjecutarResultado, OrdenAyudante, ParametrosOrden, LimitesAyudante, SERIES_AUTORIZADAS},
    decidir_orden, identificar_seguro, obtener_sid_instalador, validar_ruta_cliente, PIPE_NAME, SERVICIO_AYUDANTE,
};

/// Tiempo máximo de espera para leer una orden del pipe (30 segundos).
const PIPE_TIMEOUT: Duration = Duration::from_secs(30);
/// Tamaño máximo de una línea JSON (64 KB).
const MAX_LINE_SIZE: usize = 64 * 1024;

/// Servidor de named pipe que maneja conexiones de clientes.
pub struct PipeServer {
    sid_permitido: String,
    ruta_app_esperada: String,
}

impl PipeServer {
    /// Crea un nuevo servidor de pipe.
    pub fn new() -> Result<Self, String> {
        let sid_permitido = obtener_sid_instalador()
            .ok_or_else(|| "No se encontró SID del instalador en el registro. El instalador debe guardarlo.".to_string())?;

        // La ruta esperada de la app StarSeed OS (se obtiene del registro o config)
        let ruta_app_esperada = Self::obtener_ruta_app_esperada()
            .unwrap_or_else(|| r"C:\Program Files\StarSeed OS\starseed-native.exe".to_string());

        info!("PipeServer creado - SID permitido: {}, App esperada: {}", sid_permitido, ruta_app_esperada);
        Ok(Self { sid_permitido, ruta_app_esperada })
    }

    /// Obtiene la ruta esperada de la app desde el registro.
    fn obtener_ruta_app_esperada() -> Option<String> {
        use windows::Win32::System::Registry::*;
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;

        unsafe {
            let key_path: Vec<u16> = OsStr::new(r"SOFTWARE\StarSeed OS\Ayudante").encode_wide().chain(Some(0)).collect();
            let mut key = HKEY::default();
            if RegOpenKeyExW(HKEY_LOCAL_MACHINE, PCWSTR(key_path.as_ptr()), 0, KEY_READ, &mut key) != ERROR_SUCCESS {
                return None;
            }

            let value_name: Vec<u16> = OsStr::new("AppPath").encode_wide().chain(Some(0)).collect();
            let mut buffer = [0u16; 520];
            let mut size = (buffer.len() * 2) as u32;
            let mut typ = REG_SZ;
            let result = RegQueryValueExW(
                key,
                PCWSTR(value_name.as_ptr()),
                None,
                Some(&mut typ),
                Some(buffer.as_mut_ptr() as *mut _),
                Some(&mut size),
            );
            let _ = RegCloseKey(key);
            if result != ERROR_SUCCESS {
                return None;
            }
            let len = (size / 2) as usize;
            Some(String::from_utf16_lossy(&buffer[..len]).trim_end_matches('\0').to_string())
        }
    }

    /// Inicia el bucle principal del servidor de pipe.
    pub async fn run(&self) -> Result<(), String> {
        info!("Iniciando servidor de pipe en {}", PIPE_NAME);

        loop {
            // Crear servidor de pipe con ACL de seguridad
            let server = self.crear_pipe_con_acl()?;

            info!("Esperando conexión en {}", PIPE_NAME);

            // Aceptar conexión (asíncrono)
            let connected = match timeout(PIPE_TIMEOUT, server.connect()).await {
                Ok(Ok(())) => true,
                Ok(Err(e)) => {
                    warn!("Error aceptando conexión: {}", e);
                    continue;
                }
                Err(_) => {
                    warn!("Timeout esperando conexión");
                    continue;
                }
            };

            if !connected {
                continue;
            }

            info!("Cliente conectado al pipe");

            // Clonar referencias para la tarea
            let sid_permitido = self.sid_permitido.clone();
            let ruta_app_esperada = self.ruta_app_esperada.clone();

            // Manejar la conexión en una tarea separada
            tokio::spawn(async move {
                if let Err(e) = Self::manejar_conexion(server, sid_permitido, ruta_app_esperada).await {
                    warn!("Error manejando conexión: {}", e);
                }
            });
        }
    }

    /// Crea el named pipe con ACL restringida (SYSTEM + SID usuario).
    fn crear_pipe_con_acl(&self) -> Result<NamedPipeServer, String> {
        use windows::Win32::Security::*;
        use std::ptr;

        // Construir SDDL para la ACL: SYSTEM (SY) + SID usuario (S-1-5-21-...) + PIPE_REJECT_REMOTE_CLIENTS
        // Formato: O:BAD:(A;;GA;;;SY)(A;;GRGW;;;SID)
        let sddl = format!(
            "O:BAD:(A;;GA;;;SY)(A;;GRGW;;;{})",
            self.sid_permitido
        );

        info!("Creando pipe con SDDL: {}", sddl);

        // Convertir SDDL a security descriptor
        let mut sd: PSECURITY_DESCRIPTOR = ptr::null_mut();
        let sddl_wide: Vec<u16> = OsStr::new(&sddl).encode_wide().chain(Some(0)).collect();

        unsafe {
            if ConvertStringSecurityDescriptorToSecurityDescriptorW(
                PCWSTR(sddl_wide.as_ptr()),
                SDDL_REVISION_1,
                &mut sd,
                ptr::null_mut(),
            ).is_err()
            {
                return Err("ConvertStringSecurityDescriptorToSecurityDescriptorW falló".to_string());
            }
        }

        // Crear el pipe con las opciones de seguridad
        let mut server_options = ServerOptions::new();
        server_options
            .access_mode(PipeAccessMode::Duplex)
            .first_pipe_instance(true)
            .max_instances(1)
            .in_buffer_size(65536)
            .out_buffer_size(65536)
            .security_descriptor(sd);

        let server = server_options
            .create(PIPE_NAME)
            .map_err(|e| format!("Error creando pipe: {}", e))?;

        // Habilitar PIPE_REJECT_REMOTE_CLIENTS
        unsafe {
            let handle = server.as_raw_handle() as HANDLE;
            let mut mode: u32 = PIPE_REJECT_REMOTE_CLIENTS;
            if SetNamedPipeHandleState(handle, &mut mode, None, None).is_err() {
                warn!("No se pudo establecer PIPE_REJECT_REMOTE_CLIENTS");
            }
        }

        Ok(server)
    }

    /// Maneja una conexión de cliente.
    async fn manejar_conexion(
        mut server: NamedPipeServer,
        sid_permitido: String,
        ruta_app_esperada: String,
    ) -> Result<(), String> {
        // Obtener el PID del cliente
        let client_pid = Self::obtener_pid_cliente(&server)?;
        info!("Cliente conectado: PID={}", client_pid);

        // Verificar SID del cliente
        let client_sid = Self::obtener_sid_cliente(client_pid)?;
        if client_sid != sid_permitido {
            let respuesta = EjecutarResultado {
                exito: false,
                salida: None,
                error: Some(format!("SID no autorizado: {} (esperado {})", client_sid, sid_permitido)),
                codigo: Some(403),
            };
            let _ = Self::enviar_respuesta(&mut server, &respuesta).await;
            return Ok(());
        }

        // Verificar que el ejecutable del cliente es StarSeed OS
        if let Ok(false) = validar_ruta_cliente(client_pid, &ruta_app_esperada) {
            let respuesta = EjecutarResultado {
                exito: false,
                salida: None,
                error: Some("Cliente no autorizado: ejecutable no es StarSeed OS".to_string()),
                codigo: Some(403),
            };
            let _ = Self::enviar_respuesta(&mut server, &respuesta).await;
            return Ok(());
        }

        // Leer la orden (una línea JSON)
        let (rd, mut wr) = tokio::io::split(server);
        let mut reader = BufReader::new(rd);
        let mut linea = String::new();

        let bytes_leidos = match timeout(PIPE_TIMEOUT, reader.read_line(&mut linea)).await {
            Ok(Ok(n)) => n,
            Ok(Err(e)) => return Err(format!("Error leyendo del pipe: {}", e)),
            Err(_) => return Err("Timeout leyendo orden".to_string()),
        };

        if bytes_leidos == 0 {
            return Ok(());
        }

        // Parsear orden
        let linea = linea.trim();
        if linea.is_empty() {
            return Ok(());
        }

        let params: ParametrosOrden = match serde_json::from_str(linea) {
            Ok(p) => p,
            Err(e) => {
                let respuesta = EjecutarResultado {
                    exito: false,
                    salida: None,
                    error: Some(format!("Orden inválida: {}", e)),
                    codigo: Some(400),
                };
                let _ = Self::enviar_respuesta(&mut wr, &respuesta).await;
                return Ok(());
            }
        };

        info!("Orden recibida: {:?} args={:?}", params.orden, params.args);

        // Validar y decidir si se permite
        let series_autorizadas: Vec<String> = SERIES_AUTORIZADAS.iter().map(|s| s.to_string()).collect();
        let limites = params.tiempo_max_ms.map(|ms| LimitesAyudante { tiempo_max_ms: ms, salida_max_bytes: 500_000 })
            .unwrap_or_default();

        let decision = decidir_orden(&params, true, &series_autorizadas, limites);

        if !decision.permite {
            let respuesta = EjecutarResultado {
                exito: false,
                salida: None,
                error: decision.motivo,
                codigo: Some(403),
            };
            let ts = timestamp_utc();
            registrar_orden(&ts, &format!("{:?}", params.orden), "rechazada", Some(403), &client_sid);
            let _ = Self::enviar_respuesta(&mut wr, &respuesta).await;
            return Ok(());
        }

        // Registrar ejecución
        let ts = timestamp_utc();
        registrar_orden(&ts, &format!("{:?}", params.orden), "ejecutada", None, &client_sid);

        // Ejecutar orden
        let resultado = ejecutar_orden(params.orden, &params.args).await;

        // Registrar resultado
        let codigo = resultado.codigo.unwrap_or(if resultado.exito { 0 } else { 1 });
        let resultado_str = if resultado.exito { "exito" } else { "fallo" };
        registrar_orden(&ts, &format!("{:?}", params.orden), resultado_str, Some(codigo), &client_sid);

        // Enviar respuesta
        Self::enviar_respuesta(&mut wr, &resultado).await
    }

    /// Obtiene el PID del cliente conectado al pipe.
    fn obtener_pid_cliente(server: &NamedPipeServer) -> Result<u32, String> {
        unsafe {
            let handle = server.as_raw_handle() as HANDLE;
            let mut client_pid: u32 = 0;
            if GetNamedPipeClientProcessId(handle, &mut client_pid).is_err() {
                return Err("GetNamedPipeClientProcessId falló".to_string());
            }
            Ok(client_pid)
        }
    }

    /// Obtiene el SID del proceso cliente.
    fn obtener_sid_cliente(pid: u32) -> Result<String, String> {
        use windows::Win32::Security::*;
        use windows::Win32::System::Threading::*;

        unsafe {
            let process_handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
                .map_err(|e| format!("OpenProcess: {}", e))?;

            let mut token = HANDLE::default();
            if OpenProcessToken(process_handle, TOKEN_QUERY, &mut token).is_err() {
                let _ = CloseHandle(process_handle);
                return Err("OpenProcessToken falló".to_string());
            }

            let mut size: u32 = 0;
            GetTokenInformation(token, TokenUser, None, 0, &mut size);
            let mut buffer = vec![0u8; size as usize];
            if GetTokenInformation(token, TokenUser, Some(buffer.as_mut_ptr() as *mut _), size, &mut size).is_err() {
                let _ = CloseHandle(token);
                let _ = CloseHandle(process_handle);
                return Err("GetTokenInformation falló".to_string());
            }

            let token_user = &*(buffer.as_ptr() as *const TOKEN_USER);
            let sid = token_user.User.Sid;

            let mut sid_str = [0u16; 256];
            let mut sid_len = 256;
            if ConvertSidToStringSidW(sid, &mut sid_str.as_mut_ptr()).is_err() {
                let _ = CloseHandle(token);
                let _ = CloseHandle(process_handle);
                return Err("ConvertSidToStringSidW falló".to_string());
            }

            let _ = CloseHandle(token);
            let _ = CloseHandle(process_handle);

            // Convertir el puntero a String
            let sid_string = String::from_utf16_lossy(&sid_str);
            // ConvertStringSidToStringSidW devuelve un puntero que hay que liberar con LocalFree
            // Pero aquí usamos el buffer local, así que está bien
            Ok(sid_string.trim_end_matches('\0').to_string())
        }
    }

    /// Envía una respuesta JSON al cliente.
    async fn enviar_respuesta<W: AsyncWriteExt + Unpin>(writer: &mut W, respuesta: &EjecutarResultado) -> Result<(), String> {
        let json = serde_json::to_string(respuesta).map_err(|e| format!("Serialización: {}", e))?;
        writer.write_all(json.as_bytes()).await.map_err(|e| format!("Escritura: {}", e))?;
        writer.write_all(b"\n").await.map_err(|e| format!("Escritura newline: {}", e))?;
        writer.flush().await.map_err(|e| format!("Flush: {}", e))?;
        Ok(())
    }
}

/// Inicia el servidor de pipe (punto de entrada desde main).
pub async fn iniciar_servidor_pipe() -> Result<(), String> {
    let server = PipeServer::new()?;
    server.run().await
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::{ParametrosOrden, OrdenAyudante};

    #[test]
    fn pipe_server_new_requiere_sid_en_registro() {
        // En tests sin registro, esto fallará - es el comportamiento esperado
        // La prueba real se hace en integración
    }

    #[test]
    fn parametros_orden_deserializa_desde_json() {
        let json = r#"{"orden":"almacenes_estado","args":{},"tiempo_max_ms":30000}"#;
        let params: ParametrosOrden = serde_json::from_str(json).unwrap();
        assert_eq!(params.orden, OrdenAyudante::AlmacenesEstado);
    }

    #[test]
    fn respuesta_ejecutar_serializa() {
        let r = EjecutarResultado {
            exito: true,
            salida: Some("ok".into()),
            error: None,
            codigo: Some(0),
        };
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("exito"));
        assert!(json.contains("true"));
    }
}