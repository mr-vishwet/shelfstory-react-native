// Runtime decryption for src/secrets.enc.json - the encrypted copy of the
// ShelfStory Supabase credentials that is committed to git.
//
// The encrypted file holds AES-256-GCM ciphertext (scrypt key derivation);
// the passphrase comes from EXPO_PUBLIC_SECRETS_PASSPHRASE, which CI
// injects at build time from the GitHub secret SECRETS_PASSPHRASE (see
// .github/workflows/build-apk.yml). The passphrase is never in this file
// and never in the repo - only the ciphertext is.
//
// This module FAILS SOFT on purpose: if the passphrase is missing, the
// file is absent, or decryption fails, it logs a warning and returns null,
// and the app falls back to the EXPO_PUBLIC_SUPABASE_* env vars and then
// to local-only mode (see src/supabase.js). Decryption must never crash
// the app - a missing secret means local mode, not a red screen.
//
// Pure JS only (@noble/ciphers + @noble/hashes): no native crypto module,
// so this runs under Hermes exactly as it runs under Node.

import { gcm } from '@noble/ciphers/aes.js'
import { scrypt } from '@noble/hashes/scrypt.js'
import { hexToBytes } from '@noble/hashes/utils.js'
import encrypted from './secrets.enc.json'

function bytesToUtf8(bytes) {
  // Small UTF-8 decoder (no TextDecoder dependency - Hermes support for
  // it varies). The stored values are ASCII (URL + JWT), but decode
  // multibyte sequences correctly anyway.
  let out = ''
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]
    if (b < 0x80) {
      out += String.fromCharCode(b)
      i += 1
    } else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
      i += 2
    } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f),
      )
      i += 3
    } else if (b >= 0xf0 && i + 3 < bytes.length) {
      const cp =
        ((b & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f)
      const v = cp - 0x10000
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
      i += 4
    } else {
      i += 1
    }
  }
  return out
}

function decryptValue(passphrase, entry, kdfParams) {
  const key = scrypt(passphrase, hexToBytes(entry.salt), kdfParams)
  const combined = new Uint8Array([
    ...hexToBytes(entry.data),
    ...hexToBytes(entry.tag),
  ])
  const plain = gcm(key, hexToBytes(entry.iv)).decrypt(combined)
  return bytesToUtf8(plain)
}

// Returns { supabaseUrl, supabaseAnonKey } or null when anything is
// missing or decryption fails. Never throws.
export function getDecryptedSecrets() {
  try {
    const passphrase = process.env.EXPO_PUBLIC_SECRETS_PASSPHRASE
    if (!passphrase) return null
    if (!encrypted || !encrypted.values) return null
    const params = encrypted.kdfParams || { N: 16384, r: 8, p: 1, dkLen: 32 }
    const supabaseUrl = decryptValue(passphrase, encrypted.values.supabase_url, params)
    const supabaseAnonKey = decryptValue(
      passphrase,
      encrypted.values.supabase_anon_key,
      params,
    )
    if (!supabaseUrl || !supabaseAnonKey) return null
    return { supabaseUrl, supabaseAnonKey }
  } catch (e) {
    console.warn('[secrets] Could not decrypt secrets.enc.json:', e?.message || e)
    return null
  }
}

// Sanity note: the encrypted file must never contain a plaintext
// credential - the round-trip check in scripts/encrypt-secrets.mjs's
// verification verifies this (decrypt matches, plaintext absent).
