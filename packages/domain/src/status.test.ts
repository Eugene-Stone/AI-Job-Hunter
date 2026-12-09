import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES,
  JOB_STATUSES,
  REVIEW_STATUSES,
  TransitionError,
  assertApplicationTransition,
  assertJobTransition,
  canTransitionApplication,
  canTransitionJob,
  canTransitionReview,
  isTerminalJobStatus,
  nextJobStatuses,
} from './status';

describe('job state machine', () => {
  it('allows the happy path from discovery to a confirmed application', () => {
    const path = [
      'DISCOVERED',
      'EXTRACTED',
      'EVALUATION_PENDING',
      'MATCH',
      'APPLICATION_PENDING',
      'APPLYING',
      'APPLIED',
      'ARCHIVED',
    ];

    for (let i = 0; i < path.length - 1; i += 1) {
      expect(canTransitionJob(path[i]!, path[i + 1]!)).toBe(true);
    }
  });

  it('never allows a vacancy to jump straight to APPLIED', () => {
    for (const status of JOB_STATUSES) {
      if (status === 'APPLYING' || status === 'SUBMISSION_UNCONFIRMED') continue;
      expect(canTransitionJob(status, 'APPLIED')).toBe(false);
    }
  });

  it('treats an unconfirmed submission as not applied', () => {
    expect(canTransitionJob('APPLYING', 'SUBMISSION_UNCONFIRMED')).toBe(true);
    expect(canTransitionJob('SUBMISSION_UNCONFIRMED', 'APPLIED')).toBe(true);
    expect(canTransitionJob('SUBMISSION_UNCONFIRMED', 'ARCHIVED')).toBe(false);
  });

  it('rejects unknown statuses', () => {
    expect(canTransitionJob('DISCOVERED', 'NOPE')).toBe(false);
    expect(() => assertJobTransition('DISCOVERED', 'NOPE')).toThrowError(TransitionError);
  });

  it('throws a typed error for illegal transitions', () => {
    try {
      assertJobTransition('DISCOVERED', 'APPLIED');
      expect.unreachable('transition should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(TransitionError);
      expect((error as TransitionError).code).toBe('ILLEGAL_TRANSITION');
    }
  });

  it('allows reviewed and discovered vacancies to start an application', () => {
    expect(canTransitionJob('REVIEW', 'APPLICATION_PENDING')).toBe(true);
    expect(canTransitionJob('DISCOVERED', 'APPLICATION_PENDING')).toBe(true);
  });

  it('marks ARCHIVED as terminal', () => {
    expect(isTerminalJobStatus('ARCHIVED')).toBe(true);
    expect(nextJobStatuses('ARCHIVED')).toEqual([]);
  });
});

describe('application state machine', () => {
  it('requires an explicit step before SUBMITTED', () => {
    expect(canTransitionApplication('READY', 'SUBMITTED')).toBe(false);
    expect(canTransitionApplication('READY', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionApplication('IN_PROGRESS', 'SUBMITTED')).toBe(true);
  });

  it('does not resurrect a submitted or cancelled application', () => {
    expect(APPLICATION_STATUSES.filter((s) => canTransitionApplication(s, 'IN_PROGRESS'))).toEqual([
      'READY',
    ]);
    expect(canTransitionApplication('SUBMITTED', 'FAILED')).toBe(false);
    expect(canTransitionApplication('CANCELLED', 'READY')).toBe(false);
  });

  it('asserts transitions', () => {
    expect(() => assertApplicationTransition('NOT_STARTED', 'READY')).not.toThrow();
  });
});

describe('review state machine', () => {
  it('supports manual completion and rejection', () => {
    expect(canTransitionReview('NEEDS_REVIEW', 'READY_FOR_USER')).toBe(true);
    expect(canTransitionReview('READY_FOR_USER', 'USER_APPROVED')).toBe(true);
    expect(canTransitionReview('USER_APPROVED', 'COMPLETED_MANUALLY')).toBe(true);
    expect(canTransitionReview('READY_FOR_USER', 'USER_REJECTED')).toBe(true);
    expect(REVIEW_STATUSES.length).toBe(5);
  });

  it('allows returning an item to pending', () => {
    expect(canTransitionReview('USER_APPROVED', 'NEEDS_REVIEW')).toBe(true);
    expect(canTransitionReview('USER_REJECTED', 'NEEDS_REVIEW')).toBe(true);
  });
});
