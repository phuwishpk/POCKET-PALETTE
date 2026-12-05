import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { clearGame, game } from '../local/store';
import { prefs, setPref } from '../prefs';
import { Row, ScreenHeader, Segmented } from '../ui/controls';

/** Deleting a game cannot be undone, so it takes two presses. Looking away from the button disarms it. */
function ClearSave() {
  const [armed, setArmed] = useState(false);
  const none = game.value === null;
  const press = (): void => {
    if (!armed) return setArmed(true);
    clearGame();
    setArmed(false);
  };
  return (
    <>
      <button type="button" class="toggle" aria-label={t('opt.save.label')} aria-pressed={armed ? 'true' : 'false'} disabled={none} onClick={press} onBlur={() => setArmed(false)}>
        {none ? 'NONE' : armed ? 'SURE?' : 'CLEAR'}
      </button>
      <span class="sr-only" role="status">
        {none ? t('opt.save.none') : armed ? t('opt.save.sure') : ''}
      </span>
    </>
  );
}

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
          <Row label="SAVED GAME" hint={t('opt.save')}>
            <ClearSave />
          </Row>
        </section>
      </div>
    </main>
  );
}
