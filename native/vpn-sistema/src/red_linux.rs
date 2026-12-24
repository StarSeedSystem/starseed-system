// red_linux — la red del motor en Linux, solo para probarlo aquí: en Linux la VPN la lleva NetworkManager.

use crate::logica::{rutas, Conf};
use crate::motor::{Red, MTU};
use std::net::{IpAddr, UdpSocket};
use std::process::Command;

pub struct RedLinux;

fn ip(args: &[&str]) -> Result<(), String> {
    let s = Command::new("ip").args(args).output().map_err(|e| e.to_string())?;
    if s.status.success() { Ok(()) } else { Err(format!("ip {}: {}", args.join(" "), String::from_utf8_lossy(&s.stderr))) }
}

impl Red for RedLinux {
    fn direcciones(&mut self, tun: &str, conf: &Conf) -> Result<(), String> {
        for (d, b) in &conf.direcciones {
            ip(&["addr", "add", &format!("{d}/{b}"), "dev", tun])?;
        }
        ip(&["link", "set", tun, "mtu", &conf.mtu.unwrap_or(MTU).to_string(), "up"])
    }

    fn salir_por_ella(&mut self, tun: &str, conf: &Conf) -> Result<(), String> {
        rutas(&conf.permitidas).iter().try_for_each(|(d, b)| ip(&["route", "add", &format!("{d}/{b}"), "dev", tun]))
    }

    fn por_fuera(&mut self, _: &UdpSocket, _: IpAddr) {}

    fn deshacer(&mut self) {}
}
