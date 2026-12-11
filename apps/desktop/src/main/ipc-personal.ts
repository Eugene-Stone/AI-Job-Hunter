import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/channels';
import {
  applicationBatchStatusSchema,
  applicationDryRunResultSchema,
  applicationListSchema,
  applicationReadinessSchema,
  applicationReconcileResultSchema,
  applicationRetryResultSchema,
  applicationScreenshotResultSchema,
  applicationSubmitResultSchema,
  coverLetterBatchStatusSchema,
  generateCoverLetterInputSchema,
  generatedCoverLetterSchema,
  saveCoverLetterInputSchema,
} from '@shared/contracts';
import { noInput, expose } from './ipc-shared';
import {
  getApplicationBatchStatus,
  startApplicationBatch,
  stopApplicationBatch,
} from './services/application-batch';
import {
  checkApplicationReadiness,
  dryRunApplication,
  getApplicationHistory,
  openApplicationScreenshot,
  reconcileUnconfirmedApplication,
  retryUnconfirmedApplication,
  submitApplication,
} from './services/applications';
import { generateCoverLetterForJob, saveGeneratedCoverLetter } from './services/cover-letter';
import {
  getCoverLetterBatchStatus,
  startCoverLetterBatch,
  stopCoverLetterBatch,
} from './services/cover-letter-batch';

/**
 * Personal-only IPC: отклики, письма и пакетные операции. В Production этот
 * модуль не должен регистрироваться и попадать в бандл.
 */
export function registerPersonalIpcHandlers(): void {
  expose(
    IPC_CHANNELS.applicationsCheck,
    z.object({ jobId: z.string().min(1) }),
    applicationReadinessSchema,
    (input) => checkApplicationReadiness(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsGenerateCoverLetter,
    generateCoverLetterInputSchema,
    generatedCoverLetterSchema,
    (input) => generateCoverLetterForJob(input.jobId, input.language),
  );
  expose(
    IPC_CHANNELS.applicationsSaveCoverLetter,
    saveCoverLetterInputSchema,
    generatedCoverLetterSchema,
    (input) => saveGeneratedCoverLetter(input.jobId, input.text),
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStart,
    noInput,
    coverLetterBatchStatusSchema,
    startCoverLetterBatch,
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStop,
    noInput,
    coverLetterBatchStatusSchema,
    stopCoverLetterBatch,
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStatus,
    noInput,
    coverLetterBatchStatusSchema,
    getCoverLetterBatchStatus,
  );
  expose(
    IPC_CHANNELS.applicationsDryRun,
    z.object({ jobId: z.string().min(1) }),
    applicationDryRunResultSchema,
    (input) => dryRunApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsSubmit,
    z.object({ jobId: z.string().min(1) }),
    applicationSubmitResultSchema,
    (input) => submitApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsOpenScreenshot,
    z.object({ jobId: z.string().min(1) }),
    applicationScreenshotResultSchema,
    (input) => openApplicationScreenshot(input.jobId),
  );
  expose(IPC_CHANNELS.applicationsList, noInput, applicationListSchema, getApplicationHistory);
  expose(
    IPC_CHANNELS.applicationsRetry,
    z.object({ jobId: z.string().min(1) }),
    applicationRetryResultSchema,
    (input) => retryUnconfirmedApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsReconcile,
    z.object({ jobId: z.string().min(1) }),
    applicationReconcileResultSchema,
    (input) => reconcileUnconfirmedApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsBatchStart,
    noInput,
    applicationBatchStatusSchema,
    startApplicationBatch,
  );
  expose(
    IPC_CHANNELS.applicationsBatchStop,
    noInput,
    applicationBatchStatusSchema,
    stopApplicationBatch,
  );
  expose(
    IPC_CHANNELS.applicationsBatchStatus,
    noInput,
    applicationBatchStatusSchema,
    getApplicationBatchStatus,
  );
}
