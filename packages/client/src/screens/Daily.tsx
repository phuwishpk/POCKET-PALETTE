import { cellColor, cellLabel, dailyChallenge, gridOf, scoreDailyGuess } from '@pocket-palette/core';
import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Assist } from '../board/Assist';
import { Board } from '../board/Board';
import type { BoardPeg } from '../board/Board';
import { ASSIST_BELOW, moveAim, smallestCell } from '../board/geometry';
import type { Fit } from '../board/geometry';
import { dailyStats, formatDailyShare, recordDailyGuess, todayKey } from '../daily/store';
import { t } from '../i18n';
import { prefs } from '../prefs';
import { to } from '../router';
import { Btn, Chip, ScreenHeader } from '../ui/controls';
import { ViewSwitch } from '../ui/ViewSwitch';

const FLASH_SECONDS = 3;

export function Daily() {
  const dateKey = todayKey();
  const rounds = dailyChallenge(dateKey);
  const grid = gridOf('M');
  const stats = dailyStats.value;
  const guesses = stats.today?.date === dateKey ? stats.today.guesses : [];
  const finished = guesses.length >= rounds.length;

  const [step, setStep] = useState<'flash' | 'pick' | 'reveal'>(() => (finished ? 'reveal' : 'flash'));
  const [flashLeft, setFlashLeft] = useState(FLASH_SECONDS);
  const [aim, setAim] = useState<number | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [copied, setCopied] = useState(false);

  // Active round index (for reveal right after placing, use guesses.length - 1).
  const roundIdx = step === 'reveal' ? Math.max(0, guesses.length - 1) : Math.min(guesses.length, rounds.length - 1);
  const round = rounds[roundIdx]!;

  useEffect(() => {
    if (finished || step !== 'flash') return;
    setFlashLeft(FLASH_SECONDS);
    const id = setInterval(() => {
      setFlashLeft((n) => {
        if (n <= 1) {
          clearInterval(id);
          setStep('pick');
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [finished, step, roundIdx]);

  if (finished && step !== 'reveal') {
    const scores = rounds.map((r, i) => scoreDailyGuess(r.target, guesses[i]!));
    const total = scores.reduce((sum, s) => sum + s.points, 0);
    return (
      <main class="screen">
        <div class="page daily">
          <ScreenHeader title="DAILY" sub={dateKey} back="/" />
          <section class="card card--raised daily__summary">
            <h2 class="daily__score">
              {total} / 25 PTS
            </h2>
            <p class="note">{t('daily.done')}</p>
            <div class="chips">
              <Chip kind="solid" thai>
                {t('daily.streak', { n: stats.streak })}
              </Chip>
              <Chip thai>{t('daily.best', { n: stats.best })}</Chip>
            </div>
          </section>
          <ol class="hlist" role="list">
            {rounds.map((r, i) => {
              const sc = scores[i]!;
              return (
                <li class="hrow" key={r.n}>
                  <span class="hrow__swatch" style={`background:${cellColor(grid, r.target, r.palette)}`}>
                    <span>{cellLabel(grid, r.target)}</span>
                  </span>
                  <div class="hrow__text">
                    <span class="hrow__top">
                      R{r.n} · {t(`rules.palette.${r.palette}`)}
                    </span>
                    <span class="hrow__clues">
                      {cellLabel(grid, guesses[i]!)} → {t(`ring.${sc.ring}`)} (+{sc.points})
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          <div class="page__end page__end--fill">
            <Btn
              kind="solid"
              big
              raised
              thai
              onClick={() => {
                void navigator.clipboard?.writeText(formatDailyShare(dateKey, rounds, guesses, stats.streak)).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? t('over.share.copied') : t('daily.share')}
            </Btn>
            <Btn href={to('/')}>HOME</Btn>
          </div>
        </div>
      </main>
    );
  }

  if (step === 'flash') {
    return (
      <main class="screen">
        <div class="page daily">
          <ScreenHeader title="DAILY" sub={t('daily.sub', { date: dateKey, n: round.n })} back="/" />
          <section class="card card--raised daily__flash">
            <div class="chips">
              <Chip kind="solid">{t(`rules.palette.${round.palette}`)}</Chip>
              <Chip>{flashLeft}S</Chip>
            </div>
            <div class="daily__swatch" style={`background:${cellColor(grid, round.target, round.palette)}`} aria-label={t('daily.memorize')} />
            <p class="daily__lead">{t('daily.memorize')}</p>
          </section>
          <div class="page__end page__end--fill">
            <Btn
              kind="solid"
              big
              raised
              onClick={() => {
                setAim(null);
                setStep('pick');
              }}
            >
              READY
              <span class="btn__note">{t('daily.pick')}</span>
            </Btn>
          </div>
        </div>
      </main>
    );
  }

  const guess = step === 'reveal' ? guesses[roundIdx]! : null;
  const sc = guess !== null ? scoreDailyGuess(round.target, guess) : null;
  const pegs: BoardPeg[] = [];
  if (step === 'pick' && aim !== null) pegs.push({ key: 'aim', shape: 'orb', art: null, cell: aim, ghost: true });
  if (step === 'reveal' && guess !== null) pegs.push({ key: 'guess', shape: 'orb', art: null, cell: guess });
  const assist = step === 'pick' && fit !== null && smallestCell(fit) < ASSIST_BELOW;

  const lockIn = (): void => {
    if (aim === null) return;
    recordDailyGuess(dateKey, rounds, aim);
    sfx('reveal');
    setStep('reveal');
  };

  return (
    <main class="screen screen--full play">
      <header class="play__top">
        <a class="back" href={to('/')} aria-label={t('back')}>
          &lt;
        </a>
        <div class="play__chips">
          <Chip kind="solid">DAILY R{round.n}/5</Chip>
          <Chip thai>{t(`rules.palette.${round.palette}`)}</Chip>
        </div>
        <ViewSwitch />
      </header>

      <div class="play__turn">
        <span class="play__who">
          {step === 'reveal' && sc
            ? t('daily.reveal', { n: round.n, pts: sc.points, ring: t(`ring.${sc.ring}`) })
            : t('daily.pick')}
        </span>
      </div>

      <Board
        grid={grid}
        palette={round.palette}
        pegs={pegs}
        aim={step === 'pick' ? aim : null}
        canAim={step === 'pick'}
        onAim={setAim}
        flat={prefs.value.flat}
        rings={step === 'reveal' ? round.target : null}
        track={null}
        onFit={setFit}
      />

      <div class="play__bar">
        {step === 'pick' ? (
          <>
            {assist && fit && (
              <Assist
                grid={grid}
                palette={round.palette}
                aim={aim}
                orient={fit.orient}
                onMove={(dx, dy) => setAim((old) => moveAim(grid, fit.orient, old, dx, dy))}
              />
            )}
            <Btn kind="solid" big raised disabled={aim === null} onClick={lockIn}>
              PLACE {aim !== null ? cellLabel(grid, aim) : ''}
            </Btn>
          </>
        ) : (
          <Btn
            kind="solid"
            big
            raised
            onClick={() => {
              setAim(null);
              if (finished) setStep('pick'); // triggers summary view
              else setStep('flash');
            }}
          >
            {finished ? 'FINISH' : 'NEXT'}
            <span class="btn__note">{t(finished ? 'daily.finish' : 'daily.next')}</span>
          </Btn>
        )}
      </div>
    </main>
  );
}
