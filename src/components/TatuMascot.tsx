import type { MascotMood } from '../types/tatu';

interface TatuMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
  title?: string;
}

const OUTLINE = '#2D1E15';

interface ShellSegment {
  startDeg: number;
  endDeg: number;
  midR: number;
  outerFill: string;
  innerFill: string;
}

// 11 radial mosaic plates around the spiral shell (from bottom-left joining the tail clockwise to top-right behind the ear)
const SHELL_SEGMENTS: ShellSegment[] = [
  { startDeg: 144, endDeg: 162, midR: 47, outerFill: '#9B562B', innerFill: '#B86A31' },
  { startDeg: 162, endDeg: 179, midR: 45, outerFill: '#C97B35', innerFill: '#C5934D' },
  { startDeg: 179, endDeg: 197, midR: 47, outerFill: '#CE7F35', innerFill: '#C99850' },
  { startDeg: 197, endDeg: 215, midR: 46, outerFill: '#C27434', innerFill: '#DF9442' },
  { startDeg: 215, endDeg: 233, midR: 48, outerFill: '#8B4D25', innerFill: '#CE7D37' },
  { startDeg: 233, endDeg: 251, midR: 49, outerFill: '#DF984B', innerFill: '#C68642' },
  { startDeg: 251, endDeg: 268, midR: 47, outerFill: '#E5A355', innerFill: '#C8803B' },
  { startDeg: 268, endDeg: 285, midR: 44, outerFill: '#DC994C', innerFill: '#9C5C2C' },
  { startDeg: 285, endDeg: 302, midR: 47, outerFill: '#E29648', innerFill: '#874B24' },
  { startDeg: 302, endDeg: 319, midR: 46, outerFill: '#AA6532', innerFill: '#D4823C' },
  { startDeg: 319, endDeg: 336, midR: 44, outerFill: '#DF9D51', innerFill: '#C5813E' },
];

const CX = 98;
const CY = 100;
const R_OUTER = 66;
const R_INNER = 23;

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [
    Number((cx + r * Math.cos(rad)).toFixed(2)),
    Number((cy + r * Math.sin(rad)).toFixed(2)),
  ];
}

function ringSectorPath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const [x1, y1] = polar(cx, cy, rOuter, startDeg);
  const [x2, y2] = polar(cx, cy, rOuter, endDeg);
  const [x3, y3] = polar(cx, cy, rInner, endDeg);
  const [x4, y4] = polar(cx, cy, rInner, startDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4} Z`;
}

// Single clean curved segmented tail (bottom-left curving gracefully under to the right — no duplicated tail!)
interface TailBlock {
  d: string;
  fill: string;
}

const TAIL_SEGMENTS: TailBlock[] = [
  {
    d: 'M 47 141 Q 56 151 67 158 L 78 140 Q 67 134 59 128 Z',
    fill: '#8E4E26',
  },
  {
    d: 'M 67 158 Q 78 164 90 167 L 95 147 Q 86 145 78 140 Z',
    fill: '#9F5A2D',
  },
  {
    d: 'M 90 167 Q 103 170 115 168 L 114 149 Q 104 149 95 147 Z',
    fill: '#AE6533',
  },
  {
    d: 'M 115 168 Q 127 166 138 161 L 131 146 Q 122 148 114 149 Z',
    fill: '#BC6F39',
  },
  {
    d: 'M 138 161 Q 147 156 154 149 L 144 141 Q 138 144 131 146 Z',
    fill: '#CB7E40',
  },
  {
    d: 'M 154 149 Q 160 144 162 140 Q 156 138 144 141 Z',
    fill: '#D88D4A',
  },
];

function getMoodEyeSvg(mood: MascotMood): string {
  if (mood === 'listening') {
    return `<path d="M 140 101 Q 147 93 154 101" stroke="${OUTLINE}" stroke-width="3.8" stroke-linecap="round" fill="none" />`;
  }
  if (mood === 'empty') {
    return `<circle cx="147" cy="100" r="6.2" fill="${OUTLINE}" /><circle cx="149" cy="97.8" r="2.1" fill="#FFFDF9" /><path d="M 140 90 Q 147 86 154 90" stroke="${OUTLINE}" stroke-width="2.6" stroke-linecap="round" fill="none" />`;
  }
  return `<circle cx="147" cy="100" r="6.2" fill="${OUTLINE}" /><circle cx="148.8" cy="98" r="2.1" fill="#FFFDF9" />`;
}

function getMoodCenterGlyphSvg(mood: MascotMood): string {
  if (mood === 'downloading') {
    return `<path d="M 98 89 L 98 108 M 90 101 L 98 110 L 106 101 M 89 113 L 107 113" stroke="#FFFDF9" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" fill="none" />`;
  }
  if (mood === 'listening') {
    return `<rect x="89.5" y="96" width="4.2" height="12" rx="2.1" fill="#FFFDF9" stroke="${OUTLINE}" stroke-width="1.8" /><rect x="96" y="90" width="4.2" height="18" rx="2.1" fill="#FFFDF9" stroke="${OUTLINE}" stroke-width="1.8" /><rect x="102.5" y="94" width="4.2" height="14" rx="2.1" fill="#FFFDF9" stroke="${OUTLINE}" stroke-width="1.8" />`;
  }
  if (mood === 'empty') {
    return `<circle cx="96.5" cy="98.5" r="7.5" fill="none" stroke="#FFFDF9" stroke-width="3.4" /><path d="M 102.2 104.2 L 108.5 110.5" stroke="#FFFDF9" stroke-width="3.6" stroke-linecap="round" />`;
  }
  if (mood === 'updating') {
    return `<path d="M 90.5 96.5 A 9 9 0 0 1 106 94 M 106 89 L 106.5 94.8 L 100.8 95.2" stroke="#FFFDF9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M 105.5 103.5 A 9 9 0 0 1 90 106 M 90 111 L 89.5 105.2 L 95.2 104.8" stroke="#FFFDF9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" />`;
  }
  // Default 'idle': white rounded Play triangle matching reference icon
  return `<path d="M 92 90.5 C 92 88.8 93.8 87.8 95.3 88.6 L 109.2 97.6 C 110.6 98.5 110.6 101.5 109.2 102.4 L 95.3 111.4 C 93.8 112.2 92 111.2 92 109.5 Z" fill="#FFFDF9" stroke="${OUTLINE}" stroke-width="3.2" stroke-linejoin="round" />`;
}

function getMoodAccentSvg(mood: MascotMood): string {
  if (mood === 'downloading') {
    return `<path d="M 24 68 C 19 80 18 94 21 106" stroke="#E8A33D" stroke-width="3.4" stroke-linecap="round" fill="none" /><path d="M 15 76 C 12 85 12 95 14 103" stroke="#C97B35" stroke-width="2.8" stroke-linecap="round" fill="none" />`;
  }
  if (mood === 'listening') {
    return `<path d="M 164 42 V 28 L 178 24 V 38" stroke="#E8A33D" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none" /><circle cx="160.5" cy="42.5" r="3.8" fill="#E8A33D" /><circle cx="174.5" cy="38.5" r="3.8" fill="#E8A33D" />`;
  }
  if (mood === 'updating') {
    return `<circle cx="98" cy="100" r="82" stroke="#E8A33D" stroke-width="3" stroke-dasharray="14 12" stroke-linecap="round" fill="none" />`;
  }
  return '';
}

export function getTatuSvgMarkup(mood: MascotMood = 'idle'): string {
  const shellPaths = SHELL_SEGMENTS.map((seg) => {
    const outer = ringSectorPath(CX, CY, seg.midR, R_OUTER, seg.startDeg, seg.endDeg);
    const inner = ringSectorPath(CX, CY, R_INNER, seg.midR, seg.startDeg, seg.endDeg);
    return `  <path d="${outer}" fill="${seg.outerFill}" stroke="${OUTLINE}" stroke-width="3.6" stroke-linejoin="round" />
  <path d="${inner}" fill="${seg.innerFill}" stroke="${OUTLINE}" stroke-width="3.6" stroke-linejoin="round" />`;
  }).join('\n');

  const tailPaths = TAIL_SEGMENTS.map(
    (seg) =>
      `  <path d="${seg.d}" fill="${seg.fill}" stroke="${OUTLINE}" stroke-width="3.8" stroke-linejoin="round" />`
  ).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" role="img" aria-label="Mascote Tatu do TatuMusic">
  ${getMoodAccentSvg(mood)}
  <path d="M 149 62 C 157 49 166 47 169 52 C 171 58 168 68 162 76 Z" fill="#A86436" stroke="${OUTLINE}" stroke-width="4" stroke-linejoin="round" />
  <path d="M 79 138 Q 97 123 128 124 L 122 135 Q 98 134 86 144 Z" fill="#CA844B" stroke="${OUTLINE}" stroke-width="3.6" stroke-linejoin="round" />
${tailPaths}
  <path d="M 116 116 L 127 132 C 129 135 133 136 135 134 C 132 130 130 125 126 116 Z" fill="#92522A" stroke="${OUTLINE}" stroke-width="3.6" stroke-linejoin="round" />
  <path d="M 101 118 L 115 134 C 118 138 123 141 126 139 C 127 138 126 135 123 133 C 126 136 130 137 131 135 C 131 132 125 128 121 122 L 116 113 Z" fill="#A86436" stroke="${OUTLINE}" stroke-width="3.8" stroke-linejoin="round" />
${shellPaths}
  <path d="M 122 72 C 132 58 150 58 161 73 C 169 85 172 103 173 116 C 173 124 166 128 156 128 C 139 128 123 123 115 113 C 112 101 114 84 122 72 Z" fill="#A86436" stroke="${OUTLINE}" stroke-width="4" stroke-linejoin="round" />
  <path d="M 127 80 C 116 77 113 60 121 55 C 129 51 139 63 138 78" fill="#A86436" stroke="${OUTLINE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 123 61 C 128 63 132 70 131 76" stroke="${OUTLINE}" stroke-width="3.2" stroke-linecap="round" fill="none" />
  <ellipse cx="166" cy="121" rx="9" ry="6.2" transform="rotate(-22 166 121)" fill="${OUTLINE}" />
  ${getMoodEyeSvg(mood)}
  <circle cx="${CX}" cy="${CY}" r="23" fill="#D98A3A" stroke="${OUTLINE}" stroke-width="4.2" />
  <circle cx="${CX}" cy="${CY}" r="18.2" fill="#E39745" />
  ${getMoodCenterGlyphSvg(mood)}
</svg>`;
}

export function TatuMascot({
  mood = 'idle',
  size = 44,
  className = '',
  title = 'Mascote Tatu do TatuMusic',
}: TatuMascotProps) {
  const isAnimatedBody = mood === 'downloading' || mood === 'listening';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      role="img"
      aria-label={title}
    >
      {/* Clean flat mood accents (no glows, no gradients) */}
      {mood === 'updating' && (
        <circle
          cx={CX}
          cy={CY}
          r={82}
          stroke="#E8A33D"
          strokeWidth={3}
          strokeDasharray="14 12"
          strokeLinecap="round"
          className="animate-toca-spin"
        />
      )}

      {mood === 'downloading' && (
        <g className="animate-toca-wave">
          <path
            d="M 24 68 C 19 80 18 94 21 106"
            stroke="#E8A33D"
            strokeWidth={3.4}
            strokeLinecap="round"
          />
          <path
            d="M 15 76 C 12 85 12 95 14 103"
            stroke="#C97B35"
            strokeWidth={2.8}
            strokeLinecap="round"
          />
        </g>
      )}

      {mood === 'listening' && (
        <g className="animate-toca-wave">
          <path
            d="M 164 42 V 28 L 178 24 V 38"
            stroke="#E8A33D"
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={160.5} cy={42.5} r={3.8} fill="#E8A33D" />
          <circle cx={174.5} cy={38.5} r={3.8} fill="#E8A33D" />
        </g>
      )}

      <g className={isAnimatedBody ? 'animate-toca-bob' : ''}>
        {/* Far Ear behind head */}
        <path
          d="M 149 62 C 157 49 166 47 169 52 C 171 58 168 68 162 76 Z"
          fill="#A86436"
          stroke={OUTLINE}
          strokeWidth={4}
          strokeLinejoin="round"
        />

        {/* Warm Underbelly */}
        <path
          d="M 79 138 Q 97 123 128 124 L 122 135 Q 98 134 86 144 Z"
          fill="#CA844B"
          stroke={OUTLINE}
          strokeWidth={3.6}
          strokeLinejoin="round"
        />

        {/* Single Curved Segmented Tail (fixed: no duplicated stub on left) */}
        {TAIL_SEGMENTS.map((seg, idx) => (
          <path
            key={idx}
            d={seg.d}
            fill={seg.fill}
            stroke={OUTLINE}
            strokeWidth={3.8}
            strokeLinejoin="round"
          />
        ))}

        {/* Tucked Paws */}
        <path
          d="M 116 116 L 127 132 C 129 135 133 136 135 134 C 132 130 130 125 126 116 Z"
          fill="#92522A"
          stroke={OUTLINE}
          strokeWidth={3.6}
          strokeLinejoin="round"
        />
        <path
          d="M 101 118 L 115 134 C 118 138 123 141 126 139 C 127 138 126 135 123 133 C 126 136 130 137 131 135 C 131 132 125 128 121 122 L 116 113 Z"
          fill="#A86436"
          stroke={OUTLINE}
          strokeWidth={3.8}
          strokeLinejoin="round"
        />

        {/* Curled Mosaic Carapace Shell */}
        {SHELL_SEGMENTS.map((seg, idx) => (
          <g key={idx}>
            <path
              d={ringSectorPath(CX, CY, seg.midR, R_OUTER, seg.startDeg, seg.endDeg)}
              fill={seg.outerFill}
              stroke={OUTLINE}
              strokeWidth={3.6}
              strokeLinejoin="round"
            />
            <path
              d={ringSectorPath(CX, CY, R_INNER, seg.midR, seg.startDeg, seg.endDeg)}
              fill={seg.innerFill}
              stroke={OUTLINE}
              strokeWidth={3.6}
              strokeLinejoin="round"
            />
          </g>
        ))}

        {/* Head & Snout */}
        <path
          d="M 122 72 C 132 58 150 58 161 73 C 169 85 172 103 173 116 C 173 124 166 128 156 128 C 139 128 123 123 115 113 C 112 101 114 84 122 72 Z"
          fill="#A86436"
          stroke={OUTLINE}
          strokeWidth={4}
          strokeLinejoin="round"
        />

        {/* Near Ear */}
        <path
          d="M 127 80 C 116 77 113 60 121 55 C 129 51 139 63 138 78"
          fill="#A86436"
          stroke={OUTLINE}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 123 61 C 128 63 132 70 131 76"
          stroke={OUTLINE}
          strokeWidth={3.2}
          strokeLinecap="round"
        />

        {/* Snout Tip */}
        <ellipse
          cx={166}
          cy={121}
          rx={9}
          ry={6.2}
          transform="rotate(-22 166 121)"
          fill={OUTLINE}
        />

        {/* Mood-Adapted Eye */}
        {mood === 'listening' ? (
          <path
            d="M 140 101 Q 147 93 154 101"
            stroke={OUTLINE}
            strokeWidth={3.8}
            strokeLinecap="round"
          />
        ) : mood === 'empty' ? (
          <>
            <circle cx={147} cy={100} r={6.2} fill={OUTLINE} />
            <circle cx={149} cy={97.8} r={2.1} fill="#FFFDF9" />
            <path
              d="M 140 90 Q 147 86 154 90"
              stroke={OUTLINE}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <circle cx={147} cy={100} r={6.2} fill={OUTLINE} />
            <circle cx={148.8} cy={98} r={2.1} fill="#FFFDF9" />
          </>
        )}

        {/* Central Medallion (Flat amber circle + inner ring, zero gradients) */}
        <circle
          cx={CX}
          cy={CY}
          r={23}
          fill="#D98A3A"
          stroke={OUTLINE}
          strokeWidth={4.2}
        />
        <circle cx={CX} cy={CY} r={18.2} fill="#E39745" />

        {/* Mood-Adapted Center Emblem */}
        {mood === 'downloading' && (
          <path
            d="M 98 89 L 98 108 M 90 101 L 98 110 L 106 101 M 89 113 L 107 113"
            stroke="#FFFDF9"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {mood === 'listening' && (
          <g>
            <rect
              x={89.5}
              y={96}
              width={4.2}
              height={12}
              rx={2.1}
              fill="#FFFDF9"
              stroke={OUTLINE}
              strokeWidth={1.6}
            />
            <rect
              x={96}
              y={90}
              width={4.2}
              height={18}
              rx={2.1}
              fill="#FFFDF9"
              stroke={OUTLINE}
              strokeWidth={1.6}
            />
            <rect
              x={102.5}
              y={94}
              width={4.2}
              height={14}
              rx={2.1}
              fill="#FFFDF9"
              stroke={OUTLINE}
              strokeWidth={1.6}
            />
          </g>
        )}

        {mood === 'empty' && (
          <g>
            <circle
              cx={96.5}
              cy={98.5}
              r={7.5}
              stroke="#FFFDF9"
              strokeWidth={3.4}
            />
            <path
              d="M 102.2 104.2 L 108.5 110.5"
              stroke="#FFFDF9"
              strokeWidth={3.6}
              strokeLinecap="round"
            />
          </g>
        )}

        {mood === 'updating' && (
          <g className="animate-toca-spin" style={{ transformOrigin: `${CX}px ${CY}px` }}>
            <path
              d="M 90.5 96.5 A 9 9 0 0 1 106 94 M 106 89 L 106.5 94.8 L 100.8 95.2"
              stroke="#FFFDF9"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 105.5 103.5 A 9 9 0 0 1 90 106 M 90 111 L 89.5 105.2 L 95.2 104.8"
              stroke="#FFFDF9"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {mood === 'idle' && (
          <path
            d="M 92 90.5 C 92 88.8 93.8 87.8 95.3 88.6 L 109.2 97.6 C 110.6 98.5 110.6 101.5 109.2 102.4 L 95.3 111.4 C 93.8 112.2 92 111.2 92 109.5 Z"
            fill="#FFFDF9"
            stroke={OUTLINE}
            strokeWidth={3.2}
            strokeLinejoin="round"
          />
        )}
      </g>
    </svg>
  );
}
