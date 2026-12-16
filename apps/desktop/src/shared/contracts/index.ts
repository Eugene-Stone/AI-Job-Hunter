import type { CoverLetter, SourceCreateInput, SourceUpdateInput } from '@ai-vacancy-hunter/domain';
import type { CandidateProfile } from '@ai-vacancy-hunter/domain';
import type { IpcResult } from './common';
import type { DetectedAnalysis } from './analysis';
import type {
  AppInfo,
  CopyTextResult,
  DashboardSummary,
  DataExportResult,
  DataRestoreResult,
  DbHealth,
  OpenDataDirResult,
} from './app';
import type { SourceDto, SourceTestResult } from './sources';
import type { CvActionResult, CvStatus } from './documents';
import type { BrowserStatus, BrowserStorageInfo } from './browser';
import type {
  AiConnectionResult,
  AiListModelsInput,
  AiModelsResult,
  AiSettingsSaveInput,
  AiSettingsView,
  AiTestConnectionInput,
  BrowserSettingsView,
  CoverLetterSettingsView,
  EvaluationSettingsView,
  LimitSettingsView,
} from './settings';
import type {
  ApplicationDryRunResult,
  ApplicationReadiness,
  ApplicationScreenshotResult,
  ApplicationBatchStatus,
  ApplicationListItem,
  ApplicationSubmitResult,
  AvailabilityStatus,
  Evaluation,
  EvaluationLocale,
  VacancyClearResult,
  EvaluationRunStatus,
  CoverLetterBatchScope,
  CoverLetterBatchStatus,
  CoverLetterLanguage,
  GeneratedCoverLetter,
  JobDetail,
  ScanStatus,
  VacancyFormScope,
  VacancyListInput,
  VacancyListResult,
} from './vacancies';

export * from './app';
export * from './browser';
export * from './common';
export * from './documents';
export * from './profile';
export * from './analysis';
export * from './settings';
export * from './sources';
export * from './vacancies';

export interface CommonDesktopApi {
  app: {
    getInfo(): Promise<IpcResult<AppInfo>>;
    openDataDir(): Promise<IpcResult<OpenDataDirResult>>;
    openExternal(url: string): Promise<IpcResult<OpenDataDirResult>>;
    copyText(text: string): Promise<IpcResult<CopyTextResult>>;
    exportData(): Promise<IpcResult<DataExportResult>>;
    exportDiagnostics(): Promise<IpcResult<DataExportResult>>;
    restoreData(): Promise<IpcResult<DataRestoreResult>>;
  };
  db: {
    getHealth(): Promise<IpcResult<DbHealth>>;
  };
  dashboard: {
    getSummary(): Promise<IpcResult<DashboardSummary>>;
  };
  sources: {
    list(): Promise<IpcResult<SourceDto[]>>;
    create(input: SourceCreateInput): Promise<IpcResult<SourceDto>>;
    update(input: SourceUpdateInput): Promise<IpcResult<SourceDto>>;
    remove(id: string): Promise<IpcResult<{ deleted: boolean }>>;
    reorder(ids: string[]): Promise<IpcResult<{ updated: number }>>;
    testUrl(url: string): Promise<IpcResult<SourceTestResult>>;
  };
  profile: {
    get(): Promise<IpcResult<CandidateProfile>>;
    save(profile: CandidateProfile): Promise<IpcResult<CandidateProfile>>;
  };
  documents: {
    getCv(): Promise<IpcResult<CvStatus>>;
    pickCv(): Promise<IpcResult<CvActionResult>>;
    removeCv(): Promise<IpcResult<CvActionResult>>;
    getCoverLetter(): Promise<IpcResult<CoverLetter>>;
    saveCoverLetter(text: string): Promise<IpcResult<CoverLetter>>;
  };
  ai: {
    getSettings(): Promise<IpcResult<AiSettingsView>>;
    saveSettings(input: AiSettingsSaveInput): Promise<IpcResult<AiSettingsView>>;
    testConnection(input?: AiTestConnectionInput): Promise<IpcResult<AiConnectionResult>>;
    listModels(input?: AiListModelsInput): Promise<IpcResult<AiModelsResult>>;
  };
  browser: {
    getSettings(): Promise<IpcResult<BrowserSettingsView>>;
    saveSettings(input: BrowserSettingsView): Promise<IpcResult<BrowserSettingsView>>;
    getStatus(): Promise<IpcResult<BrowserStatus>>;
    install(): Promise<IpcResult<BrowserStatus>>;
    open(url: string): Promise<IpcResult<BrowserStatus>>;
    openFirst(): Promise<IpcResult<BrowserStatus>>;
    close(): Promise<IpcResult<BrowserStatus>>;
    openFolder(): Promise<IpcResult<OpenDataDirResult>>;
    getStorageInfo(): Promise<IpcResult<BrowserStorageInfo>>;
    remove(deleteProfile: boolean): Promise<IpcResult<BrowserStatus>>;
  };
  limits: {
    getSettings(): Promise<IpcResult<LimitSettingsView>>;
    saveSettings(input: LimitSettingsView): Promise<IpcResult<LimitSettingsView>>;
  };
  scan: {
    startAll(): Promise<IpcResult<ScanStatus>>;
    startSource(sourceId: string): Promise<IpcResult<ScanStatus>>;
    stop(): Promise<IpcResult<ScanStatus>>;
    getStatus(): Promise<IpcResult<ScanStatus>>;
  };
  vacancies: {
    list(filters: VacancyListInput): Promise<IpcResult<VacancyListResult>>;
    get(id: string): Promise<IpcResult<JobDetail>>;
    open(id: string): Promise<IpcResult<{ opened: boolean; message?: string }>>;
    clearHistory(): Promise<IpcResult<VacancyClearResult>>;
    exclude(id: string): Promise<IpcResult<{ ok: boolean; message: string }>>;
    analyzeForm(id: string): Promise<IpcResult<DetectedAnalysis>>;
    markApplied(id: string): Promise<IpcResult<{ ok: boolean; message: string }>>;
  };
  coverLetters: {
    generate(
      jobId: string,
      language?: CoverLetterLanguage,
    ): Promise<IpcResult<GeneratedCoverLetter>>;
    save(jobId: string, text: string): Promise<IpcResult<GeneratedCoverLetter>>;
    batchStart(
      language?: CoverLetterLanguage,
      scope?: CoverLetterBatchScope,
    ): Promise<IpcResult<CoverLetterBatchStatus>>;
    batchStop(): Promise<IpcResult<CoverLetterBatchStatus>>;
    batchStatus(): Promise<IpcResult<CoverLetterBatchStatus>>;
    getSettings(): Promise<IpcResult<CoverLetterSettingsView>>;
    saveSettings(input: CoverLetterSettingsView): Promise<IpcResult<CoverLetterSettingsView>>;
  };
  availability: {
    start(limit?: number, onlyUnchecked?: boolean): Promise<IpcResult<AvailabilityStatus>>;
    stop(): Promise<IpcResult<AvailabilityStatus>>;
    getStatus(): Promise<IpcResult<AvailabilityStatus>>;
  };
  evaluation: {
    run(id: string, locale?: EvaluationLocale): Promise<IpcResult<Evaluation>>;
    retry(id: string, locale?: EvaluationLocale): Promise<IpcResult<Evaluation>>;
    start(
      limit?: number,
      scope?: VacancyFormScope,
      repeat?: boolean,
      locale?: EvaluationLocale,
    ): Promise<IpcResult<EvaluationRunStatus>>;
    stop(): Promise<IpcResult<EvaluationRunStatus>>;
    getStatus(): Promise<IpcResult<EvaluationRunStatus>>;
    getSettings(): Promise<IpcResult<EvaluationSettingsView>>;
    saveSettings(input: EvaluationSettingsView): Promise<IpcResult<EvaluationSettingsView>>;
  };
}

export interface PersonalDesktopApi {
  applications: {
    check(jobId: string): Promise<IpcResult<ApplicationReadiness>>;
    dryRun(jobId: string): Promise<IpcResult<ApplicationDryRunResult>>;
    submit(jobId: string): Promise<IpcResult<ApplicationSubmitResult>>;
    openScreenshot(jobId: string): Promise<IpcResult<ApplicationScreenshotResult>>;
    list(): Promise<IpcResult<ApplicationListItem[]>>;
    retry(jobId: string): Promise<IpcResult<{ ok: boolean; message: string }>>;
    reconcile(
      jobId: string,
    ): Promise<IpcResult<{ status: 'APPLIED' | 'NOT_SENT'; message: string }>>;
    batchStart(
      limit?: number,
      aiApprovedOnly?: boolean,
    ): Promise<IpcResult<ApplicationBatchStatus>>;
    batchStop(): Promise<IpcResult<ApplicationBatchStatus>>;
    batchStatus(): Promise<IpcResult<ApplicationBatchStatus>>;
  };
}

export type DesktopApi = CommonDesktopApi & PersonalDesktopApi;
