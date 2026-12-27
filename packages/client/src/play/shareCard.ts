import { ART_SIZE, artOf, cellColor, cellLabel, gridOf, teamScores } from '@pocket-palette/core';
import type { HistoryEntry, Player, View } from '@pocket-palette/core';
import { t } from '../i18n';
import { standings } from './summary';
import type { Award } from './summary';

const INK = '#16291c';
const MOSS = '#2f5738';
const LEAF = '#8fae45';
const GLASS = '#cbdc7a';
const GLINT = '#eef4c4';

/** Highlight round: highest total points earned across all players in a non-void round. */
function bestRoundOf(history: readonly HistoryEntry[]): HistoryEntry | null {
  let best: HistoryEntry | null = null;
  let bestSum = -1;
  for (const h of history) {
    if (h.void || h.target === null) continue;
    const sum = Object.values(h.gains).reduce((a, b) => a + b, 0);
    if (sum > bestSum) {
      bestSum = sum;
      best = h;
    }
  }
  return best ?? history.find((h) => !h.void && h.target !== null) ?? null;
}

/** Plain-text result summary for LINE / Discord (strictly no emojis). */
export function formatResultText(view: View, awards: readonly Award[]): string {
  const table = standings(view.players);
  const lines: string[] = [
    `POCKET PALETTE — ${view.settings.palette.toUpperCase()} (${view.history.length}R)`,
  ];
  for (const { player, place } of table) {
    lines.push(`[#${place}] ${player.name} — ${player.score} PTS`);
  }
  if (awards.length > 0) {
    lines.push('---');
    for (const a of awards) {
      lines.push(`${t(`award.${a.kind}`)}: ${a.player.name} (${t(`award.${a.kind}.sub`, { n: a.count })})`);
    }
  }
  const best = bestRoundOf(view.history);
  if (best && best.target !== null) {
    const grid = gridOf(view.settings.cart);
    const clues = best.clues.filter((c) => c !== '').join(' + ');
    if (clues) lines.push(`TOP ROUND: ${cellLabel(grid, best.target)} "${clues}"`);
  }
  return lines.join('\n');
}

/** The picture is this wide, and what is written in its boxes keeps this far from its edges. */
const W = 720;
const INSET = 60;

/** Pegs and names of the winners, however many there are (half of a table of ten, in teams): as big as they fit side by side. */
export function winnersRow(names: readonly string[], widthOf: (text: string, px: number) => number): { u: number; xs: number[]; px: number; lines: string[] } {
  const n = names.length;
  const room = W - 2 * INSET;
  // A peg is 8 units wide, and 3 apart from the next.
  const u = Math.min(8, Math.floor(room / (11 * n - 3)));
  const left = Math.round((W - (11 * n - 3) * u) / 2);
  const fit = (lines: string[], from: number): number => {
    let px = from;
    while (px > 8 && lines.some((line) => widthOf(line, px) > room)) px--;
    return px;
  };
  let lines = [names.join(' · ')];
  let px = fit(lines, 34);
  if (px < 22 && n > 1) {
    lines = [names.slice(0, Math.ceil(n / 2)).join(' · '), names.slice(Math.ceil(n / 2)).join(' · ')];
    px = fit(lines, 22);
  }
  return { u, xs: names.map((_, i) => left + i * 11 * u), px, lines };
}

function drawArt(ctx: CanvasRenderingContext2D, player: Player, x: number, y: number, u: number): void {
  const art = artOf(player);
  ctx.fillStyle = INK;
  // Simple 8x8 head + tiny stand
  for (let row = 0; row < ART_SIZE; row++) {
    for (let col = 0; col < ART_SIZE; col++) {
      const ch = art[row * ART_SIZE + col];
      if (ch === '0') continue;
      ctx.fillStyle = ch === '2' ? GLINT : INK;
      ctx.fillRect(x + col * u, y + row * u, u, u);
    }
  }
  // Stand base under the 8x8 head
  ctx.fillStyle = INK;
  ctx.fillRect(x + 2 * u, y + 8 * u, 4 * u, u);
  ctx.fillRect(x + u, y + 9 * u, 6 * u, 2 * u);
  ctx.fillStyle = LEAF;
  ctx.fillRect(x + 2 * u, y + 9 * u, 4 * u, u);
}

/** Render a 720x960 retro 5-colour PNG share card using Canvas 2D (zero external deps). */
export async function renderResultCard(view: View, awards: readonly Award[]): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      /* fallback font is fine */
    }
  }
  const H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  ctx.imageSmoothingEnabled = false;

  // Background + outer cartridge bezel
  ctx.fillStyle = GLASS;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  // Header
  ctx.fillStyle = INK;
  ctx.font = '700 36px "Silkscreen", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('POCKET PALETTE', W / 2, 86);

  ctx.fillStyle = MOSS;
  ctx.font = '700 18px "Silkscreen", "Chakra Petch", sans-serif';
  ctx.fillText(
    `${view.settings.palette.toUpperCase()} CART  ·  GOAL ${view.settings.goal}  ·  ${view.history.length} ROUNDS`,
    W / 2,
    118,
  );

  // Winner stage
  const winners = view.players.filter((p) => view.winners.includes(p.id));
  ctx.fillStyle = GLINT;
  ctx.fillRect(48, 144, W - 96, 224);
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.strokeRect(48, 144, W - 96, 224);

  const title = winners.length === 1 ? 'WINNER' : 'WINNERS';
  ctx.fillStyle = MOSS;
  ctx.font = '700 20px "Silkscreen", monospace';
  ctx.fillText(title, W / 2, 180);

  if (winners.length > 0) {
    const nameFont = (px: number): string => `700 ${px}px "Silkscreen", "Chakra Petch", sans-serif`;
    const row = winnersRow(
      winners.map((w) => w.name),
      (text, px) => {
        ctx.font = nameFont(px);
        return ctx.measureText(text).width;
      },
    );
    // Smaller pegs stand on the same line as big ones: 11 units under the title.
    winners.forEach((w, i) => drawArt(ctx, w, row.xs[i]!, 196 + 11 * (8 - row.u), row.u));
    ctx.fillStyle = INK;
    ctx.font = nameFont(row.px);
    row.lines.forEach((line, i) => ctx.fillText(line, W / 2, row.lines.length === 1 ? 326 : 306 + i * 24));
    ctx.fillStyle = MOSS;
    ctx.font = '700 22px "Silkscreen", monospace';
    const teams = view.settings.teams === 'two' ? teamScores(view) : null;
    ctx.fillText(teams ? `A ${teams.A} · B ${teams.B} PTS` : `${winners[0]!.score} PTS`, W / 2, 356);
  }

  // Standings (top 4)
  const table = standings(view.players).slice(0, 4);
  let y = 396;
  ctx.textAlign = 'left';
  for (const { player, place } of table) {
    ctx.fillStyle = view.winners.includes(player.id) ? LEAF : GLINT;
    ctx.fillRect(48, y, W - 96, 54);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.strokeRect(48, y, W - 96, 54);

    ctx.fillStyle = INK;
    ctx.font = '700 22px "Silkscreen", monospace';
    ctx.fillText(`#${place}`, 66, y + 35);
    drawArt(ctx, player, 122, y + 10, 3);
    ctx.fillStyle = INK;
    ctx.font = '700 22px "Silkscreen", "Chakra Petch", sans-serif';
    ctx.fillText(player.name, 164, y + 35);
    ctx.textAlign = 'right';
    ctx.font = '700 24px "Silkscreen", monospace';
    ctx.fillText(`${player.score} PTS`, W - 68, y + 35);
    ctx.textAlign = 'left';
    y += 64;
  }

  // Awards
  if (awards.length > 0) {
    y += 10;
    const cardW = Math.floor((W - 96 - (awards.length - 1) * 12) / awards.length);
    awards.forEach((a, i) => {
      const ax = 48 + i * (cardW + 12);
      ctx.fillStyle = GLINT;
      ctx.fillRect(ax, y, cardW, 88);
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.strokeRect(ax, y, cardW, 88);
      ctx.fillStyle = MOSS;
      ctx.font = '700 13px "Silkscreen", "Chakra Petch", sans-serif';
      ctx.fillText(t(`award.${a.kind}`), ax + 10, y + 26);
      ctx.fillStyle = INK;
      ctx.font = '700 18px "Silkscreen", "Chakra Petch", sans-serif';
      ctx.fillText(a.player.name, ax + 10, y + 54);
      ctx.fillStyle = MOSS;
      ctx.font = '600 13px "Chakra Petch", sans-serif';
      ctx.fillText(t(`award.${a.kind}.sub`, { n: a.count }), ax + 10, y + 76);
    });
    y += 104;
  }

  // Highlight round swatch
  const best = bestRoundOf(view.history);
  if (best && best.target !== null && y + 92 < H - 40) {
    const grid = gridOf(view.settings.cart);
    ctx.fillStyle = GLINT;
    ctx.fillRect(48, y, W - 96, 86);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.strokeRect(48, y, W - 96, 86);

    ctx.fillStyle = cellColor(grid, best.target, view.settings.palette);
    ctx.fillRect(62, y + 13, 60, 60);
    ctx.strokeRect(62, y + 13, 60, 60);

    ctx.fillStyle = MOSS;
    ctx.font = '700 14px "Silkscreen", monospace';
    ctx.fillText(`TOP ROUND #${best.n}  ·  ${cellLabel(grid, best.target)}`, 138, y + 36);
    const clues = best.clues.filter((c) => c !== '').join(' + ') || t('play.spoken');
    ctx.fillStyle = INK;
    ctx.font = '700 20px "Chakra Petch", sans-serif';
    ctx.fillText(clues, 138, y + 66);
  }

  // Footer
  ctx.fillStyle = MOSS;
  ctx.font = '700 14px "Silkscreen", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PLAY AT POCKET PALETTE', W / 2, H - 38);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('blob-failed'))), 'image/png');
  });
}

