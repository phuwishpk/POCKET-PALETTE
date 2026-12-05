import { ROOM_CODE_LENGTH, readRoomCode } from '@pocket-palette/core';
import { clipName } from '../local/store';

/** What has been typed towards a room code: capitals, no spaces or dashes, four characters at most. */
export const clipCode = (raw: string): string => Array.from(raw.replace(/[\s-]/g, '').toUpperCase()).slice(0, ROOM_CODE_LENGTH).join('');

/** Four characters are there, and they are no room code: one of them is a letter or digit codes never use. */
export const isBadCode = (typed: string): boolean => Array.from(typed).length >= ROOM_CODE_LENGTH && readRoomCode(typed) === null;

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}

/** A text field that keeps only what `clip` lets through, and shows exactly what it keeps. */
function ClippedField(p: FieldProps & { clip: (raw: string) => string; kind: 'name' | 'code'; enter: 'done' | 'go' }) {
  const take = (input: HTMLInputElement): void => {
    const kept = p.clip(input.value);
    if (input.value !== kept) input.value = kept;
    p.onChange(kept);
  };
  return (
    <label class={`field field--${p.kind}`}>
      <span class="field__label">{p.label}</span>
      <input
        class="field__input"
        type="text"
        value={p.value}
        aria-invalid={p.invalid ? 'true' : undefined}
        autocomplete="off"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck={false}
        enterkeyhint={p.enter}
        onInput={(e) => {
          // Let a composing keyboard finish its character before anything is cut.
          if (!(e as InputEvent).isComposing) take(e.currentTarget);
        }}
        onCompositionEnd={(e) => take(e.currentTarget)}
      />
    </label>
  );
}

/** A player's name: eight characters at most. */
export function NameField(p: FieldProps) {
  return <ClippedField {...p} clip={clipName} kind="name" enter="done" />;
}

/** A room code, as it is typed. */
export function CodeField(p: FieldProps) {
  return <ClippedField {...p} clip={clipCode} kind="code" enter="go" />;
}
