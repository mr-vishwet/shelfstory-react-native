// Regenerates src/secrets.enc.json - the encrypted copy of the ShelfStory
// Supabase credentials that IS committed to git.
//
// The real values NEVER go in this file and NEVER appear in the repo.
// They come from environment variables:
//
//   SUPABASE_URL         e.g. https://<ref>.supabase.co
//   SUPABASE_ANON_KEY    the Supabase anon public key
//   SECRETS_PASSPHRASE   the encryption passphrase (kept in the user's
//                        personal ShelfStory-Secrets.json, never in git)
//
// Each value is encrypted separately with AES-256-GCM, a fresh random
// 16-byte salt (scrypt key derivation, N=16384 r=8 p=1) and a fresh random
// 12-byte IV. The output JSON holds salt / iv / tag / data as hex strings.
// Run:  node scripts/encrypt-secrets.mjs
// The app decrypts this file at runtime (see src/secrets.js) using the
// passphrase from EXPO_PUBLIC_SECRETS_PASSPHRASE, which CI injects from
// the GitHub secret SECRETS_PASSPHRASE.

import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gcm } from '@noble/ciphers/aes.js'
import { scrypt } from '@noble/hashes/scrypt.js'
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js'

const KDF_PARAMS = { N: 16384, r: 8, p: 1, dkLen: 32 }

function encryptValue(passphrase, plaintext) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scrypt(passphrase, salt, KDF_PARAMS)
  // gcm().encrypt() returns ciphertext with the 16-byte auth tag appended.
  const out = gcm(key, iv).encrypt(utf8ToBytes(plaintext))
  const data = out.slice(0, out.length - 16)
  const tag = out.slice(out.length - 16)
  return {
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    tag: bytesToHex(tag),
    data: bytesToHex(data),
  }
}

const url = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const passphrase = process.env.SECRETS_PASSPHRASE

if (!url || !anonKey || !passphrase) {
  console.error(
    'Missing input: set SUPABASE_URL, SUPABASE_ANON_KEY and SECRETS_PASSPHRASE in the environment.',
  )
  process.exit(1)
}

const encrypted = {
  version: 1,
  algorithm: 'aes-256-gcm',
  kdf: 'scrypt',
  kdfParams: KDF_PARAMS,
  values: {
    supabase_url: encryptValue(passphrase, url),
    supabase_anon_key: encryptValue(passphrase, anonKey),
  },
}

const outPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'secrets.enc.json')
writeFileSync(outPath, JSON.stringify(encrypted, null, 2) + '\n')
console.log(`Wrote ${outPath} (2 encrypted values, no plaintext stored)`)
