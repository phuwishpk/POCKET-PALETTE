import { MAX_PLAYERS, MIN_PLAYERS, SHAPES, checkName } from '@pocket-palette/core';
import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { clipName, game, patchSettings, patchSetup, seatProblems, setup, setupProblem, startGame } from '../local/store';
import { go, to } from '../router';
import { Arrow, Btn, Row, ScreenHeader, Stepper } from '../ui/controls';
import { GoalCard } from '../ui/GoalCard';
import { PegSprite } from '../ui/Peg';

/** Who plays and to how many points, before a game on one shared device. */
export function PassSetup() {
  const draft = setup.value;
  const { count, names, shapes, arts, teams, settings } = draft;
  const problems = seatProblems(draft);
  const problem = setupProblem(draft);
  const teamsOn = settings.teams === 'two';
  const unfinished = game.value !== null && game.value.phase !== 'gameover';

  const rename = (seat: number, input: HTMLInputElement): void => {
    const name = clipName(input.value);
    // The field shows exactly what is kept, also when the ninth character changed nothing in the draft.
    if (input.value !== name) input.value = name;
    patchSetup({ names: names.map((old, i) => (i === seat ? name : old)) });
  };

  /** A new game throws the unfinished one away for good, so then START takes two presses. */
  const [armed, setArmed] = useState(false);
  const start = (): void => {
    if (unfinished && !armed) return setArmed(true);
    if (startGame()) go('/play');
  };
  /** Turning to anything else on the screen takes the question back. */
  const elsewhere = (e: Event): void => {
    if (armed && !(e.target instanceof Element && e.target.closest('.setup__start'))) setArmed(false);
  };

  return (
    <main class="screen">
      <div class="page" onFocusIn={elsewhere} onPointerDown={elsewhere}>
        <ScreenHeader title="PASS & PLAY" sub={t('setup.sub')} back="/" />

        <GoalCard goal={settings.goal} hint={t('goal.hint')} onChange={(goal) => patchSettings({ goal })} />

        <section class="setup__players">
          <Row label="PLAYERS" hint={t('setup.players')}>
            <Stepper
              value={count}
              label={t('setup.count')}
              canDec={count > MIN_PLAYERS}
              canInc={count < MAX_PLAYERS}
              onDec={() => patchSetup({ count: count - 1 })}
              onInc={() => patchSetup({ count: count + 1 })}
            />
          </Row>
          <ul class="seats" role="list" aria-label={t('setup.seats')}>
            {SHAPES.map((_, seat) =>
              seat < count ? (
                <li class="seat" key={seat}>
                  <a
                    class="seat__peg"
                    href={to(`/setup/peg/${seat + 1}`)}
                    aria-label={t('setup.peg', { name: checkName(names[seat]) ?? t('setup.seat', { n: seat + 1 }) }) + (arts[seat] ? t('setup.peg.own') : '')}
                  >
                    <span class="peg-tile">
                      <PegSprite shape={shapes[seat]!} art={arts[seat]} u={2} />
                    </span>
                  </a>
                  <input
                    class="seat__name"
                    type="text"
                    value={names[seat]}
                    aria-label={t('setup.name', { n: seat + 1 })}
                    aria-invalid={problems[seat] ? 'true' : undefined}
                    autocomplete="off"
                    autocapitalize="characters"
                    autocorrect="off"
                    spellcheck={false}
                    enterkeyhint="done"
                    onInput={(e) => {
                      // Let a composing keyboard finish its character before the name is clipped.
                      if (!(e as InputEvent).isComposing) rename(seat, e.currentTarget);
                    }}
                    onCompositionEnd={(e) => rename(seat, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                  />
                  {teamsOn && (
                    <button
                      type="button"
                      class={`lseat__team lseat__team--${teams[seat]}`}
                      aria-label={t('lobby.team.swap', { name: checkName(names[seat]) ?? t('setup.seat', { n: seat + 1 }) })}
                      onClick={() => patchSetup({ teams: teams.map((old, i) => (i === seat ? (old === 'A' ? 'B' : 'A') : old)) })}
                    >
                      {teams[seat]}
                    </button>
                  )}
                </li>
              ) : (
                <li class="seat seat--empty" key={seat}>
                  EMPTY <span class="thai">{t('setup.empty')}</span>
                </li>
              ),
            )}
          </ul>
        </section>

        <a class="linkrow" href={to('/rules')}>
          <span class="linkrow__text">
            <span class="linkrow__tag">RULES</span>
            <span class="linkrow__value">
              {settings.bull}/{settings.near}/{settings.far} · CART {settings.cart}
              {teamsOn ? ' · 2 TEAMS' : ''}
            </span>
          </span>
          <span class="linkrow__more">
            {t('setup.rules')}
            <Arrow />
          </span>
        </a>

        <div class="page__end page__end--fill">
          {problem !== null ? (
            <p class="note note--alert" role="status">
              {t(problem === 'teams' ? 'lobby.team.need' : `setup.${problem}`)}
            </p>
          ) : (
            unfinished && (
              <p class={armed ? 'note note--alert' : 'note'} role="status">
                {t(armed ? 'setup.replace.sure' : 'setup.replace')}
              </p>
            )
          )}
          <Btn kind="solid" big raised class="setup__start" disabled={problem !== null} onClick={start}>
            START
            <span class="btn__note">{armed ? t('setup.again') : t('setup.note', { goal: settings.goal, n: count })}</span>
          </Btn>
        </div>
      </div>
    </main>
  );
}
