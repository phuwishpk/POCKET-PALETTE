import { scoreDailyGuess } from '@pocket-palette/core';
import type { DailyRoundSpec } from '@pocket-palette/core';
import { signal } from '@preact/signals';

const KEY = 'pp.daily.v1';

export interface DailyProgress {
  date: string;
  guesses: number[];
}

export interface DailyStats {
  lastCompleted: string | null;
  streak: number;
  best: number;
  played: number;
  today: DailyProgress | null;
}

const EMPTY: DailyStats = { lastCompleted: null, streak: 0, best: 0, played: 0, today: null };

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayOf(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d! - 1);
  return todayKey(dt);
}

function readStats(): DailyStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<DailyStats>;
    return {
      lastCompleted: typeof p.lastCompleted === 'string' ? p.lastCompleted : null,
      streak: typeof p.streak === 'number' && p.streak >= 0 ? p.streak : 0,
      best: typeof p.best === 'number' && p.best >= 0 ? p.best : 0,
      played: typeof p.played === 'number' && p.played >= 0 ? p.played : 0,
      today: p.today && typeof p.today.date === 'string' && Array.isArray(p.today.guesses) ? { date: p.today.date, guesses: p.today.guesses.filter((g): g is number => typeof g === 'number') } : null,
    };
  } catch {
    return EMPTY;
  }
}

function writeStats(s: DailyStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export const dailyStats = signal<DailyStats>(readStats());

export function recordDailyGuess(dateKey: string, rounds: readonly DailyRoundSpec[], guess: number): void {
  const cur = dailyStats.value;
  const prevGuesses = cur.today?.date === dateKey ? cur.today.guesses : [];
  if (prevGuesses.length >= rounds.length) return;
  const guesses = [...prevGuesses, guess];
  let { lastCompleted, streak, best, played } = cur;
  if (guesses.length === rounds.length && lastCompleted !== dateKey) {
    const total = rounds.reduce((sum, r, i) => sum + scoreDailyGuess(r.target, guesses[i]!).points, 0);
    streak = lastCompleted === yesterdayOf(dateKey) ? streak + 1 : 1;
    lastCompleted = dateKey;
    best = Math.max(best, total);
    played += 1;
  }
  const next: DailyStats = { lastCompleted, streak, best, played, today: { date: dateKey, guesses } };
  dailyStats.value = next;
  writeStats(next);
}

const MARK: Record<'bull' | 'near' | 'far' | 'miss', string> = {
  bull: '[#]',
  near: '[+]',
  far: '[-]',
  miss: '[.]',
};

/** Plain-text shareable summary for LINE / Discord (strictly no emojis). */
export function formatDailyShare(dateKey: string, rounds: readonly DailyRoundSpec[], guesses: readonly number[], streak: number): string {
  const scores = rounds.map((r, i) => scoreDailyGuess(r.target, guesses[i]!));
  const total = scores.reduce((sum, s) => sum + s.points, 0);
  const lines = [
    `POCKET PALETTE DAILY #${dateKey}`,
    `SCORE: ${total} / 25  STREAK: ${streak}`,
    ...rounds.map((r, i) => `R${r.n} ${r.palette.toUpperCase().padEnd(7)} ${MARK[scores[i]!.ring]} +${scores[i]!.points}`),
  ];
  return lines.join('\n');
}

