import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, useTranslation } from 'react-i18next';

import i18n, { SUPPORTED_LOCALES } from '../i18n';
import { AppearanceProvider, THEME_IDS, useAppearance } from '../context/AppearanceContext';
import { AppButton, Badge, DataValue, DegradedState, EmptyState, ErrorState, LoadingState, ProvenancePanel } from '../components/ui';

export function Showcase() {
  const { t } = useTranslation();
  const appearance = useAppearance();
  const [locale, setLocale] = useState(i18n.resolvedLanguage || 'en');

  const changeLocale = async (next: string) => {
    await i18n.changeLanguage(next);
    setLocale(next);
  };

  return (
    <main className="min-h-screen min-w-0 bg-surface-base p-4 text-content-primary sm:p-8">
      <header className="mb-6 rounded-xl border border-line bg-surface-raised p-4">
        <h1 className="font-serif text-2xl font-bold text-primary">{t('foundation.showcase.title')}</h1>
        <p className="mt-1 text-sm text-content-secondary">{t('foundation.showcase.description')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {THEME_IDS.map((theme) => (
            <AppButton key={theme} size="sm" variant={appearance.theme === theme ? 'primary' : 'secondary'} onClick={() => appearance.setTheme(theme)}>
              {theme}
            </AppButton>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {SUPPORTED_LOCALES.map((supported) => (
            <AppButton key={supported} size="sm" variant={locale === supported ? 'primary' : 'secondary'} onClick={() => void changeLocale(supported)}>
              {supported}
            </AppButton>
          ))}
        </div>
      </header>

      <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="min-w-0 rounded-xl border border-line bg-surface-raised p-4">
          <h2 className="text-lg font-semibold">{t('foundation.showcase.dataValues')}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <DataValue label={t('foundation.showcase.known')} value={1234.5} />
            <DataValue label={t('foundation.showcase.zero')} value={0} />
            <DataValue label={t('foundation.showcase.false')} value={false} />
            <DataValue state="verified-none" evidence={['Explicit empty provider field']} />
            <DataValue state="missing-at-source" reason={t('foundation.dataValue.missingReason')} evidence={['Missing source metadata']} />
            <DataValue state="not-yet-recovered" />
            <DataValue state="conflicting" observations={[
              { value: 10, source: 'Provider A' },
              { value: 12, source: 'Provider B' },
              { value: 12, source: 'Provider B mirror' },
            ]} />
            <DataValue state="not-applicable" />
            <DataValue state="loading" />
            <DataValue state="error" action={<AppButton size="sm" variant="secondary">{t('foundation.showcase.retryDemo')}</AppButton>} />
            <DataValue state="unavailable" reason={t('foundation.dataValue.missingReason')} />
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-line bg-surface-raised p-4">
          <h2 className="text-lg font-semibold">{t('foundation.showcase.provenance')}</h2>
          <div className="mt-4 space-y-3">
            <ProvenancePanel defaultOpen metadata={{
              origin: t('foundation.showcase.providerA'),
              verification: t('foundation.showcase.verification'),
              publication: t('foundation.showcase.publication'),
              freshness: t('foundation.showcase.freshness'),
              confidence: 0,
            }} />
            <ProvenancePanel metadata={{ origin: t('foundation.showcase.partialFixture'), confidence: undefined }} />
            <ProvenancePanel variant="preview" metadata={{
              origin: t('foundation.showcase.providerA'),
              observedAt: '2026-12-07T12:00:00Z',
            }} />
            <ProvenancePanel variant="card" hasException metadata={{
              origin: t('foundation.showcase.providerA'),
              verification: t('foundation.showcase.verification'),
              publication: t('foundation.showcase.publication'),
              freshness: t('foundation.showcase.freshness'),
              confidence: 0,
            }} />
            <ProvenancePanel
              variant="field"
              metadata={{ origin: t('foundation.showcase.partialFixture') }}
              entityMetadata={{ origin: t('foundation.showcase.providerA') }}
            />
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-line bg-surface-raised p-4">
          <h2 className="text-lg font-semibold">{t('foundation.showcase.feedback')}</h2>
          <div className="mt-4 space-y-3">
            <EmptyState title={t('foundation.showcase.emptyTitle')} description={t('foundation.showcase.emptyDescription')} action={<Badge>{t('foundation.showcase.demoFixture')}</Badge>} />
            <LoadingState title={t('foundation.showcase.loading')} />
            <ErrorState title={t('foundation.showcase.errorTitle')} description={t('foundation.showcase.errorDescription')} action={<AppButton size="sm" variant="danger">{t('foundation.showcase.retry')}</AppButton>} />
            <DegradedState title={t('foundation.showcase.degradedTitle')} description={t('foundation.showcase.degradedDescription')} />
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-line bg-surface-raised p-4">
          <h2 className="text-lg font-semibold">{t('foundation.showcase.compact')}</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <DataValue value={0} variant="compact" />
            <DataValue value={false} variant="compact" />
            <DataValue state="unavailable" reason={t('foundation.dataValue.missingReason')} variant="compact" />
            <DataValue
              state="conflicting"
              variant="compact"
              observations={[
                { value: 10, source: 'Provider A' },
                { value: 12, source: 'Provider B' },
              ]}
            />
            <Badge tone="warning">{t('foundation.showcase.demoFixture')}</Badge>
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-line bg-surface-raised p-4">
          <h2 className="text-lg font-semibold">{t('foundation.showcase.typography')}</h2>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm text-content-secondary">Entity Names (R8 Georgia)</p>
              <h3 className="font-entity text-2xl font-bold text-primary">Acolyte of the Cult Soul Core</h3>
            </div>
            <div>
              <p className="text-sm text-content-secondary">Section Titles (Inter)</p>
              <h2 className="text-lg font-semibold">Quest Complete</h2>
            </div>
            <div>
              <p className="text-sm text-content-secondary">Page Headings (Cinzel)</p>
              <h1 className="font-heading text-2xl font-bold">Tibiahub Cyclopedia</h1>
            </div>
            <div>
              <p className="text-sm text-content-secondary">Body Text (Inter)</p>
              <p>The design system preserves natural entity-name capitalization and uses approved serif hierarchy for reading surfaces.</p>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <I18nextProvider i18n={i18n}>
      <AppearanceProvider>
        <Showcase />
      </AppearanceProvider>
    </I18nextProvider>,
  );
}
