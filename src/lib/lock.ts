/**
 * App lock helpers. The lock is a privacy screen for people who pick up your device: the data in
 * localStorage is not encrypted, so anyone with access to the browser's developer tools can still read it.
 */

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export function randomSalt(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)).buffer)
}

/** SHA-256 of salt + PIN, stretched with 20k rounds so a copied hash isn't instantly brute-forced. */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 20_000 }, key, 256)
  return toHex(bits)
}

export async function checkPin(pin: string, salt: string | undefined, hash: string | undefined): Promise<boolean> {
  if (!salt || !hash) return false
  return (await hashPin(pin, salt)) === hash
}

export const PIN_PATTERN = /^\d{4,8}$/

/* ----------------------------------------------------------- WebAuthn (biometrics) */

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** True when this device has a built-in fingerprint / face / device-PIN authenticator the browser can use. */
export async function biometricsAvailable(): Promise<boolean> {
  try {
    return (
      typeof window !== 'undefined' &&
      window.isSecureContext &&
      !!window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    )
  } catch {
    return false
  }
}

/** Registers a device credential and returns its id, or throws if the person cancels. */
export async function registerBiometric(displayName: string): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'KeyTwo' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'keytwo-lock', displayName: displayName || 'KeyTwo' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('No credential was created.')
  return b64url(cred.rawId)
}

/** Asks the device to verify the person with the registered credential. Resolves true on success. */
export async function verifyBiometric(credentialId: string): Promise<boolean> {
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: fromB64url(credentialId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return !!res
  } catch {
    return false
  }
}
