package app.starseed.prueba

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Base64
import org.json.JSONObject
import java.io.File

class Principal : Activity()

/** Hace de Rust: deja cada orden que llega por adb en un archivo, como `vpn_aparato.rs`. */
class Ordenes : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = System.currentTimeMillis()
        val j = JSONObject().put("id", id).put("orden", i.getStringExtra("orden"))
        i.getStringExtra("conf")?.let { j.put("conf", String(Base64.decode(it, Base64.NO_WRAP))) }
        val d = File(c.filesDir, "starseed/vpn")
        val tmp = File(d, ".peticion.tmp")
        tmp.writeText(j.toString())
        tmp.renameTo(File(d, "peticion-$id.json"))
    }
}
