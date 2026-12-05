/**
 * How the server speaks of something that went wrong: by kind and by place, never by the error's
 * own message. A message may quote what a player sent (a name, a clue), and the log is no place for that.
 */

/** What kind of failure this was: the system's code for it when there is one (`ENOSPC`), else the error's name. */
export function kindOf(e: unknown): string {
  if (!(e instanceof Error)) return 'unknown';
  const code = (e as { code?: unknown }).code;
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) return code;
  return /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : 'Error';
}

/** Where in the program it happened: the function and the line of the first frame of the stack, or nothing. */
export function placeOf(e: unknown): string {
  if (!(e instanceof Error) || typeof e.stack !== 'string') return '';
  for (const line of e.stack.split('\n')) {
    const m = /^\s+at (?:(?:async )?([\w$.<>]+) \()?.*?([\w$.-]+\.[cm]?[jt]s):(\d+):\d+\)?$/.exec(line);
    if (m) return ` at ${m[1] ? `${m[1]} ` : ''}${m[2]}:${m[3]}`;
  }
  return '';
}
