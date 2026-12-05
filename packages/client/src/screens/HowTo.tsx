import { DEFAULT_SETTINGS } from '@pocket-palette/core';
import { t } from '../i18n';
import { to } from '../router';
import { Btn, Chip, RingDiagram, ScreenHeader } from '../ui/controls';

const STEPS = [1, 2, 3, 4, 5];

export function HowTo() {
  const { bull, near, far, caller } = DEFAULT_SETTINGS;
  return (
    <main class="screen">
      <div class="page page--wide">
        <ScreenHeader title="HOW TO PLAY" sub={t('how.sub')} back="/" />
        <div class="how">
          <ol class="steps" role="list">
            {STEPS.map((n) => (
              <li class="step">
                <span class="step__n" aria-hidden="true">
                  {n}
                </span>
                <span>{t(`how.${n}`)}</span>
              </li>
            ))}
          </ol>

          <section class="card card--raised">
            <h2 class="card__title">{t('how.points')}</h2>
            <div class="points">
              <RingDiagram bull={bull} near={near} far={far} />
              <ul class="legend" role="list">
                <li class="legend__row">
                  <Chip kind="solid">BULL</Chip>
                  <span class="legend__pts">+{bull}</span>
                  {t('how.bull')}
                </li>
                <li class="legend__row">
                  <Chip kind="moss">NEAR</Chip>
                  <span class="legend__pts">+{near}</span>
                  {t('how.near')}
                </li>
                <li class="legend__row">
                  <Chip kind="leaf">FAR</Chip>
                  <span class="legend__pts">+{far}</span>
                  {t('how.far')}
                </li>
              </ul>
            </div>
            <p class="note">{t('how.caller', { n: caller })}</p>
            <p class="note">{t('how.stack')}</p>
          </section>
        </div>
        <div class="page__end">
          <Btn kind="solid" raised href={to('/')}>
            OK
          </Btn>
        </div>
      </div>
    </main>
  );
}
