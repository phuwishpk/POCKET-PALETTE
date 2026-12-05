import { cellColor, cellLabel, checkClue, gridOf } from '@pocket-palette/core';
import type { ErrorCode, View } from '@pocket-palette/core';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { Btn, Chip } from '../ui/controls';
import { PegSprite } from '../ui/Peg';

/**
 * One shared device: hand it to the caller, who alone may look.
 * `pick`: hold to see three colours, let go, choose one by its number, and optionally type the first clue.
 * `clue1` / `clue2`: hold to see the target again, and optionally type the clue.
 *
 * `secret` is the game as the caller sees it. It is only read while the hold button is down:
 * with the button up, neither a colour nor a cell label of the target is anywhere on the page.
 */
export function Handoff(p: {
  view: View;
  secret: View;
  step: 'pick' | 'clue1' | 'clue2';
  onPick: (index: number) => ErrorCode | null;
  onClue: (text: string) => ErrorCode | null;
}) {
  const [peek, setPeek] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [text, setText] = useState('');

  // Switching to another app with a finger still down must not leave the colours showing.
  useEffect(() => {
    const cover = (): void => setPeek(false);
    addEventListener('blur', cover);
    document.addEventListener('visibilitychange', cover);
    return () => {
      removeEventListener('blur', cover);
      document.removeEventListener('visibilitychange', cover);
    };
  }, []);

  const round = p.view.round;
  const caller = round ? p.view.players.find((player) => player.id === round.callerId) : undefined;
  if (!round || !caller) return null;

  const grid = gridOf(p.view.settings.cart);
  const picking = p.step === 'pick';
  const n = p.step === 'clue2' ? 2 : 1;
  const clueOk = checkClue(text, n, false) !== null;
  const tooManyWords = text.trim().split(/\s+/).filter(Boolean).length > n;
  const ready = clueOk && (!picking || pick !== null);

  const target = p.secret.round?.target ?? null;
  const hidden: number[] = picking ? (p.secret.round?.options ?? []) : target === null ? [] : [target];
  const slots = picking ? [0, 1, 2] : [0];

  const cover = (): void => setPeek(false);
  const go = (): void => {
    if (!ready) return;
    if (picking && p.onPick(pick!) !== null) return;
    p.onClue(text);
  };

  return (
    <main class="screen">
      <div class="page hand">
        <header class="chips">
          {p.view.mode === 'local' && <Chip kind="solid">PASS &amp; PLAY</Chip>}
          <Chip>ROUND {round.n}</Chip>
          <span class="hand__rule">
            <Chip kind="moss" thai>
              {t(`stack.${p.view.settings.stack}`)}
            </Chip>
          </span>
        </header>

        <div class="hand__who">
          <PegSprite shape={caller.shape} art={caller.art} u={7} />
          <span class="hand__to">{t('hand.to')}</span>
          <h1 class="hand__name" style={`--len:${Math.max(4, [...caller.name].length)}`}>
            {caller.name}
          </h1>
          <p class="hand__lead">{picking ? t('hand.pick.lead') : t('hand.clue.lead', { n })}</p>
          {p.step === 'clue2' && round.clues[0] ? <p class="note">{t('hand.clue1.was', { clue: round.clues[0] })}</p> : null}
        </div>

        <div class="hand__do">
          <section class="card card--raised">
            <h2 class="card__title">{picking ? t('hand.options') : t('hand.target')}</h2>
            <div class={`slots${picking ? '' : ' slots--one'}`}>
              {slots.map((i) => {
                const cell = peek ? hidden[i] : undefined;
                return (
                  <div class={`slot${picking && pick === i ? ' slot--picked' : ''}`} style={cell === undefined ? undefined : `background:${cellColor(grid, cell)}`}>
                    {picking && (
                      <span class="slot__n" aria-hidden="true">
                        {i + 1}
                      </span>
                    )}
                    <span class={`slot__label${cell === undefined ? '' : ' slot__label--open'}`} data-testid={picking ? `option-${i + 1}` : 'target'}>
                      {cell === undefined ? '?' : cellLabel(grid, cell)}
                    </span>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              class={`hold${peek ? ' hold--on' : ''}`}
              data-quiet
              onPointerDown={(e) => {
                if (e.button === 0) setPeek(true);
              }}
              onPointerUp={cover}
              onPointerLeave={cover}
              onPointerCancel={cover}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  setPeek(true);
                  e.preventDefault();
                }
              }}
              onKeyUp={cover}
              onBlur={cover}
              onContextMenu={(e) => e.preventDefault()}
            >
              {peek ? t('hand.release') : t('hand.hold')}
            </button>
          </section>

          {picking && (
            <div class="hand__pick">
              <span class="note" id="hand-pick">
                {t('hand.pick')}
              </span>
              <div class="seg seg--fill seg--big" role="group" aria-labelledby="hand-pick">
                {slots.map((i) => (
                  <button type="button" class="seg__btn" aria-label={t('hand.pick.n', { n: i + 1 })} aria-pressed={pick === i ? 'true' : 'false'} onClick={() => setPick(i)}>
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label class="field">
            <span class="field__label">{t(`hand.clue.${n}`)}</span>
            <input
              class="field__input"
              type="text"
              value={text}
              aria-invalid={clueOk ? undefined : 'true'}
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck={false}
              enterkeyhint="done"
              onInput={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          </label>
          {!clueOk && (
            <p class="note note--alert" role="status">
              {tooManyWords ? t(`hand.clue.bad.${n}`) : t('hand.clue.long')}
            </p>
          )}

          <div class="page__end page__end--fill">
            <Btn kind="solid" big raised thai disabled={!ready} onClick={go}>
              {picking ? (pick === null ? t('hand.ready.pick') : t('hand.ready')) : t('hand.go', { n })}
            </Btn>
            <p class="note hand__say">{t(`hand.say.${n}`)}</p>
          </div>
        </div>
      </div>
    </main>
  );
}
