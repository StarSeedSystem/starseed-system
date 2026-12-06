//! starseed-ayudante-macos · Binario principal del ayudante privilegiado para macOS.
//! Se ejecuta como LaunchDaemon (root), escucha en /var/run/starseed-ayudante.sock
//! con permisos 0600 y dueño root, valida UID/PID del cliente y ejecuta órdenes tipadas.

use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::UnixListener;
use std::path::Path;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixListener as TokioUnixListener;
use tokio::signal::unix::{signal, SignalKind};
use tracing::{error, info, warn};

mod ordenes;
mod servidor;
mod validacion;

use ordenes::{OrdenAyudante, ejecutar_orden};
use servidor::ServidorAyudante;
use validacion::{validar_cliente, validar_cliente_es_starseed, ErrorValidacion};

const SOCKET_PATH: &str = "/var/run/starseed-ayudante.sock";
/// Una orden es una línea JSON: más larga que esto no se lee.
const ORDEN_MAX_BYTES: u64 = 64 * 1024;

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Configurar logging a archivo
    let file_appender = tracing_appender::rolling::daily("/var/log", "starseed-ayudante.log");
    let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);

    tracing_subscriber::fmt()
        .with_writer(non_blocking)
        .with_env_filter("info")
        .with_ansi(false)
        .init();

    info!("Iniciando starseed-ayudante-macos");

    // Verificar que somos root
    if !es_root() {
        error!("El ayudante debe ejecutarse como root");
        return Err("El ayudante debe ejecutarse como root".into());
    }

    // Limpiar socket anterior si existe
    if Path::new(SOCKET_PATH).exists() {
        std::fs::remove_file(SOCKET_PATH)?;
        info!("Socket anterior eliminado: {}", SOCKET_PATH);
    }

    // Crear directorio del socket si no existe
    if let Some(parent) = Path::new(SOCKET_PATH).parent() {
        std::fs::create_dir_all(parent)?;
    }

    // Crear socket Unix
    let listener = UnixListener::bind(SOCKET_PATH)?;
    listener.set_nonblocking(true)?;
    let listener = TokioUnixListener::from_std(listener)?;

    // Establecer permisos 0600 y dueño root
    let mut perms = std::fs::metadata(SOCKET_PATH)?.permissions();
    perms.set_mode(0o600);
    std::fs::set_permissions(SOCKET_PATH, perms)?;

    // Cambiar dueño a root:root (el proceso ya es root, pero por seguridad)
    #[cfg(target_os = "macos")]
    {
        let _ = std::os::unix::fs::chown(SOCKET_PATH, Some(0), Some(0));
    }

    info!("Socket escuchando en {} con permisos 0600", SOCKET_PATH);

    let servidor = Arc::new(ServidorAyudante::new());

    // Manejar señales para apagado limpio
    let mut sigterm = signal(SignalKind::terminate())?;
    let mut sigint = signal(SignalKind::interrupt())?;

    let servidor_clone = servidor.clone();
    let socket_path = SOCKET_PATH.to_string();

    tokio::select! {
        _ = async {
            loop {
                match listener.accept().await {
                    Ok((stream, _addr)) => {
                        let servidor = servidor_clone.clone();
                        tokio::spawn(async move {
                            if let Err(e) = manejar_conexion(stream, servidor).await {
                                warn!("Error manejando conexión: {}", e);
                            }
                        });
                    }
                    Err(e) => {
                        error!("Error aceptando conexión: {}", e);
                    }
                }
            }
        } => {}
        _ = sigterm.recv() => {
            info!("Recibida señal SIGTERM, apagando...");
        }
        _ = sigint.recv() => {
            info!("Recibida señal SIGINT, apagando...");
        }
    }

    // Limpiar socket al salir
    let _ = std::fs::remove_file(&socket_path);
    info!("Ayudante detenido, socket limpiado");

    Ok(())
}

fn es_root() -> bool {
    #[cfg(target_os = "macos")]
    {
        unsafe { libc::geteuid() == 0 }
    }
    #[cfg(not(target_os = "macos"))]
    {
        false
    }
}

async fn manejar_conexion(
    stream: tokio::net::UnixStream,
    servidor: Arc<ServidorAyudante>,
) -> Result<(), ErrorValidacion> {
    // Antes de leer nada: quién está al otro lado, según el núcleo (UID, PID y ejecutable).
    let peer_cred = validar_cliente(&stream)?;
    info!("Cliente conectado: UID={}, PID={}", peer_cred.uid, peer_cred.pid);
    let es_starseed = validar_cliente_es_starseed(peer_cred.pid)?;
    let (rd, mut wr) = stream.into_split();

    if !es_starseed {
        let respuesta = serde_json::json!({
            "exito": false,
            "error": "Cliente no autorizado: no es StarSeed OS"
        });
        wr.write_all(serde_json::to_string(&respuesta)?.as_bytes()).await?;
        wr.write_all(b"\n").await?;
        return Ok(());
    }

    // Leer primera línea (orden JSON)
    let mut reader = BufReader::new(rd.take(ORDEN_MAX_BYTES));
    let mut linea = String::new();
    if reader.read_line(&mut linea).await? == 0 {
        return Ok(());
    }

    // Parsear orden
    let orden: OrdenAyudante = match serde_json::from_str(linea.trim()) {
        Ok(o) => o,
        Err(e) => {
            let respuesta = serde_json::json!({
                "exito": false,
                "error": format!("Orden inválida: {}", e)
            });
            wr.write_all(serde_json::to_string(&respuesta)?.as_bytes()).await?;
            wr.write_all(b"\n").await?;
            return Ok(());
        }
    };

    info!("Orden recibida: {:?}", orden);

    // Ejecutar orden
    let resultado = ejecutar_orden(orden, &servidor).await;

    // Enviar respuesta
    let respuesta_json = serde_json::to_string(&resultado)?;
    wr.write_all(respuesta_json.as_bytes()).await?;
    wr.write_all(b"\n").await?;
    wr.flush().await?;

    Ok(())
}