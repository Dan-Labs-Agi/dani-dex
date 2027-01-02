package com.dash

import android.content.Context
import android.util.Base64
import org.json.JSONArray
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

/**
 * What the Kotlin version saved, read once so TypeScript can move it to its own storage. Delete this
 * file when no install can still have it.
 */
internal object LegacyStore {
    private const val LOGIN_KEY = "dandroid.login"

    private fun account(context: Context) = context.getSharedPreferences("account", Context.MODE_PRIVATE)
    private fun vaultPrefs(context: Context) = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
    private fun keys() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    /** The ChatGPT session as JSON, or null when there is none or its key is gone. */
    fun chatSession(context: Context): String? {
        val stored = account(context).getString("session", null) ?: return null
        return runCatching {
            val data = Base64.decode(stored, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, keys().getKey(LOGIN_KEY, null), GCMParameterSpec(128, data.copyOf(12)))
            String(cipher.doFinal(data, 12, data.size - 12))
        }.getOrNull()
    }

    fun forgetChatSession(context: Context) {
        account(context).edit().clear().apply()
        keys().deleteEntry(LOGIN_KEY)
    }

    /** The vault's index and sealed values. They stay sealed with the same key, so no unlock is needed. */
    fun vault(context: Context): Map<String, Any>? {
        val prefs = vaultPrefs(context)
        val index = prefs.getString("index", null) ?: return null
        val entries = JSONArray(index)
        val values = (0 until entries.length()).mapNotNull { i ->
            val id = entries.getJSONObject(i).getString("id")
            prefs.getString("v_$id", null)?.let { id to it }
        }.toMap()
        return mapOf("index" to index, "values" to values)
    }

    fun forgetVault(context: Context) = vaultPrefs(context).edit().clear().apply()
}
