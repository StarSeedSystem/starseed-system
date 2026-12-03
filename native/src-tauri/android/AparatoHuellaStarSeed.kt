// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// NEU1125A-d1: puente Kotlin para obtener Settings.Secure.ANDROID_ID.
package app.starseed.nativa

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.FileObserver
import android.provider.Settings
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/**
 * ContentProvider que arranca la escucha de peticiones de huella del aparato.
 */
class ArranqueAparatoHuella : ContentProvider() {
    override fun onCreate(): Boolean {
        val app = context?.applicationContext ?: return true
        AparatoHuellaNativa.iniciar(app)
        return true
    }

    override fun query(uri: Uri, projection: Array<String>?, selection: String?, selectionArgs: Array<String>?, sortOrder: String?): Cursor? = null

    override fun getType(uri: Uri): String? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<String>?): Int = 0

    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<String>?): Int = 0
}

/**
 * Provee el ANDROID_ID del aparato hasheado con SHA-256 + sal de la app.
 * Rust escribe peticiones en filesDir/starseed/aparato_huella/peticion-<n>.json
 * y aquí se atienden; la respuesta va en respuesta-<n>.json.
 */
object AparatoHuellaNativa {
    const val CARPETA = "aparato_huella"
    const val PREFIJO_PETICION = "peticion-"
    const val PREFIJO_RESPUESTA = "respuesta-"
    private const val PREFS = "starseed-aparato-huella"
    private const val CLAVE_SAL = "sal-app"

    private var ctx: Context? = null
    private var dir: File? = null
    private var observador: FileObserver? = null
    private val trabajo = java.util.concurrent.Executors.newSingleThreadExecutor()

    @Synchronized
    fun iniciar(app: Context) {
        if (ctx != null) return
        ctx = app
        val d = File(File(app.filesDir, "starseed"), CARPETA)
        d.mkdirs()
        dir = d
        @Suppress("DEPRECATION")
        val o = object : FileObserver(d.absolutePath, FileObserver.CLOSE_WRITE or FileObserver.MOVED_TO) {
            override fun onEvent(event: Int, path: String?) {
                if (path != null && path.startsWith(PREFIJO_PETICION) && path.endsWith(".json")) atenderPendientes()
            }
        }
        o.startWatching()
        observador = o
        atenderPendientes()
    }

    private fun obtenerOSalvando(): String {
        val prefs = ctx?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existente = prefs?.getString(CLAVE_SAL, null)
        if (existente != null && existente.isNotBlank()) return existente
        // Generar sal nueva: 32 bytes aleatorios
        val bytes = ByteArray(32)
        java.security.SecureRandom().nextBytes(bytes)
        val sal = Base64.encodeToString(bytes, Base64.NO_WRAP)
        prefs?.edit()?.putString(CLAVE_SAL, sal)?.apply()
        sal
    }

    private fun androidId(): String {
        val context = ctx ?: return ""
        val id = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        id ?: ""
    }

    private fun huellaConSal(id: String, sal: String): String {
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            digest.update(id.toByteArray(StandardCharsets.UTF_8))
            digest.update(sal.toByteArray(StandardCharsets.UTF_8))
            val hash = digest.digest()
            hash.joinToString("") { "%02x".format(it) }
        } catch (e: Exception) {
            ""
        }
    }

    @Synchronized
    private fun atenderPendientes() {
        val d = dir ?: return
        val archivos = d.listFiles { f -> f.name.startsWith(PREFIJO_PETICION) && f.name.endsWith(".json") }?.sortedBy { it.name } ?: return
        for (f in archivos) {
            val texto = try { f.readText() } catch (e: Exception) { continue }
            f.delete()
            val j = try { JSONObject(texto) } catch (e: Exception) { continue }
            val id = j.optLong("id", 0)
            val orden = j.optString("orden")
            trabajo.execute {
                try {
                    when (orden) {
                        "obtener_android_id" -> responderAndroidId(id)
                        else -> responderError(id, "orden-desconocida")
                    }
                } catch (e: Exception) {
                    responderError(id, "excepcion: ${e.message}")
                }
            }
        }
    }

    private fun responderAndroidId(id: Long) {
        val idAparato = androidId()
        if (idAparato.isBlank()) {
            responderError(id, "android-id-vacio")
            return
        }
        val sal = obtenerOSalvando()
        val huella = huellaConSal(idAparato, sal)
        val respuesta = dir ?: return
        val archivo = File(respuesta, "$PREFIJO_RESPUESTA$id.json")
        val j = JSONObject().put("android_id", idAparato).put("huella", huella)
        try {
            archivo.writeText(j.toString())
        } catch (e: Exception) {
        }
    }

    private fun responderError(id: Long, error: String) {
        val respuesta = dir ?: return
        val archivo = File(respuesta, "$PREFIJO_RESPUESTA$id.json")
        val j = JSONObject().put("error", error)
        try {
            archivo.writeText(j.toString())
        } catch (e: Exception) {
        }
    }
}
