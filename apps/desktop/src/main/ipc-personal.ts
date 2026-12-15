import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/channels';
import {
  applicationBatchStartInputSchema,
  applicationBatchStatusSchema,
  applicationDryRunResultSchema,
  applicationListSchema,
  applicationReadinessSchema,
  applicationReconcileResultSchema,
  applicationRetryResultSchema,
  applicationScreenshotResultSchema,
  applicationSubmitResultSchema,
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
    applicationBatchStartInputSchema,
    applicationBatchStatusSchema,
    (input) => startApplicationBatch(input.limit, { aiApprovedOnly: input.aiApprovedOnly }),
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
