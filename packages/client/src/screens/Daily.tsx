import { MAX_PLAYERS, SHAPES, cellColor, cellLabel, checkName, dailyChallenge, gridOf, scoreDailyGuess } from '@pocket-palette/core';
import type { DailyRoundSpec, Shape } from '@pocket-palette/core';
import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { Assist } from '../board/Assist';
import { Board } from '../board/Board';
import type { BoardPeg, TrackData } from '../board/Board';
import { ASSIST_BELOW, moveAim, smallestCell } from '../board/geometry';
import type { Fit } from '../board/geometry';
import { facing } from '../board/orient';
import { TrackStrip } from '../board/Track';
import { dailyStats, formatDailyShare, recordDailyGuess, todayKey } from '../daily/store';
import { t } from '../i18n';
import { clipName, setup } from '../local/store';
import { act, link, openRoom } from '../net/link';
import { me } from '../net/seat';
import { prefs } from '../prefs';
import { go, to } from '../router';
import { Arrow, Btn, Chip, Row, ScreenHeader, Segmented, Stepper } from '../ui/controls';
import { PegSprite } from '../ui/Peg';
import { lettersWide } from '../ui/text';
import { ViewSwitch } from '../ui/ViewSwitch';
import { isNamed, Who } from './JoinForm';

const FLASH_SECONDS = 3;

interface PartyPlayer {
  id: string;
  name: string;
  shape: Shape;
  art: string | null;
  score: number;
}

type DailyMode = 'solo' | 'pass' | 'online';

function PartyDaily({ dateKey, rounds, onBackMode }: { dateKey: string; rounds: readonly DailyRoundSpec[]; onBackMode: (m: DailyMode) => void }) {
  const grid = gridOf('M');
  const draft = setup.value;
  const [count, setCount] = useState(Math.max(2, Math.min(draft.count, MAX_PLAYERS)));
  const [names, setNames] = useState<string[]>(() => [...draft.names]);
  const [stage, setStage] = useState<'setup' | 'flash' | 'turn' | 'reveal' | 'done'>('setup');
  const [players, setPlayers] = useState<PartyPlayer[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [turnIdx, setTurnIdx] = useState(0);
  const [roundGuesses, setRoundGuesses] = useState<Record<string, number>>({});
  const [flashLeft, setFlashLeft] = useState(FLASH_SECONDS);
  const [aim, setAim] = useState<number | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [copied, setCopied] = useState(false);

  const round = rounds[Math.min(roundIdx, rounds.length - 1)]!;

  useEffect(() => {
    if (stage !== 'flash') return;
    setFlashLeft(FLASH_SECONDS);
    const id = setInterval(() => {
      setFlashLeft((n) => {
        if (n <= 1) {
          clearInterval(id);
          setStage('turn');
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [stage, roundIdx]);

  const startParty = (): void => {
    const seated: PartyPlayer[] = Array.from({ length: count }, (_, i) => ({
      id: `dp${i + 1}`,
      name: checkName(names[i]) ?? `P${i + 1}`,
      shape: draft.shapes[i] ?? SHAPES[i]!,
      art: draft.arts[i] ?? null,
      score: 0,
    }));
    setPlayers(seated);
    setRoundIdx(0);
    setTurnIdx(0);
    setRoundGuesses({});
    setAim(null);
    setCopied(false);
    setStage('flash');
  };

  if (stage === 'setup') {
    return (
      <main class="screen">
        <div class="page daily">
          <ScreenHeader title="DAILY" sub={dateKey} back="/" />
          <Segmented
            label="DAILY MODE"
            value={'pass' as DailyMode}
            fill
            options={[
              { value: 'solo', text: t('daily.mode.solo'), thai: true },
              { value: 'pass', text: t('daily.mode.pass'), thai: true },
              { value: 'online', text: t('daily.mode.online'), thai: true },
            ]}
            onPick={onBackMode}
          />
          <p class="note">{t('daily.pass.lead')}</p>
          <section class="setup__players">
            <Row label="PLAYERS" hint={t('setup.players')}>
              <Stepper value={count} label={t('setup.count')} canDec={count > 2} canInc={count < MAX_PLAYERS} onDec={() => setCount(count - 1)} onInc={() => setCount(count + 1)} />
            </Row>
            <ul class="seats" role="list">
              {Array.from({ length: count }, (_, i) => (
                <li class="seat" key={i}>
                  <span class="peg-tile">
                    <PegSprite shape={draft.shapes[i] ?? SHAPES[i]!} art={draft.arts[i] ?? null} u={2} />
                  </span>
                  <input
                    class="seat__name"
                    type="text"
                    value={names[i]}
                    aria-label={t('setup.name', { n: i + 1 })}
                    onInput={(e) => {
                      const val = clipName(e.currentTarget.value);
                      setNames((old) => old.map((x, idx) => (idx === i ? val : x)));
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
          <div class="page__end page__end--fill">
            <Btn kind="solid" big raised onClick={startParty}>
              START DAILY
              <span class="btn__note">{t('daily.pass.start', { n: count })}</span>
            </Btn>
          </div>
        </div>
      </main>
    );
  }

  if (stage === 'flash') {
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
                setStage('turn');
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

  const track: TrackData = { goal: 25, pawns: players.map(({ id, shape, art, score }) => ({ id, shape, art, score })) };
  const trackLabel = t('board.track', { goal: 25 });

  if (stage === 'done') {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const topScore = sorted[0]?.score ?? 0;
    const winners = sorted.filter((pl) => pl.score === topScore);
    const shareText = [
      `POCKET PALETTE DAILY #${dateKey} (PASS & PLAY)`,
      ...sorted.map((pl, idx) => `[#${idx + 1}] ${pl.name} — ${pl.score} / 25 PTS`),
    ].join('\n');
    return (
      <main class="screen">
        <div class="page daily">
          <ScreenHeader title="DAILY" sub={dateKey} back="/" />
          <section class="card card--raised daily__summary">
            <div class="over__pegs" aria-hidden="true">
              {winners.map((w) => (
                <PegSprite key={w.id} shape={w.shape} art={w.art} u={6} class="over__peg" />
              ))}
            </div>
            <h2 class="daily__score">{winners.map((w) => w.name).join(' · ')}</h2>
            <Chip kind="solid">{topScore} / 25 PTS</Chip>
          </section>
          <ol class="rrows" role="list">
            {sorted.map((pl) => (
              <li class="rrow" key={pl.id}>
                <div class="rrow__in">
                  <PegSprite shape={pl.shape} art={pl.art} u={1.5} />
                  <span class="rrow__name">{pl.name}</span>
                  <span class="rrow__total">{pl.score}</span>
                </div>
              </li>
            ))}
          </ol>
          <TrackStrip track={track} label={trackLabel} />
          <div class="page__end page__end--fill">
            <Btn
              kind="solid"
              big
              raised
              thai
              onClick={() => {
                void navigator.clipboard?.writeText(shareText).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? t('over.share.copied') : t('daily.share')}
            </Btn>
            <Btn onClick={() => setStage('setup')}>PLAY AGAIN</Btn>
          </div>
        </div>
      </main>
    );
  }

  const active = players[turnIdx]!;
  const pegs: BoardPeg[] = [];
  if (stage === 'turn' && aim !== null) {
    pegs.push({ key: 'aim', shape: active.shape, art: active.art, cell: aim, ghost: true, tag: active.name });
  } else if (stage === 'reveal') {
    for (const pl of players) {
      const g = roundGuesses[pl.id];
      if (g !== undefined) pegs.push({ key: pl.id, shape: pl.shape, art: pl.art, cell: g });
    }
  }
  const assist = stage === 'turn' && fit !== null && smallestCell(fit) < ASSIST_BELOW;

  const lockTurn = (): void => {
    if (aim === null) return;
    const nextGuesses = { ...roundGuesses, [active.id]: aim };
    setRoundGuesses(nextGuesses);
    setAim(null);
    if (turnIdx + 1 < players.length) {
      sfx('place');
      setTurnIdx(turnIdx + 1);
    } else {
      setPlayers((old) =>
        old.map((pl) => {
          const g = nextGuesses[pl.id];
          const pts = g !== undefined ? scoreDailyGuess(round.target, g).points : 0;
          return { ...pl, score: pl.score + pts };
        }),
      );
      sfx('reveal');
      setStage('reveal');
    }
  };

  const nextRound = (): void => {
    if (roundIdx + 1 >= rounds.length) {
      sfx('win');
      setStage('done');
    } else {
      setRoundIdx(roundIdx + 1);
      setTurnIdx(0);
      setRoundGuesses({});
      setAim(null);
      setStage('flash');
    }
  };

  return (
    <main class="screen screen--full play">
      <header class="play__top">
        <a class="head__back" href={to('/')} aria-label={t('back')}>
          <Arrow dir="left" />
        </a>
        <div class="chips play__chips">
          <Chip kind="solid">DAILY R{round.n}/5</Chip>
          <Chip thai>{t(`rules.palette.${round.palette}`)}</Chip>
        </div>
        <ViewSwitch />
      </header>

      <div class="play__turn">
        <span class="play__who">
          {stage === 'reveal' ? `TARGET ${cellLabel(grid, round.target)}` : t('daily.pass.turn', { name: active.name })}
        </span>
      </div>

      <Board
        grid={grid}
        palette={round.palette}
        pegs={pegs}
        aim={stage === 'turn' ? aim : null}
        canAim={stage === 'turn'}
        onAim={setAim}
        flat={prefs.value.flat}
        rings={stage === 'reveal' ? round.target : null}
        track={stage === 'reveal' ? track : null}
        trackLabel={trackLabel}
        onFit={setFit}
      />

      {stage === 'reveal' && (
        <ol class={`rrows daily__rrows${players.length > 4 ? ' rrows--many' : ''}`} role="list">
          {players.map((pl) => {
            const g = roundGuesses[pl.id];
            const sc = g !== undefined ? scoreDailyGuess(round.target, g) : null;
            return (
              <li class="rrow" key={pl.id}>
                <div class="rrow__in">
                  <PegSprite shape={pl.shape} art={pl.art} u={1.5} />
                  <span class="rrow__fit">
                    <span class="rrow__name" style={`--len:${Math.max(4, lettersWide(pl.name))}`}>
                      {pl.name}
                    </span>
                  </span>
                  <span class={`chip rrow__gain${sc && sc.points > 0 ? ' chip--leaf' : ''}`}>+{sc?.points ?? 0}</span>
                  <span class="rrow__total">{pl.score}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div class="play__bar">
        {stage === 'turn' ? (
          <>
            {assist && fit && (
              <Assist
                grid={grid}
                palette={round.palette}
                aim={aim}
                orient={fit.orient}
                flat={prefs.value.flat}
                onMove={(dx, dy) => setAim((old) => moveAim(grid, fit.orient, old, dx, dy, facing(prefs.value.flat)))}
              />
            )}
            <Btn kind="solid" big raised disabled={aim === null} onClick={lockTurn}>
              PLACE {aim !== null ? cellLabel(grid, aim) : ''}
            </Btn>
          </>
        ) : (
          <Btn kind="solid" big raised onClick={nextRound}>
            {roundIdx + 1 >= rounds.length ? 'FINISH' : 'NEXT'}
            <span class="btn__note">{t(roundIdx + 1 >= rounds.length ? 'daily.finish' : 'daily.next')}</span>
          </Btn>
        )}
      </div>
    </main>
  );
}

function OnlineDaily({ dateKey, onBackMode }: { dateKey: string; onBackMode: (m: DailyMode) => void }) {
  const [creating, setCreating] = useState(false);
  const named = isNamed();
  const l = link.value;

  useEffect(() => {
    if (!creating) return;
    if (l.phase === 'on' && l.room !== null) {
      act({ type: 'setSettings', settings: { daily: dateKey, clues: 1 } });
      setCreating(false);
      go(`/r/${l.room}`);
    } else if (l.phase === 'off' || l.phase === 'ended') {
      setCreating(false);
    }
  }, [creating, l.phase, l.room, dateKey]);

  return (
    <main class="screen">
      <div class="page daily">
        <ScreenHeader title="DAILY" sub={dateKey} back="/" />
        <Segmented
          label="DAILY MODE"
          value={'online' as DailyMode}
          fill
          options={[
            { value: 'solo', text: t('daily.mode.solo'), thai: true },
            { value: 'pass', text: t('daily.mode.pass'), thai: true },
            { value: 'online', text: t('daily.mode.online'), thai: true },
          ]}
          onPick={onBackMode}
        />
        <p class="note">{t('daily.online.lead')}</p>
        <Who peg="/link/peg" />
        <div class="page__end page__end--fill">
          <Btn
            kind="solid"
            big
            raised
            disabled={!named || creating}
            onClick={() => {
              setCreating(true);
              openRoom({ create: me.value });
            }}
          >
            {creating ? 'OPENING...' : 'CREATE DAILY ROOM'}
            <span class="btn__note">{t('daily.online.create')}</span>
          </Btn>
          <Btn href={to('/link')}>
            JOIN ROOM
            <span class="btn__note">{t('daily.online.join')}</span>
          </Btn>
        </div>
      </div>
    </main>
  );
}

export function Daily() {
  const dateKey = todayKey();
  const rounds = dailyChallenge(dateKey);
  const grid = gridOf('M');
  const stats = dailyStats.value;
  const guesses = stats.today?.date === dateKey ? stats.today.guesses : [];
  const finished = guesses.length >= rounds.length;

  const [mode, setMode] = useState<DailyMode>('solo');
  const [step, setStep] = useState<'flash' | 'pick' | 'reveal'>(() => (finished ? 'reveal' : 'flash'));
  const [flashLeft, setFlashLeft] = useState(FLASH_SECONDS);
  const [aim, setAim] = useState<number | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [copied, setCopied] = useState(false);

  if (mode === 'pass') return <PartyDaily dateKey={dateKey} rounds={rounds} onBackMode={setMode} />;
  if (mode === 'online') return <OnlineDaily dateKey={dateKey} onBackMode={setMode} />;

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
          <Segmented
            label="DAILY MODE"
            value={mode}
            fill
            options={[
              { value: 'solo', text: t('daily.mode.solo'), thai: true },
              { value: 'pass', text: t('daily.mode.pass'), thai: true },
              { value: 'online', text: t('daily.mode.online'), thai: true },
            ]}
            onPick={setMode}
          />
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
          {guesses.length === 0 && (
            <Segmented
              label="DAILY MODE"
              value={mode}
              fill
              options={[
                { value: 'solo', text: t('daily.mode.solo'), thai: true },
                { value: 'pass', text: t('daily.mode.pass'), thai: true },
                { value: 'online', text: t('daily.mode.online'), thai: true },
              ]}
              onPick={setMode}
            />
          )}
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
        <a class="head__back" href={to('/')} aria-label={t('back')}>
          <Arrow dir="left" />
        </a>
        <div class="chips play__chips">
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
                flat={prefs.value.flat}
                onMove={(dx, dy) => setAim((old) => moveAim(grid, fit.orient, old, dx, dy, facing(prefs.value.flat)))}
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
