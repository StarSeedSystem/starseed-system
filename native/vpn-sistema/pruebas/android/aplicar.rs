// Aplica al proyecto de prueba el mismo parche que build.rs aplica a la app. Sin Cargo: `rustc aplicar.rs`.
#[path = "../../../src-tauri/src/ubicacion_parche.rs"]
#[allow(dead_code)]
mod ubicacion_parche;
#[path = "../../../src-tauri/src/vpn_aparato_parche.rs"]
mod vpn_aparato_parche;

fn main() {
    let proyecto = std::env::args().nth(1).expect("falta la carpeta del proyecto");
    for r in vpn_aparato_parche::aplicar(std::path::Path::new(&proyecto)).expect("no se pudo aplicar") {
        println!("{}", r.display());
    }
}
