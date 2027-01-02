package run.openbot.glasses

import android.content.Context
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

/**
 * Reads what earlier versions of this module saved, once, so that JavaScript can keep it. Their
 * secrets were encrypted with a key in the AndroidKeyStore that only native code can use.
 */
internal object LegacyStore {
  private const val SETTINGS = "openbot_glasses"
  private const val LINK = "glasses-link"
  private const val NOTES = "dani_notes"
  private const val ALIAS = "openbot_glasses_secrets_v1"
  private const val PREFIX = "enc:"

  private fun prefs(context: Context, name: String) = context.getSharedPreferences(name, Context.MODE_PRIVATE)

  fun read(context: Context): Map<String, Any>? {
    val settings = prefs(context, SETTINGS)
    val address = prefs(context, LINK).getString("addr", "").orEmpty()
    val notes = prefs(context, NOTES).getString("notes", "").orEmpty()
    if (settings.all.isEmpty() && address.isEmpty() && notes.isEmpty()) return null
    val secrets = listOf("apiKey", "openaiKey", "fishKey", "backendToken")
      .associateWith { decrypt(settings.getString(it, "").orEmpty()) }
    val rest = listOf("model", "voice", "backendUrl").associateWith { settings.getString(it, "").orEmpty() }
    return secrets + rest + mapOf(
      "search" to settings.getBoolean("search", false),
      "keepConnected" to settings.getBoolean("keepConnected", false),
      "address" to address,
      "notes" to notes,
    )
  }

  fun clear(context: Context) {
    for (name in listOf(SETTINGS, LINK, NOTES)) prefs(context, name).edit().clear().apply()
  }

  /**
   * Returns plaintext values of the oldest versions unchanged, and "" when a value can never be read
   * again. Any other key store failure is thrown, so that nothing is erased and the move is retried.
   */
  private fun decrypt(stored: String): String {
    if (!stored.startsWith(PREFIX)) return stored
    val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val key = (keys.getEntry(ALIAS, null) as KeyStore.SecretKeyEntry?)?.secretKey ?: return ""
    return try {
      val bytes = Base64.decode(stored.removePrefix(PREFIX), Base64.NO_WRAP)
      val cipher = Cipher.getInstance(
        "${KeyProperties.KEY_ALGORITHM_AES}/${KeyProperties.BLOCK_MODE_GCM}/${KeyProperties.ENCRYPTION_PADDING_NONE}")
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
      String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8)
    } catch (e: AEADBadTagException) {
      "" // encrypted with another key; the user enters it again
    } catch (e: IllegalArgumentException) {
      "" // damaged value
    }
  }
}
