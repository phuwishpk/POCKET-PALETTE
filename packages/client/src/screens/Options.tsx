import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { clearGame, game } from '../local/store';
import { MUSIC_STYLES, prefs, setPref } from '../prefs';
import { Row, ScreenHeader, Segmented } from '../ui/controls';
import { ViewSwitch } from '../ui/ViewSwitch';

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
  const { sound, music, lang } = prefs.value;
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
          <Row label="MUSIC" hint={t('opt.music')}>
            <Segmented
              label={t('music')}
              value={music}
              options={MUSIC_STYLES.map((value) => ({ value, text: t(`music.${value}`), thai: value === 'off' }))}
              onPick={(value) => setPref({ music: value })}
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
            <ViewSwitch />
          </Row>
          <Row label="SAVED GAME" hint={t('opt.save')}>
            <ClearSave />
          </Row>
        </section>
      </div>
    </main>
  );
}
