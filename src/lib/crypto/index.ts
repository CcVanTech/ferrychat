import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { getEnv } from "@/lib/env";
import { ErrorDeConfiguracion } from "@/lib/log-seguro";

/**
 * Cifrado en reposo de secretos (token de WhatsApp) con AES-256-GCM.
 * GCM aporta integridad además de confidencialidad: si el tag no coincide,
 * el descifrado lanza (dato manipulado o clave incorrecta).
 */

export type EncryptedValue = {
  cipher: string; // base64
  iv: string; // base64 (12 bytes)
  tag: string; // base64 (16 bytes)
};

function getKey(): Buffer {
  const key = Buffer.from(getEnv().ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY debe ser 32 bytes en base64");
  }
  return key;
}

export function encryptSecret(plain: string): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  return {
    cipher: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

/**
 * HMAC-SHA256 con una clave derivada de `ENCRYPTION_KEY`, para reconocer un
 * valor que puede llevar secretos sin guardarlo: sin la clave no se puede
 * probar a ciegas qué había. `uso` separa un propósito de otro.
 */
export function huellaConClave(uso: string, dato: string): string {
  const clave = createHmac("sha256", getKey()).update(uso).digest();
  return createHmac("sha256", clave).update(dato).digest("hex");
}

/**
 * Lo guardado no abre con la `ENCRYPTION_KEY` actual (o está dañado). Es un
 * problema de configuración: el mensaje sí va al log y a la respuesta.
 */
export class SecretoIlegibleError extends ErrorDeConfiguracion {
  override name = "SecretoIlegibleError";
  constructor() {
    super(
      "ENCRYPTION_KEY no corresponde a los datos guardados: restaura la clave original o vuelve a guardar el token"
    );
  }
}

export function decryptSecret(value: EncryptedValue): string {
  const key = getKey();
  try {
    return abrir(key, value);
  } catch {
    throw new SecretoIlegibleError();
  }
}

function abrir(key: Buffer, value: EncryptedValue): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(value.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(value.cipher, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
