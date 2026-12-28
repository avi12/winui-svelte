package dev.winui.svelte.picture

import java.security.MessageDigest

/** The bytes as lowercase hexadecimal, two digits each. */
internal fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }

/** The SHA-1 of the bytes as lowercase hexadecimal, the name a cached picture is stored under. */
internal fun ByteArray.sha1Hex() = MessageDigest.getInstance("SHA-1").digest(this).toHex()

/** The [length] bytes from [at] as lowercase hexadecimal, for matching a file signature. */
internal fun ByteArray.hexAt(
  at: Int,
  length: Int
) = drop(at).take(length).toByteArray().toHex()
