import { useState, type ReactElement } from 'react';
import type { StackFilterSettings } from '@ai-vacancy-hunter/domain';
import { Switch } from '@/components/Switch';
import { t } from '@/i18n';

interface StackFilterPanelProps {
  settings: StackFilterSettings;
  onChange: (settings: StackFilterSettings) => void;
  onSave: () => void;
  busy: boolean;
}

function withUnique(list: string[], value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return list;
  if (list.some((item) => item.toLowerCase() === trimmed.toLowerCase())) return list;
  return [...list, trimmed];
}

function removeAt(list: string[], index: number): string[] {
  return list.filter((_, itemIndex) => itemIndex !== index);
}

function replaceAt(list: string[], index: number, value: string): string[] {
  return list.map((item, itemIndex) => (itemIndex === index ? value : item));
}

export function StackFilterPanel({
  settings,
  onChange,
  onSave,
  busy,
}: StackFilterPanelProps): ReactElement {
  const [newSkill, setNewSkill] = useState('');
  const [newUndesirable, setNewUndesirable] = useState('');

  const patch = (update: Partial<StackFilterSettings>): void => {
    onChange({ ...settings, ...update });
  };

  const addSkill = (): void => {
    const next = withUnique(settings.skills, newSkill);
    if (next === settings.skills) return;
    patch({ skills: next });
    setNewSkill('');
  };

  const renameSkill = (index: number, value: string): void => {
    const oldValue = settings.skills[index] ?? '';
    const skills = replaceAt(settings.skills, index, value);
    const requiredTechnologies = settings.requiredTechnologies.map((item) =>
      item === oldValue ? value : item,
    );
    patch({ skills, requiredTechnologies });
  };

  const removeSkill = (index: number): void => {
    const removed = settings.skills[index];
    patch({
      skills: removeAt(settings.skills, index),
      requiredTechnologies: settings.requiredTechnologies.filter((item) => item !== removed),
    });
  };

  const toggleRequired = (technology: string): void => {
    const exists = settings.requiredTechnologies.includes(technology);
    patch({
      requiredTechnologies: exists
        ? settings.requiredTechnologies.filter((item) => item !== technology)
        : [...settings.requiredTechnologies, technology],
    });
  };

  const addUndesirable = (): void => {
    const next = withUnique(settings.undesirableTechnologies, newUndesirable);
    if (next === settings.undesirableTechnologies) return;
    patch({ undesirableTechnologies: next });
    setNewUndesirable('');
  };

  return (
    <section className="panel">
      <div className="toolbar">
        <h2 className="panel__title" style={{ marginBottom: 0 }}>
          {t('profile.stackFilter.title')}
        </h2>
        <button type="button" className="button button--primary" onClick={onSave} disabled={busy}>
          {busy ? t('common.saving') : t('common.save')}
        </button>
      </div>
      <p className="muted-small">{t('profile.stackFilter.hint')}</p>
      <div style={{ marginTop: 10 }}>
        <Switch
          checked={settings.enabled}
          onChange={(checked) => patch({ enabled: checked })}
          label={t('profile.stackFilter.enabled')}
        />
      </div>

      <div className="stack-filter-grid" style={{ marginTop: 16 }}>
        <div className="stack-filter-column">
          <h3 className="stack-filter-column__title">{t('profile.stackFilter.skills')}</h3>
          <p className="muted-small">{t('profile.stackFilter.skillsHint')}</p>
          <div className="section-stack" style={{ marginTop: 10 }}>
            {settings.skills.map((skill, index) => (
              <div key={`${skill}-${index}`} className="stack-filter-row">
                <input
                  className="input"
                  value={skill}
                  aria-label={t('profile.stackFilter.skills')}
                  onChange={(event) => renameSkill(index, event.target.value)}
                  onBlur={() => {
                    if (!skill.trim()) removeSkill(index);
                  }}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeSkill(index)}
                  title={t('profile.stackFilter.remove')}
                  aria-label={t('profile.stackFilter.remove')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="stack-filter-add">
            <input
              className="input"
              value={newSkill}
              placeholder={t('profile.stackFilter.addPlaceholder')}
              onChange={(event) => setNewSkill(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addSkill();
                }
              }}
            />
            <button type="button" className="button button--small" onClick={addSkill}>
              {t('profile.stackFilter.add')}
            </button>
          </div>
        </div>

        <div className="stack-filter-column">
          <h3 className="stack-filter-column__title">{t('profile.stackFilter.required')}</h3>
          <p className="muted-small">{t('profile.stackFilter.requiredHint')}</p>
          <div className="section-stack" style={{ marginTop: 10 }}>
            {settings.skills.length === 0 ? (
              <p className="muted-small">{t('profile.stackFilter.emptySkills')}</p>
            ) : (
              settings.skills
                .filter((skill) => skill.trim().length > 0)
                .map((skill) => (
                  <label key={skill} className="stack-filter-check">
                    <input
                      type="checkbox"
                      checked={settings.requiredTechnologies.includes(skill)}
                      onChange={() => toggleRequired(skill)}
                    />
                    <span>{skill}</span>
                  </label>
                ))
            )}
          </div>
        </div>

        <div className="stack-filter-column">
          <h3 className="stack-filter-column__title">{t('profile.stackFilter.undesirable')}</h3>
          <p className="muted-small">{t('profile.stackFilter.undesirableHint')}</p>
          <div className="section-stack" style={{ marginTop: 10 }}>
            {settings.undesirableTechnologies.map((technology, index) => (
              <div key={`${technology}-${index}`} className="stack-filter-row">
                <input
                  className="input"
                  value={technology}
                  aria-label={t('profile.stackFilter.undesirable')}
                  onChange={(event) =>
                    patch({
                      undesirableTechnologies: replaceAt(
                        settings.undesirableTechnologies,
                        index,
                        event.target.value,
                      ),
                    })
                  }
                  onBlur={() => {
                    if (!technology.trim()) {
                      patch({
                        undesirableTechnologies: removeAt(settings.undesirableTechnologies, index),
                      });
                    }
                  }}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() =>
                    patch({
                      undesirableTechnologies: removeAt(settings.undesirableTechnologies, index),
                    })
                  }
                  title={t('profile.stackFilter.remove')}
                  aria-label={t('profile.stackFilter.remove')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="stack-filter-add">
            <input
              className="input"
              value={newUndesirable}
              placeholder={t('profile.stackFilter.addPlaceholder')}
              onChange={(event) => setNewUndesirable(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addUndesirable();
                }
              }}
            />
            <button type="button" className="button button--small" onClick={addUndesirable}>
              {t('profile.stackFilter.add')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
