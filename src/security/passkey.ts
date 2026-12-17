// Face ID / Touch ID unlock using a passkey (WebAuthn) on this device.
// There is no server, so this is a convenient lock, not encryption: the passkey only
// proves that the device owner looked at the phone. The PIN always works as a fallback.
// Passkeys belong to the web address, so moving the app to a new address needs a new setup.
import { fromB64, randomBytes, toB64 } from './crypto';

export async function passkeyAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Create a passkey on this device. Returns its id, or throws if cancelled/unsupported. */
export async function registerPasskey(): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'TeachDesk', id: location.hostname },
      user: { id: randomBytes(16), name: 'teachdesk-teacher', displayName: 'TeachDesk' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('cancelled');
  return toB64(cred.rawId);
}

/** Ask for Face ID / Touch ID with the saved passkey. Resolves true when verified. */
export async function verifyPasskey(id: string): Promise<boolean> {
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: fromB64(id) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return !!res;
  } catch {
    return false;
  }
}
