import { eq } from 'drizzle-orm';
import type { AppDb } from '../client';
import { secrets } from '../schema';

/**
 * Хранилище шифротекста. Само шифрование выполняет main-процесс через
 * Electron safeStorage; сюда попадает только base64-строка.
 */
export async function getSecret(db: AppDb, key: string): Promise<string | undefined> {
  const rows = await db.select().from(secrets).where(eq(secrets.key, key)).limit(1);
  return rows[0]?.ciphertext;
}

export async function setSecret(db: AppDb, key: string, ciphertext: string): Promise<void> {
  await db
    .insert(secrets)
    .values({ key, ciphertext })
    .onConflictDoUpdate({
      target: secrets.key,
      set: { ciphertext, updatedAt: new Date() },
    });
}

export async function deleteSecret(db: AppDb, key: string): Promise<void> {
  await db.delete(secrets).where(eq(secrets.key, key));
}
