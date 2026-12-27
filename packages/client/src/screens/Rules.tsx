import { PALETTES, PRESETS, RULE_PRESETS, cellColor, cellOf, gridOf, presetOf } from '@pocket-palette/core';
import type { Mode, Preset, Settings } from '@pocket-palette/core';
import { todayKey } from '../daily/store';
import { t } from '../i18n';
import { to } from '../router';
import { Btn, RingDiagram, Row, ScreenHeader, Segmented, Stepper } from '../ui/controls';
import { GoalCard } from '../ui/GoalCard';

/**
 * Every rule that can be changed, in every kind of game. The screen only proposes: `onChange` owns the settings.
 * `readOnly`: the rules are someone else's to set, and are only shown.
 * `shared`: some players in the room sit at one device.
 */
export function Rules(p: { settings: Settings; mode: Mode; onChange: (patch: Partial<Settings>) => void; back: string; readOnly?: boolean; shared?: boolean }) {
  const { settings, mode, onChange, back } = p;
  const locked = p.readOnly === true;
  const { bull, near, far, caller, clues, place, stack, timer, cart, palette, teams, daily } = settings;
  /** What placing together comes to, where that is not plain from its name. */
  const notes = place === 'together' ? [...(mode === 'local' || p.shared === true ? ['rules.secret'] : []), ...(stack === 'forbid' ? ['rules.race'] : [])] : [];
  const previewGrid = gridOf('M');
  const previewCells = [1, 5, 9, 13, 17, 21].map((col) => cellOf(previewGrid, col, 5));
  const currentPreset = presetOf(settings);

  return (
    <main class="screen">
      <div class="page page--split">
        <ScreenHeader title="RULES" sub={t('rules.sub')} back={back} />
        {locked && (
          <p class="note note--alert" role="status">
            {t('rules.readonly')}
          </p>
        )}

        <div class="split">
          <div class="split__col">
            <section class="card palrow">
              <div class="row__text">
                <h2 class="row__label">PRESET</h2>
                <span class="row__hint">{t('rules.preset')}</span>
              </div>
              <Segmented
                label={t('rules.preset')}
                value={(currentPreset ?? '') as Preset}
                disabled={locked}
                fill
                options={PRESETS.map((value) => ({ value, text: t(`rules.preset.${value}`), thai: true }))}
                onPick={(value) => onChange(RULE_PRESETS[value])}
              />
              <Row label="DAILY" hint={t('rules.daily')}>
                <Segmented
                  label={t('rules.daily')}
                  value={daily !== null ? 'on' : 'off'}
                  disabled={locked}
                  options={[
                    { value: 'off', text: t('rules.daily.off'), thai: true },
                    { value: 'on', text: t('rules.daily.on'), thai: true },
                  ]}
                  onPick={(value) => onChange({ daily: value === 'on' ? todayKey() : null })}
                />
              </Row>
            </section>

            <GoalCard goal={settings.goal} hint={t('goal.hint.rules')} locked={locked} onChange={(goal) => onChange({ goal })} />

            <section class="card">
              <div class="row__text">
                <h2 class="row__label">POINTS</h2>
                <span class="row__hint">{t('rules.points')}</span>
              </div>
              <div class="points points--edit">
                <RingDiagram bull={bull} near={near} far={far} />
                <div class="points__steps">
                  <Row label="BULL" hint={t('rules.bull')}>
                    <Stepper value={bull} label="BULL" canDec={!locked && bull > near + 1} canInc={!locked && bull < 9} onDec={() => onChange({ bull: bull - 1 })} onInc={() => onChange({ bull: bull + 1 })} />
                  </Row>
                  <Row label="NEAR" hint={t('rules.near')}>
                    <Stepper value={near} label="NEAR" canDec={!locked && near > far} canInc={!locked && near < bull - 1} onDec={() => onChange({ near: near - 1 })} onInc={() => onChange({ near: near + 1 })} />
                  </Row>
                  <Row label="FAR" hint={t('rules.far')}>
                    <Stepper value={far} label="FAR" canDec={!locked && far > 0} canInc={!locked && far < near} onDec={() => onChange({ far: far - 1 })} onInc={() => onChange({ far: far + 1 })} />
                  </Row>
                </div>
              </div>
            </section>
          </div>

          <div class="split__col">
            <section class="card rows">
              <Row label="CALLER" hint={t('rules.caller')}>
                <Segmented
                  label={t('rules.caller')}
                  value={caller}
                  disabled={locked}
                  options={[
                    { value: 0, text: '0' },
                    { value: 1, text: '+1' },
                    { value: 2, text: '+2' },
                  ]}
                  onPick={(value) => onChange({ caller: value })}
                />
              </Row>
              <Row label="CLUES" hint={t('rules.clues')}>
                <Segmented
                  label={t('rules.clues')}
                  value={clues}
                  disabled={locked}
                  options={[
                    { value: 1, text: '1' },
                    { value: 2, text: '2' },
                  ]}
                  onPick={(value) => onChange({ clues: value })}
                />
              </Row>
              <Row label="PLACE" hint={t('rules.place')}>
                <Segmented
                  label={t('rules.place')}
                  value={place}
                  disabled={locked}
                  options={[
                    { value: 'turns', text: t('rules.place.turns'), thai: true },
                    { value: 'together', text: t('rules.place.together'), thai: true },
                  ]}
                  onPick={(value) => onChange({ place: value })}
                />
              </Row>
              <Row label="STACK" hint={t('rules.stack')}>
                <Segmented
                  label={t('rules.stack')}
                  value={stack}
                  disabled={locked}
                  options={[
                    { value: 'allow', text: t('rules.stack.allow'), thai: true },
                    { value: 'forbid', text: t('rules.stack.forbid'), thai: true },
                  ]}
                  onPick={(value) => onChange({ stack: value })}
                />
              </Row>
              <Row label="TIMER" hint={t('rules.timer')}>
                <Segmented
                  label={t('rules.timer')}
                  value={timer}
                  disabled={locked}
                  options={[
                    { value: 0, text: 'OFF' },
                    { value: 30, text: '30S' },
                    { value: 60, text: '60S' },
                  ]}
                  onPick={(value) => onChange({ timer: value })}
                />
              </Row>
              <Row label="TEAMS" hint={t('rules.teams')}>
                <Segmented
                  label={t('rules.teams')}
                  value={teams}
                  disabled={locked}
                  options={[
                    { value: 'off', text: t('rules.teams.off'), thai: true },
                    { value: 'two', text: t('rules.teams.two'), thai: true },
                  ]}
                  onPick={(value) => onChange({ teams: value })}
                />
              </Row>
              <Row label="CART" hint={t('rules.cart')}>
                <Segmented
                  label={t('rules.cart')}
                  value={cart}
                  disabled={locked}
                  options={[
                    { value: 'S', text: 'S 16x8' },
                    { value: 'M', text: 'M 24x12' },
                  ]}
                  onPick={(value) => onChange({ cart: value })}
                />
              </Row>
              <div class="palrow">
                <div class="palrow__head">
                  <div class="row__text">
                    <span class="row__label">PALETTE</span>
                    <span class="row__hint">{t('rules.palette')}</span>
                  </div>
                  <span class="palstrip" aria-hidden="true">
                    {previewCells.map((c) => (
                      <i key={c} style={`background:${cellColor(previewGrid, c, palette)}`} />
                    ))}
                  </span>
                </div>
                <Segmented
                  label={t('rules.palette')}
                  value={palette}
                  disabled={locked}
                  fill
                  options={PALETTES.map((value) => ({ value, text: t(`rules.palette.${value}`), thai: true }))}
                  onPick={(value) => onChange({ palette: value })}
                />
              </div>
            </section>

            {notes.map((key) => (
              <p class="note" key={key}>
                {t(key)}
              </p>
            ))}
          </div>
        </div>

        <div class="page__end page__end--fill">
          <Btn kind="solid" big raised href={to(back)}>
            OK
            <span class="btn__note">{t(locked ? 'rules.ok.back' : 'rules.ok')}</span>
          </Btn>
        </div>
      </div>
    </main>
  );
}
