import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import {
  DEFAULT_EXCLUSION_RULES,
  type CandidateProfile,
  type CoverLetter,
  type EvaluationSettings,
  type ExclusionRule,
  type StackFilterSettings,
  type WorkFormat,
  type EmploymentType,
  type SalaryPeriod,
} from '@ai-job-hunter/domain';
import type { CvStatus } from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import {
  CheckboxField,
  CheckboxesField,
  SelectField,
  TextAreaField,
  TextField,
} from '@/components/Form';
import { Switch } from '@/components/Switch';
import { t } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';
import { StackFilterPanel } from './StackFilterPanel';

const WORK_FORMAT_OPTIONS: Array<{ value: WorkFormat; label: string }> = [
  { value: 'remote', label: t('profile.remote') },
  { value: 'hybrid', label: t('profile.hybrid') },
  { value: 'office', label: t('profile.office') },
];

const EMPLOYMENT_OPTIONS: Array<{ value: EmploymentType; label: string }> = [
  { value: 'full-time', label: t('profile.fullTime') },
  { value: 'part-time', label: t('profile.partTime') },
  { value: 'contract', label: t('profile.contract') },
  { value: 'freelance', label: t('profile.freelance') },
];

type ListField =
  | 'desiredTitles'
  | 'mainTechnologies'
  | 'additionalTechnologies'
  | 'cmsExperience'
  | 'workAuthorization';

function listTextsFrom(profile: CandidateProfile): Record<ListField, string> {
  return {
    desiredTitles: profile.desiredTitles.join(', '),
    mainTechnologies: profile.mainTechnologies.join(', '),
    additionalTechnologies: profile.additionalTechnologies.join(', '),
    cmsExperience: profile.cmsExperience.join(', '),
    workAuthorization: profile.workAuthorization.join(', '),
  };
}

const SENIORITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: t('profile.seniorityAny') },
  { value: 'Junior', label: 'Junior' },
  { value: 'Middle', label: 'Middle' },
  { value: 'Senior', label: 'Senior' },
  { value: 'Lead', label: 'Lead' },
  { value: 'Principal', label: 'Principal' },
];

const PERIOD_OPTIONS: Array<{ value: SalaryPeriod; label: string }> = [
  { value: 'monthly', label: t('profile.period.monthly') },
  { value: 'hourly', label: t('profile.period.hourly') },
  { value: 'annual', label: t('profile.period.annual') },
];

function toText(values: readonly string[]): string {
  return values.join(', ');
}

function toList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function toNumberOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / (1024 * 1024)).toFixed(1)} МБ`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('ru-RU');
}

export function ProfilePage(): ReactElement {
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [listTexts, setListTexts] = useState<Record<ListField, string> | null>(null);
  const [cv, setCv] = useState<CvStatus | null>(null);
  const [letter, setLetter] = useState<CoverLetter | null>(null);
  const [letterText, setLetterText] = useState('');
  const [evaluation, setEvaluation] = useState<EvaluationSettings | null>(null);
  const [stackSettings, setStackSettings] = useState<StackFilterSettings | null>(null);
  const [exclusionDrafts, setExclusionDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stackBusy, setStackBusy] = useState(false);
  const [stackMessage, setStackMessage] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    try {
      const [loadedProfile, loadedCv, loadedLetter, loadedEvaluation] = await Promise.all([
        unwrap(window.api.profile.get()),
        unwrap(window.api.documents.getCv()),
        unwrap(window.api.documents.getCoverLetter()),
        unwrap(window.api.evaluation.getSettings()),
      ]);
      setProfile(loadedProfile);
      setListTexts(listTextsFrom(loadedProfile));
      setExclusionDrafts(
        Object.fromEntries(
          loadedProfile.exclusions.map((rule) => [rule.id, rule.terms.join('\n')]),
        ),
      );
      setCv(loadedCv);
      setLetter(loadedLetter);
      setLetterText(loadedLetter.text);
      setEvaluation(loadedEvaluation);
      const skillNames = new Set(loadedEvaluation.stackFilter.skills);
      setStackSettings({
        ...loadedEvaluation.stackFilter,
        requiredTechnologies: loadedEvaluation.stackFilter.requiredTechnologies.filter((item) =>
          skillNames.has(item),
        ),
      });
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Начальная загрузка данных из main-процесса — синхронизация с внешней системой.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const patch = (update: Partial<CandidateProfile>): void => {
    setProfile((prev) => (prev ? { ...prev, ...update } : prev));
  };

  const patchList = (
    field: ListField,
    rawValue: string,
    apply: (values: string[]) => Partial<CandidateProfile>,
  ): void => {
    setListTexts((prev) => (prev ? { ...prev, [field]: rawValue } : prev));
    patch(apply(toList(rawValue)));
  };

  const updateExclusion = (id: string, update: Partial<ExclusionRule>): void => {
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            exclusions: prev.exclusions.map((rule) =>
              rule.id === id ? { ...rule, ...update } : rule,
            ),
          }
        : prev,
    );
  };

  const addExclusion = (): void => {
    const id = `custom-${crypto.randomUUID()}`;
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            exclusions: [
              ...prev.exclusions,
              {
                id,
                label: t('profile.exclusions.newLabel'),
                enabled: true,
                hard: true,
                terms: [],
              },
            ],
          }
        : prev,
    );
    setExclusionDrafts((prev) => ({ ...prev, [id]: '' }));
  };

  const removeExclusion = (id: string): void => {
    setProfile((prev) =>
      prev ? { ...prev, exclusions: prev.exclusions.filter((rule) => rule.id !== id) } : prev,
    );
    setExclusionDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const resetExclusion = (id: string, terms: readonly string[]): void => {
    updateExclusion(id, { terms: [...terms] });
    setExclusionDrafts((prev) => ({ ...prev, [id]: terms.join('\n') }));
  };

  const parseExclusionTerms = (value: string): string[] =>
    value
      .split(/[\n,]+/)
      .map((term) => term.trim())
      .filter((term) => term.length > 0);

  const saveProfile = async (): Promise<void> => {
    if (!profile) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...profile,
        exclusions: profile.exclusions
          .map((rule) => ({
            ...rule,
            terms: parseExclusionTerms(exclusionDrafts[rule.id] ?? rule.terms.join('\n')),
          }))
          .filter((rule) => rule.terms.length > 0),
      };
      const saved = await unwrap(window.api.profile.save(payload));
      setProfile(saved);
      setListTexts(listTextsFrom(saved));
      setExclusionDrafts(
        Object.fromEntries(saved.exclusions.map((rule) => [rule.id, rule.terms.join('\n')])),
      );
      setMessage(t('common.saved'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveStackFilter = async (): Promise<void> => {
    if (!evaluation || !stackSettings) return;
    setStackBusy(true);
    setStackMessage('');
    setError('');
    try {
      const saved = await unwrap(
        window.api.evaluation.saveSettings({
          ...evaluation,
          stackFilter: stackSettings,
        }),
      );
      setEvaluation(saved);
      const skillNames = new Set(saved.stackFilter.skills);
      setStackSettings({
        ...saved.stackFilter,
        requiredTechnologies: saved.stackFilter.requiredTechnologies.filter((item) =>
          skillNames.has(item),
        ),
      });
      setStackMessage(t('profile.stackFilter.saved'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setStackBusy(false);
    }
  };

  const pickCv = async (): Promise<void> => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await unwrap(window.api.documents.pickCv());
      setCv(result.status);

      if (result.message) {
        setError(result.message);
      } else if (result.changed) {
        if (result.importedFields.length > 0) {
          const refreshed = await unwrap(window.api.profile.get());
          setProfile(refreshed);
          setListTexts(listTextsFrom(refreshed));
          setMessage(t('profile.resumeImported'));
        } else {
          setMessage(t('profile.resumeImportEmpty'));
        }
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const removeCv = async (): Promise<void> => {
    if (!window.confirm(t('profile.documents.removeConfirm'))) return;
    setBusy(true);
    try {
      const result = await unwrap(window.api.documents.removeCv());
      setCv(result.status);
      setMessage(t('common.saved'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveLetter = async (): Promise<void> => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await unwrap(window.api.documents.saveCoverLetter(letterText));
      setLetter(saved);
      setMessage(t('common.saved'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (loading || !profile || !evaluation || !stackSettings) {
    return (
      <div className="page-stack">
        <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
        <p className="muted">{t('common.loading')}</p>
        {error ? <div className="status-line status-line--error">{error}</div> : null}
      </div>
    );
  }

  return (
    <div className="page-stack">
      <div className="toolbar">
        <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
        <button
          type="button"
          className="button button--primary"
          onClick={() => void saveProfile()}
          disabled={busy}
        >
          {busy ? t('common.saving') : t('profile.saveProfile')}
        </button>
      </div>

      {message ? <div className="status-line status-line--success">{message}</div> : null}
      {error ? <div className="status-line status-line--error">{error}</div> : null}

      <section className="panel">
        <h2 className="panel__title">{t('profile.contacts')}</h2>
        <div className="form-grid">
          <TextField
            label={t('profile.fullName')}
            value={profile.fullName}
            onChange={(value) => patch({ fullName: value })}
          />
          <TextField
            label={t('profile.email')}
            type="email"
            value={profile.email}
            onChange={(value) => patch({ email: value })}
          />
          <TextField
            label={t('profile.phone')}
            value={profile.phone}
            onChange={(value) => patch({ phone: value })}
          />
          <TextField
            label={t('profile.location')}
            value={profile.location}
            onChange={(value) => patch({ location: value })}
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.preferences')}</h2>
        <div className="form-grid">
          <CheckboxesField
            label={t('profile.workFormats')}
            options={WORK_FORMAT_OPTIONS}
            selected={profile.workFormats}
            onToggle={(value) => {
              const format = value as WorkFormat;
              patch({
                workFormats: profile.workFormats.includes(format)
                  ? profile.workFormats.filter((item) => item !== format)
                  : [...profile.workFormats, format],
              });
            }}
          />
          <CheckboxesField
            label={t('profile.employmentTypes')}
            options={EMPLOYMENT_OPTIONS}
            selected={profile.employmentTypes}
            onToggle={(value) => {
              const type = value as EmploymentType;
              patch({
                employmentTypes: profile.employmentTypes.includes(type)
                  ? profile.employmentTypes.filter((item) => item !== type)
                  : [...profile.employmentTypes, type],
              });
            }}
          />
          <TextField
            label={t('profile.desiredTitles')}
            value={listTexts?.desiredTitles ?? toText(profile.desiredTitles)}
            onChange={(value) =>
              patchList('desiredTitles', value, (values) => ({ desiredTitles: values }))
            }
            hint={t('profile.listHint')}
          />
          <CheckboxField
            label={t('profile.allowOfficeOrUnknown')}
            checked={profile.allowOfficeOrUnknown}
            onChange={(checked) => patch({ allowOfficeOrUnknown: checked })}
            hint={t('profile.allowOfficeOrUnknownHint')}
          />
          <SelectField
            label={t('profile.seniority')}
            value={profile.seniority}
            onChange={(value) => patch({ seniority: value })}
            options={SENIORITY_OPTIONS}
            hint={t('profile.seniorityHint')}
          />
          <TextField
            label={t('profile.years')}
            type="number"
            min={0}
            max={80}
            value={profile.yearsExperience === null ? '' : String(profile.yearsExperience)}
            onChange={(value) => patch({ yearsExperience: toNumberOrNull(value) })}
          />
          <TextField
            label={t('profile.english')}
            value={profile.englishLevel}
            onChange={(value) => patch({ englishLevel: value })}
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.technologies')}</h2>
        <div className="form-grid">
          <TextField
            label={t('profile.mainTech')}
            value={listTexts?.mainTechnologies ?? toText(profile.mainTechnologies)}
            onChange={(value) =>
              patchList('mainTechnologies', value, (values) => ({ mainTechnologies: values }))
            }
            hint={t('profile.listHint')}
          />
          <TextField
            label={t('profile.additionalTech')}
            value={listTexts?.additionalTechnologies ?? toText(profile.additionalTechnologies)}
            onChange={(value) =>
              patchList('additionalTechnologies', value, (values) => ({
                additionalTechnologies: values,
              }))
            }
            hint={t('profile.listHint')}
          />
          <TextField
            label={t('profile.cms')}
            value={listTexts?.cmsExperience ?? toText(profile.cmsExperience)}
            onChange={(value) =>
              patchList('cmsExperience', value, (values) => ({ cmsExperience: values }))
            }
            hint={t('profile.listHint')}
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.links')}</h2>
        <div className="form-grid">
          <TextField
            label={t('profile.portfolio')}
            value={profile.portfolioUrl}
            onChange={(value) => patch({ portfolioUrl: value })}
            placeholder="https://"
          />
          <TextField
            label={t('profile.github')}
            value={profile.githubUrl}
            onChange={(value) => patch({ githubUrl: value })}
            placeholder="https://"
          />
          <TextField
            label={t('profile.linkedin')}
            value={profile.linkedinUrl}
            onChange={(value) => patch({ linkedinUrl: value })}
            placeholder="https://"
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.salary')}</h2>
        <div className="form-grid form-grid--3">
          <TextField
            label={t('profile.minSalary')}
            type="number"
            min={0}
            value={profile.minSalary === null ? '' : String(profile.minSalary)}
            onChange={(value) => patch({ minSalary: toNumberOrNull(value) })}
          />
          <TextField
            label={t('profile.currency')}
            value={profile.salaryCurrency}
            onChange={(value) => patch({ salaryCurrency: value })}
            placeholder="USD"
          />
          <SelectField
            label={t('profile.period')}
            value={profile.salaryPeriod}
            onChange={(value) => patch({ salaryPeriod: value as SalaryPeriod })}
            options={PERIOD_OPTIONS}
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.workAuth')}</h2>
        <div className="form-grid">
          <TextField
            label={t('profile.workAuth')}
            value={listTexts?.workAuthorization ?? toText(profile.workAuthorization)}
            onChange={(value) =>
              patchList('workAuthorization', value, (values) => ({ workAuthorization: values }))
            }
            hint={t('profile.listHint')}
          />
          <TextAreaField
            label={t('profile.extra')}
            value={profile.additionalPreferences}
            onChange={(value) => patch({ additionalPreferences: value })}
            hint={t('profile.extraHint')}
            rows={4}
          />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('profile.exclusions.title')}</h2>
        <p className="muted-small">{t('profile.exclusions.hint')}</p>

        <div className="section-stack" style={{ marginTop: 12 }}>
          {profile.exclusions.map((rule) => {
            const builtIn = DEFAULT_EXCLUSION_RULES.find((item) => item.id === rule.id);
            return (
              <div key={rule.id} className="exclusion-card">
                <div className="toolbar">
                  <span className="inline-actions">
                    <Switch
                      checked={rule.enabled}
                      onChange={(checked) => updateExclusion(rule.id, { enabled: checked })}
                      label={rule.label}
                    />
                    {rule.hard ? (
                      <span className="badge badge--warning">{t('profile.exclusions.hard')}</span>
                    ) : null}
                  </span>
                  <span className="inline-actions">
                    {builtIn ? (
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => resetExclusion(rule.id, builtIn.terms)}
                      >
                        {t('profile.exclusions.reset')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => removeExclusion(rule.id)}
                      >
                        {t('profile.exclusions.remove')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="button button--small button--primary"
                      onClick={() => void saveProfile()}
                      disabled={busy}
                    >
                      {busy ? t('common.saving') : t('common.save')}
                    </button>
                  </span>
                </div>

                <TextField
                  label={t('profile.exclusions.label')}
                  value={rule.label}
                  onChange={(value) => updateExclusion(rule.id, { label: value })}
                />

                <TextAreaField
                  label={t('profile.exclusions.terms')}
                  value={exclusionDrafts[rule.id] ?? rule.terms.join('\n')}
                  onChange={(value) =>
                    setExclusionDrafts((prev) => ({ ...prev, [rule.id]: value }))
                  }
                  rows={8}
                />

                {!rule.enabled ? (
                  <div className="warning-box">{t('profile.exclusions.disabledWarning')}</div>
                ) : null}
              </div>
            );
          })}

          <div className="inline-actions">
            <button type="button" className="button button--small" onClick={addExclusion}>
              {t('profile.exclusions.add')}
            </button>
          </div>
        </div>
      </section>

      <StackFilterPanel
        settings={stackSettings}
        onChange={setStackSettings}
        onSave={() => void saveStackFilter()}
        busy={stackBusy}
      />

      {stackMessage ? <div className="status-line status-line--success">{stackMessage}</div> : null}

      <section className="panel">
        <h2 className="panel__title">{t('profile.documents.title')}</h2>

        <div className="doc-grid">
          <div>
            <div className="doc-title">
              <h3 className="panel__title" style={{ marginBottom: 0 }}>
                {t('profile.documents.cv')}
              </h3>
            </div>

            {cv?.metadata ? (
              <>
                <dl className="doc-meta">
                  <dt>{t('profile.documents.fileName')}</dt>
                  <dd>{cv.metadata.originalName}</dd>
                  <dt>{t('profile.documents.size')}</dt>
                  <dd>{formatBytes(cv.metadata.size)}</dd>
                  <dt>{t('profile.documents.updated')}</dt>
                  <dd>{formatDate(cv.metadata.updatedAt)}</dd>
                  <dt>{t('profile.documents.hash')}</dt>
                  <dd className="mono">{cv.metadata.sha256.slice(0, 16)}…</dd>
                </dl>
                {!cv.available ? (
                  <div className="status-line status-line--error">
                    {t('profile.documents.fileMissing')}
                  </div>
                ) : null}
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => void pickCv()}
                  >
                    {t('profile.documents.replace')}
                  </button>
                  <button
                    type="button"
                    className="button button--small button--danger"
                    onClick={() => void removeCv()}
                  >
                    {t('profile.documents.remove')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="muted">{t('profile.documents.cvMissing')}</p>
                <button type="button" className="button" onClick={() => void pickCv()}>
                  {t('profile.documents.choose')}
                </button>
              </>
            )}
          </div>

          <div>
            <div className="doc-title">
              <h3 className="panel__title" style={{ marginBottom: 0 }}>
                {t('profile.documents.coverLetter')}
              </h3>
              {letter?.hash ? (
                <span className="mono muted-small">{letter.hash.slice(0, 10)}…</span>
              ) : null}
            </div>
            <p className="muted-small">{t('profile.documents.coverLetterHint')}</p>

            <div className="section-stack" style={{ marginTop: 10 }}>
              <TextAreaField
                label={t('profile.documents.coverLetter')}
                value={letterText}
                onChange={setLetterText}
                rows={9}
              />
              <div>
                <span className="field__label">{t('profile.documents.preview')}</span>
                <div className="preview-box">
                  {letterText.trim().length > 0 ? letterText : t('profile.documents.letterEmpty')}
                </div>
              </div>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void saveLetter()}
                disabled={busy}
              >
                {t('profile.documents.saveLetter')}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
