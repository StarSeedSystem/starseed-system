# Lo copia native/src-tauri/build.rs en el proyecto Android (no editar allí). VPN1224B.
# La biblioteca de WireGuard no trae reglas. Sus anotaciones de javax solo existen al compilarla.
-dontwarn javax.annotation.**
# Lo que se enlaza con libwg-go.so va por nombre.
-keep class com.wireguard.android.backend.GoBackend { native <methods>; }
