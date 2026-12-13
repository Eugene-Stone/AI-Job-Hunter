import { getCandidateProfile, saveCandidateProfile } from '@ai-vacancy-hunter/database';
import type { CandidateProfile } from '@ai-vacancy-hunter/domain';
import { getDatabase } from './database';

export async function getProfile(): Promise<CandidateProfile> {
  return getCandidateProfile(getDatabase().db);
}

export async function saveProfile(profile: CandidateProfile): Promise<CandidateProfile> {
  return saveCandidateProfile(getDatabase().db, profile);
}
