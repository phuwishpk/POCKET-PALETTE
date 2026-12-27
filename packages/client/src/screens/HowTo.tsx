import { DEFAULT_SETTINGS } from '@pocket-palette/core';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { go } from '../router';
import { Btn, ScreenHeader } from '../ui/controls';
import { PICTURES } from './HowToPictures';

const LAST = PICTURES.length;

/** How to play, one step at a time: a picture with arrows to what matters, and a sentence or two. */
export function HowTo() {
  const [step, setStep] = useState(1);
  const Shown = PICTURES[step - 1]!;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') setStep((now) => Math.min(LAST, now + 1));
      if (e.key === 'ArrowLeft') setStep((now) => Math.max(1, now - 1));
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <main class="screen">
      <div class="page page--wide">
        <ScreenHeader title="HOW TO PLAY" sub={t('how.sub')} back="/" />
        <div class="guide">
          <Shown />
          <div class="guide__side">
            <section class="guide__text" aria-live="polite">
              <span class="guide__n" aria-hidden="true">
                {step}
              </span>
              <h2 class="guide__title">{t(`how.${step}.title`)}</h2>
              <p class="guide__body">{t(`how.${step}`, { n: DEFAULT_SETTINGS.caller })}</p>
            </section>
            <div class="guide__nav">
              <Btn thai disabled={step === 1} onClick={() => setStep(step - 1)}>
                {t('how.back')}
              </Btn>
              <span class="guide__at" role="img" aria-label={t('how.step', { n: step, of: LAST })}>
                {step}/{LAST}
              </span>
              {/* One button all the way through, so the keyboard stays on it; on the last step it leads out. */}
              <Btn kind="solid" thai onClick={() => (step === LAST ? go('/') : setStep(step + 1))}>
                {t(step === LAST ? 'how.done' : 'how.next')}
              </Btn>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
