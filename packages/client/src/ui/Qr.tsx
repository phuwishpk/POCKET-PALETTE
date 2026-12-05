import qrcode from 'qrcode-generator';
import { useMemo } from 'preact/hooks';

/** Empty modules all around the code. A camera needs them to find its corners. */
const QUIET = 4;

/** The dark modules of the QR code for `text` as SVG path data, on a grid `size` modules across. */
function modules(text: string): { d: string; size: number } {
  // Type 0: the smallest code the text fits in. M: a quarter of it may be lost to glare and still read.
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (!qr.isDark(row, col)) continue;
      // Neighbours in a row are drawn as one bar: no seams when the picture is scaled.
      let run = 1;
      while (col + run < n && qr.isDark(row, col + run)) run++;
      d += `M${col + QUIET} ${row + QUIET}h${run}v1h${-run}z`;
      col += run - 1;
    }
  }
  return { d, size: n + 2 * QUIET };
}

/** A QR code holding `text`, in the two tones of the screen. Its size comes from CSS. */
export function Qr({ text, label }: { text: string; label: string }) {
  const { d, size } = useMemo(() => modules(text), [text]);
  return (
    <svg class="qr" role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shape-rendering="crispEdges">
      <rect width={size} height={size} fill="var(--glass)" />
      <path d={d} fill="var(--ink)" />
    </svg>
  );
}
