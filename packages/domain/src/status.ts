/**
 * Единый словарь состояний и допустимых переходов.
 *
 * Правила намеренно консервативные: любое состояние, означающее «отклик отправлен»,
 * достижимо только явным подтверждённым путём. Некорректный переход — ошибка,
 * а не молчаливая запись в БД.
 */

export const JOB_STATUSES = [
  'DISCOVERED',
  'EXTRACTED',
  'EVALUATION_PENDING',
  'MATCH',
  'REVIEW',
  'REJECTED',
  'APPLICATION_PENDING',
  'APPLYING',
  'APPLIED',
  'SUBMISSION_UNCONFIRMED',
  'APPLICATION_FAILED',
  'APPLIED_MANUALLY',
  'ARCHIVED',
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export const APPLICATION_STATUSES = [
  'NOT_STARTED',
  'READY',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNCONFIRMED',
  'FAILED',
  'MANUAL_REVIEW',
  'CANCELLED',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const REVIEW_STATUSES = [
  'NEEDS_REVIEW',
  'READY_FOR_USER',
  'USER_APPROVED',
  'USER_REJECTED',
  'COMPLETED_MANUALLY',
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

const JOB_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  DISCOVERED: ['EXTRACTED', 'APPLICATION_PENDING', 'REJECTED', 'ARCHIVED'],
  EXTRACTED: ['EVALUATION_PENDING', 'ARCHIVED'],
  EVALUATION_PENDING: ['MATCH', 'REVIEW', 'REJECTED'],
  MATCH: ['APPLICATION_PENDING', 'REVIEW', 'REJECTED', 'ARCHIVED'],
  REVIEW: ['MATCH', 'REJECTED', 'APPLICATION_PENDING', 'APPLIED_MANUALLY', 'ARCHIVED'],
  REJECTED: ['ARCHIVED'],
  APPLICATION_PENDING: ['APPLYING', 'REVIEW', 'APPLICATION_FAILED'],
  APPLYING: ['APPLIED', 'SUBMISSION_UNCONFIRMED', 'APPLICATION_FAILED', 'REVIEW'],
  APPLIED: ['ARCHIVED'],
  SUBMISSION_UNCONFIRMED: ['APPLIED', 'APPLICATION_FAILED', 'REVIEW'],
  APPLICATION_FAILED: ['REVIEW', 'APPLICATION_PENDING', 'ARCHIVED'],
  APPLIED_MANUALLY: ['ARCHIVED'],
  ARCHIVED: [],
};

const APPLICATION_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  NOT_STARTED: ['READY', 'CANCELLED'],
  READY: ['IN_PROGRESS', 'MANUAL_REVIEW', 'CANCELLED'],
  IN_PROGRESS: ['SUBMITTED', 'UNCONFIRMED', 'FAILED', 'MANUAL_REVIEW', 'CANCELLED'],
  SUBMITTED: [],
  UNCONFIRMED: ['SUBMITTED', 'FAILED'],
  FAILED: ['MANUAL_REVIEW', 'CANCELLED'],
  MANUAL_REVIEW: ['READY', 'CANCELLED'],
  CANCELLED: [],
};

const REVIEW_TRANSITIONS: Record<ReviewStatus, readonly ReviewStatus[]> = {
  NEEDS_REVIEW: ['READY_FOR_USER', 'USER_REJECTED', 'COMPLETED_MANUALLY'],
  READY_FOR_USER: ['USER_APPROVED', 'USER_REJECTED', 'NEEDS_REVIEW', 'COMPLETED_MANUALLY'],
  USER_APPROVED: ['COMPLETED_MANUALLY', 'NEEDS_REVIEW'],
  USER_REJECTED: ['NEEDS_REVIEW'],
  COMPLETED_MANUALLY: [],
};

export type TransitionErrorCode = 'ILLEGAL_TRANSITION' | 'UNKNOWN_STATUS';

export class TransitionError extends Error {
  readonly code: TransitionErrorCode;
  readonly from: string;
  readonly to: string;

  constructor(code: TransitionErrorCode, from: string, to: string) {
    super(
      code === 'UNKNOWN_STATUS'
        ? `Unknown status transition: ${from} -> ${to}`
        : `Illegal transition: ${from} -> ${to}`,
    );
    this.name = 'TransitionError';
    this.code = code;
    this.from = from;
    this.to = to;
  }
}

function isKnown<T extends string>(statuses: readonly T[], value: string): value is T {
  return (statuses as readonly string[]).includes(value);
}

function assertTransition<T extends string>(
  statuses: readonly T[],
  table: Record<T, readonly T[]>,
  from: string,
  to: string,
): void {
  if (!isKnown(statuses, from) || !isKnown(statuses, to)) {
    throw new TransitionError('UNKNOWN_STATUS', from, to);
  }
  if (!table[from].includes(to)) {
    throw new TransitionError('ILLEGAL_TRANSITION', from, to);
  }
}

function canTransition<T extends string>(
  statuses: readonly T[],
  table: Record<T, readonly T[]>,
  from: string,
  to: string,
): boolean {
  if (!isKnown(statuses, from) || !isKnown(statuses, to)) {
    return false;
  }
  return table[from].includes(to);
}

export function canTransitionJob(from: string, to: string): boolean {
  return canTransition(JOB_STATUSES, JOB_TRANSITIONS, from, to);
}

export function assertJobTransition(from: string, to: string): void {
  assertTransition(JOB_STATUSES, JOB_TRANSITIONS, from, to);
}

export function nextJobStatuses(from: JobStatus): readonly JobStatus[] {
  return JOB_TRANSITIONS[from];
}

export function isTerminalJobStatus(status: JobStatus): boolean {
  return JOB_TRANSITIONS[status].length === 0;
}

export function canTransitionApplication(from: string, to: string): boolean {
  return canTransition(APPLICATION_STATUSES, APPLICATION_TRANSITIONS, from, to);
}

export function assertApplicationTransition(from: string, to: string): void {
  assertTransition(APPLICATION_STATUSES, APPLICATION_TRANSITIONS, from, to);
}

export function canTransitionReview(from: string, to: string): boolean {
  return canTransition(REVIEW_STATUSES, REVIEW_TRANSITIONS, from, to);
}

export function assertReviewTransition(from: string, to: string): void {
  assertTransition(REVIEW_STATUSES, REVIEW_TRANSITIONS, from, to);
}
