export type WorkFormat = 'remote' | 'hybrid' | 'office' | 'unknown';

export interface JobListing {
  externalId: string;
  canonicalUrl: string;
  title: string;
  company: string | null;
}

export interface JobDetails extends JobListing {
  description: string;
  location: string | null;
  workFormat: WorkFormat;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  requirements: string[];
  publishedAt: string | null;
}

export interface SourceTestResult {
  ok: boolean;
  statusCode: number | null;
  listingsFound: number;
  message: string;
}

export interface PageInfo {
  pageNumber: number;
  url: string;
  jobsOnPage: number;
}

export interface CollectOptions {
  maxPages: number;
  /** Пауза между запросами страниц, мс. */
  requestDelayMs?: number;
  signal?: AbortSignal;
  onPage?: (info: PageInfo) => void;
}

export interface CollectResult {
  jobs: JobDetails[];
  pagesScanned: number;
  reachedEnd: boolean;
}

export interface FetchedPage {
  status: number;
  url: string;
  body: string;
}

export interface FetchPageOptions {
  signal?: AbortSignal;
  method?: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
}

export type FetchPage = (url: string, options?: FetchPageOptions) => Promise<FetchedPage>;

/**
 * Application-flow методы появятся в Phase 6–7. Интерфейс зафиксирован заранее,
 * чтобы адаптеры не разрастались стихийно.
 */
export interface ApplicationFormAnalysis {
  classification: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED';
  fields: string[];
  questions: string[];
  supportsCvUpload: boolean;
  reason: string;
}

export type ApplicationFormState =
  'NOT_APPLIED' | 'ALREADY_APPLIED' | 'NOT_ELIGIBLE' | 'EXTERNAL_REDIRECT' | 'UNKNOWN';

export interface DetectedFormField {
  name: string;
  type: string;
  label: string;
  required: boolean;
}

/** Единый результат разбора формы для всех адаптеров. */
export interface ApplicationFormInspection extends ApplicationFormAnalysis {
  fieldsDetailed: DetectedFormField[];
  applicationState: ApplicationFormState;
  resumeOptions: string[];
  salaryEditable: boolean;
  salaryWarning: boolean;
  salaryHint: string | null;
  eligibilityIssues: string[];
}

export interface ApplicationResult {
  status: 'SUBMITTED' | 'UNCONFIRMED' | 'FAILED';
  message: string;
  confirmationText: string | null;
}

export interface JobSourceAdapter {
  readonly id: string;
  readonly name: string;
  testConnection(sourceUrl: string): Promise<SourceTestResult>;
  collectListings(sourceUrl: string, options: CollectOptions): Promise<CollectResult>;
  inspectApplication(job: JobDetails): Promise<ApplicationFormAnalysis>;
  submitSimpleApplication(job: JobDetails, coverLetter: string): Promise<ApplicationResult>;
}
