import { t } from '../i18n';
import { prefs, setPref } from '../prefs';
import { Row, ScreenHeader, Segmented } from '../ui/controls';

export function Options() {
  const { sound, lang, flat } = prefs.value;
  return (
    <main class="screen">
      <div class="page">
        <ScreenHeader title="OPTIONS" sub={t('opt.sub')} back="/" />
        <section class="card rows">
          <Row label="SOUND" hint={t('opt.sound')}>
            <Segmented
              label={t('sound')}
              value={sound ? 'on' : 'off'}
              options={[
                { value: 'on', text: 'ON' },
                { value: 'off', text: 'OFF' },
              ]}
              onPick={(value) => setPref({ sound: value === 'on' })}
            />
          </Row>
          <Row label="LANGUAGE" hint={t('opt.lang')}>
            <Segmented
              label={t('language')}
              value={lang}
              options={[
                { value: 'th', text: 'TH' },
                { value: 'en', text: 'EN' },
              ]}
              onPick={(value) => setPref({ lang: value })}
            />
          </Row>
          <Row label="VIEW" hint={t('opt.view')}>
            <Segmented
              label={t('opt.view.label')}
              value={flat ? '2d' : '3d'}
              options={[
                { value: '3d', text: '3D' },
                { value: '2d', text: '2D' },
              ]}
              onPick={(value) => setPref({ flat: value === '2d' })}
            />
          </Row>
        </section>
      </div>
    </main>
  );
}
