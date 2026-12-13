import { eq } from 'drizzle-orm';
import {
  candidateProfileSchema,
  createEmptyCandidateProfile,
  type CandidateProfile,
} from '@ai-vacancy-hunter/domain';
import type { AppDb } from '../client';
import { candidateProfile } from '../schema';

const PROFILE_ID = 'default';

export async function getCandidateProfile(db: AppDb): Promise<CandidateProfile> {
  const rows = await db
    .select()
    .from(candidateProfile)
    .where(eq(candidateProfile.id, PROFILE_ID))
    .limit(1);

  const row = rows[0];
  if (!row) return createEmptyCandidateProfile();

  try {
    const parsed = candidateProfileSchema.safeParse(JSON.parse(row.profileJson) as unknown);
    return parsed.success ? parsed.data : createEmptyCandidateProfile();
  } catch {
    return createEmptyCandidateProfile();
  }
}

export async function saveCandidateProfile(
  db: AppDb,
  profile: CandidateProfile,
): Promise<CandidateProfile> {
  const parsed = candidateProfileSchema.parse(profile);
  const profileJson = JSON.stringify(parsed);

  await db
    .insert(candidateProfile)
    .values({ id: PROFILE_ID, profileJson })
    .onConflictDoUpdate({
      target: candidateProfile.id,
      set: { profileJson, updatedAt: new Date() },
    });

  return parsed;
}
