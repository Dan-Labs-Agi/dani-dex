package com.dash.agent.vault

import android.os.Bundle
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.UserNotAuthenticatedException
import android.util.Base64
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.dash.agent.ScreenReader
import com.dash.control.DashWindows
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The vault's key, and the only code that types a saved secret. TypeScript keeps the entries and
 * their sealed values. Values are AES-256-GCM encrypted with a key held in the Android Keystore that
 * only works for [UNLOCK_SECONDS] after the owner passes a biometric or screen-lock check; the
 * Keystore itself enforces that window. Native because no JavaScript API offers such a key, and so
 * that an opened value never reaches JavaScript.
 */
internal object VaultKey {
    private const val UNLOCK_SECONDS = 300
    private const val KEY = "dandroid_vault_v1"
    private const val TRANSFORM = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12
    private const val TAG = "DashVault"

    /** False when the Keystore key needs a fresh unlock (or does not exist yet). */
    fun unlocked(): Boolean = try {
        Cipher.getInstance(TRANSFORM).init(Cipher.ENCRYPT_MODE, key())
        true
    } catch (e: Exception) { false } // not authenticated, no screen lock, or key invalidated

    /** Null outside the unlock window. */
    fun seal(value: String): String? {
        val cipher = Cipher.getInstance(TRANSFORM)
        try { cipher.init(Cipher.ENCRYPT_MODE, key()) } catch (e: UserNotAuthenticatedException) { return null }
        val plain = value.toByteArray()
        val sealed = try { cipher.doFinal(plain) } finally { plain.fill(0) }
        return Base64.encodeToString(cipher.iv + sealed, Base64.NO_WRAP)
    }

    /**
     * Opens [blob] and types it into the focused field, when that field belongs to one of [apps].
     * The value is never returned, logged or stored.
     */
    fun fill(ax: DashWindows, id: String, blob: String, apps: List<String>): Boolean {
        if (ScreenReader.locked(ax)) return refuse("phone is locked")
        val root = ax.windows.firstOrNull { it.isFocused }?.root ?: return refuse("no focused window")
        val pkg = root.packageName?.toString() ?: return refuse("unknown app")
        if (pkg == ax.packageName) return refuse("Dash's own window")
        if (pkg !in apps) return refuse("entry not allowed in $pkg")
        val node = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return refuse("no focused field")
        if (!node.refresh() || !node.isEditable || !node.isEnabled || !node.isFocused) return refuse("field not editable")

        val value = try { open(blob) } catch (e: UserNotAuthenticatedException) { return refuse("vault is locked") }
        return try {
            // No clipboard, no IME: one SET_TEXT straight into the node.
            val ok = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, CharBuffer.wrap(value))
            })
            Log.i(TAG, if (ok) "Filled $id into $pkg" else "Fill of $id rejected by $pkg")
            ok
        } finally {
            value.fill('\u0000') // best effort: Android copies the text into the target app
        }
    }

    private fun refuse(why: String): Boolean { Log.i(TAG, "Vault fill refused: $why"); return false }

    /** The caller must zero the array. */
    private fun open(blob: String): CharArray {
        val bytes = Base64.decode(blob, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, IV_BYTES))
        val plain = cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES)
        try {
            val chars = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(plain))
            return CharArray(chars.remaining()).also { chars.get(it); chars.array().fill('\u0000') }
        } finally { plain.fill(0) }
    }

    /** Created on first use. Needs a secure lock screen; throws IllegalStateException otherwise. */
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEY, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(UNLOCK_SECONDS,
                KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
            .build())
        return generator.generateKey()
    }
}
