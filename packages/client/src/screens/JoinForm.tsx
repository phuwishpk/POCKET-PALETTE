import { SHAPES, artProblem, checkName } from '@pocket-palette/core';
import type { Player, Shape } from '@pocket-palette/core';
import { hasText, t } from '../i18n';
import { clipName } from '../local/store';
import { me, setMe } from '../net/seat';
import { go, to } from '../router';
import { Btn, ScreenHeader } from '../ui/controls';
import { NameField } from '../ui/fields';
import { PegSprite } from '../ui/Peg';
import { Character } from './Character';

/** The room a screen is about, by its code. */
export function RoomCard({ code }: { code: string }) {
  return (
    <section class="card card--raised roomcard">
      <span class="roomcard__tag">ROOM CODE</span>
      <span class="roomcard__code">{code}</span>
    </section>
  );
}

/** Who this device plays as: the name, typed here, and the peg, which leads to its editor at `peg`. */
export function Who({ peg }: { peg: string }) {
  const my = me.value;
  return (
    <section class="card who">
      <div class="who__row">
        <NameField label={t('link.name')} value={clipName(my.name)} onChange={(name) => setMe({ name })} />
        <a class="who__peg" href={to(peg)} aria-label={t('link.peg') + (my.art ? t('setup.peg.own') : '')}>
          <span class="peg-tile peg-tile--lg">
            <PegSprite shape={my.shape} art={my.art} u={2.5} />
          </span>
        </a>
      </div>
      <p class="note">{t('link.peg.hint')}</p>
    </section>
  );
}

/** First stock shape nobody in `players` is using yet. */
export const nextFreeShape = (players: readonly Player[]): Shape => SHAPES.find((s) => !players.some((p) => p.shape === s)) ?? SHAPES[0];

/** A saved local player from Pass & Play setup, offered as a 1-tap preset when adding a player here. */
export interface LocalPreset {
  name: string;
  shape: Shape;
  art: string | null;
}

/**
 * Add another player sharing this same device in an online lobby.
 */
export function AddHereForm(p: {
  code: string;
  name: string;
  shape: Shape;
  art: string | null;
  presets: readonly LocalPreset[];
  problem: string | null;
  online: boolean;
  onName: (name: string) => void;
  onAdd: () => void;
  onQuickAdd: (preset: LocalPreset) => void;
  pegHref: string;
  back: string;
}) {
  const named = checkName(p.name) !== null;
  return (
    <main class="screen">
      <form
        class="page"
        onSubmit={(e) => {
          e.preventDefault();
          if (named && p.online) p.onAdd();
        }}
      >
        <ScreenHeader title="ADD PLAYER" sub={t('add.sub')} back={p.back} />
        <RoomCard code={p.code} />
        {p.presets.length > 0 && (
          <section class="card quick">
            <span class="field__label">{t('add.quick')}</span>
            <div class="quick__list">
              {p.presets.map((preset) => (
                <button
                  type="button"
                  key={preset.name}
                  class="quick__btn"
                  disabled={!p.online}
                  onClick={() => p.onQuickAdd(preset)}
                >
                  <span class="peg-tile">
                    <PegSprite shape={preset.shape} art={preset.art} u={2} />
                  </span>
                  <span class="quick__name">{preset.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        <section class="card who">
          <div class="who__row">
            <NameField label={t('add.name')} value={clipName(p.name)} onChange={p.onName} />
            <a class="who__peg" href={to(p.pegHref)} aria-label={t('add.peg') + (p.art ? t('setup.peg.own') : '')}>
              <span class="peg-tile peg-tile--lg">
                <PegSprite shape={p.shape} art={p.art} u={2.5} />
              </span>
            </a>
          </div>
          <p class="note">{t('link.peg.hint')}</p>
        </section>

        <div class="page__end page__end--fill">
          {p.problem !== null ? (
            <p class="note note--alert" role="status">
              {p.problem}
            </p>
          ) : (
            !named && (
              <p class="note note--alert" role="status">
                {t('add.need.name')}
              </p>
            )
          )}
          <button type="submit" class="btn btn--solid btn--big btn--raised" disabled={!named || !p.online}>
            ADD PLAYER
            <span class="btn__note">{t('add.go')}</span>
          </button>
        </div>
      </form>
    </main>
  );
}

/** Does this device have a name a room would take? */
export const isNamed = (): boolean => checkName(me.value.name) !== null;

/** Why the door of a room stayed shut, in the player's words. */
export const doorText = (code: string): string => t(hasText(`door.${code}`) ? `door.${code}` : 'door.other');

/**
 * The character this device takes along into every room, edited where no room has the last word on it.
 * `others`: who sits at the table the player is heading for, when that is known.
 */
export function MyCharacter({ back, others = [] }: { back: string; others?: readonly Player[] }) {
  const my = me.value;
  return (
    <Character
      name={checkName(my.name) ?? t('link.you')}
      shape={my.shape}
      art={my.art}
      lockedShapes={others.map((p) => p.shape)}
      problem={(art) => artProblem(art, my.shape, others)}
      onSave={(look) => {
        setMe(look);
        go(back);
      }}
      back={back}
    />
  );
}

/**
 * At the door of a room: say who you are and sit down, or only look on.
 * The same form serves someone already looking on who asks for a seat (`onWatch` is then null).
 */
export function JoinForm(p: {
  code: string;
  /** Why the last try did not get in, in the player's words. */
  problem: string | null;
  /** Sitting down will not work for now: looking on is the way in. */
  watchFirst: boolean;
  onJoin: () => void;
  /** Shown when the game is already running: queue to enter at the start of the next round. */
  onJoinNextRound?: () => void;
  onWatch: (() => void) | null;
  back: string;
}) {
  const named = isNamed();
  const lookOn = p.watchFirst && p.onWatch !== null;
  return (
    <main class="screen">
      <form
        class="page"
        onSubmit={(e) => {
          e.preventDefault();
          if (named) p.onJoin();
        }}
      >
        <ScreenHeader title="JOIN" sub={t('join.sub')} back={p.back} />
        <RoomCard code={p.code} />
        <Who peg={`/r/${p.code}/peg`} />

        <div class="page__end page__end--fill">
          {p.problem !== null ? (
            <p class="note note--alert" role="status">
              {p.problem}
            </p>
          ) : (
            !named && (
              <p class="note note--alert" role="status">
                {t('join.need.name')}
              </p>
            )
          )}
          <button type="submit" class={lookOn ? 'btn' : 'btn btn--solid btn--big btn--raised'} disabled={!named}>
            JOIN ROOM
            <span class="btn__note">{t('join.go')}</span>
          </button>
          {p.onJoinNextRound !== undefined && (
            <Btn kind="solid" big raised disabled={!named} onClick={p.onJoinNextRound}>
              JOIN NEXT ROUND
              <span class="btn__note">{t('join.nextRound')}</span>
            </Btn>
          )}
          {p.onWatch !== null && (
            <Btn kind={lookOn && p.onJoinNextRound === undefined ? 'solid' : 'line'} big={lookOn && p.onJoinNextRound === undefined} raised={lookOn && p.onJoinNextRound === undefined} onClick={p.onWatch}>
              WATCH ONLY
              <span class="btn__note">{t('join.watch')}</span>
            </Btn>
          )}
        </div>
      </form>
    </main>
  );
}
