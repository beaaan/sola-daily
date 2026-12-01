import type { ColorMask, PuzzleTile, SimulationResult } from '../../shared/types';
import { COLOR_META } from '../../shared/engine';

type OpticsBoardProps = {
  size: number;
  tiles: readonly PuzzleTile[];
  rotations: readonly number[];
  sim: SimulationResult;
  dark: boolean;
  interactive: boolean;
  hintRotIndex: number | null;
  onRotateTile?: (rotIndex: number, isWedge: boolean) => void;
  /** Optional compact preview mode for inline splash card */
  compact?: boolean;
};

function beamColor(mask: ColorMask, dark: boolean): string {
  const m = COLOR_META[mask];
  return dark ? m.darkHex : m.hex;
}

function primaryPips(mask: ColorMask): ColorMask[] {
  const out: ColorMask[] = [];
  if (mask & 1) out.push(1);
  if (mask & 2) out.push(2);
  if (mask & 4) out.push(4);
  return out;
}

const EMITTER_ANGLE: Record<number, number> = {
  0: 0, // North
  1: 90, // East
  2: 180, // South
  3: 270, // West
};

export function OpticsBoard({
  size,
  tiles,
  rotations,
  sim,
  dark,
  interactive,
  hintRotIndex,
  onRotateTile,
  compact = false,
}: OpticsBoardProps) {
  const pad = 12;
  const cell = 100;
  const vb = size * cell + pad * 2;

  const crystalMap = new Map<string, (typeof sim.crystals)[number]>();
  for (const c of sim.crystals) {
    crystalMap.set(`${c.x},${c.y}`, c);
  }

  return (
    <div
      className={`relative rounded-2xl border shadow-md select-none ${
        compact ? 'p-1.5' : 'p-2 sm:p-2.5'
      }`}
      style={{
        backgroundColor: 'var(--sola-tray)',
        borderColor: 'var(--sola-border-strong)',
        boxShadow: dark
          ? '0 14px 36px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,235,200,0.06)'
          : '0 12px 30px rgba(72,54,28,0.12), inset 0 1px 0 rgba(255,255,255,0.75)',
      }}
    >
      <svg
        viewBox={`0 0 ${vb} ${vb}`}
        className="block w-full h-full"
        role="img"
        aria-label={`SOLA ${size} by ${size} optical puzzle board`}
      >
        <defs>
          <filter id="sola-beam-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="5.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="sola-brass-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--sola-brass-light)" />
            <stop offset="52%" stopColor="var(--sola-brass)" />
            <stop offset="100%" stopColor="var(--sola-brass-dark)" />
          </linearGradient>
          <linearGradient id="sola-mirror-blade" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={dark ? '#93A4B8' : '#E2E8F0'} />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={dark ? '#7E91A8' : '#CBD5E1'} />
          </linearGradient>
          <linearGradient id="sola-glass-wedge" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor={dark ? '#E0F2FE' : '#FFFFFF'} stopOpacity="0.92" />
            <stop offset="65%" stopColor={dark ? '#7DD3FC' : '#BAE6FD'} stopOpacity="0.58" />
            <stop offset="100%" stopColor={dark ? '#38BDF8' : '#7DD3FC'} stopOpacity="0.72" />
          </linearGradient>
        </defs>

        {/* Layer 1: Ceramic Board Cells */}
        <g transform={`translate(${pad}, ${pad})`}>
          {Array.from({ length: size * size }).map((_, idx) => {
            const x = idx % size;
            const y = Math.floor(idx / size);
            return (
              <rect
                key={`cell-${x}-${y}`}
                x={x * cell + 3}
                y={y * cell + 3}
                width={cell - 6}
                height={cell - 6}
                rx={12}
                fill="var(--sola-cell)"
                stroke="var(--sola-cell-line)"
                strokeWidth={1.6}
              />
            );
          })}

          {/* Layer 2: Fixed Stone Pillars */}
          {tiles
            .filter((t) => t.kind === 'pillar')
            .map((t) => {
              const px = t.x * cell;
              const py = t.y * cell;
              return (
                <g key={`pillar-${t.x}-${t.y}`} transform={`translate(${px}, ${py})`}>
                  <rect
                    x={11}
                    y={11}
                    width={78}
                    height={78}
                    rx={14}
                    fill="var(--sola-pillar)"
                    stroke="var(--sola-pillar-edge)"
                    strokeWidth={2.5}
                  />
                  <rect
                    x={21}
                    y={21}
                    width={58}
                    height={58}
                    rx={8}
                    fill="none"
                    stroke="var(--sola-pillar-edge)"
                    strokeOpacity={0.55}
                    strokeWidth={1.5}
                  />
                  <line
                    x1={32}
                    y1={32}
                    x2={68}
                    y2={68}
                    stroke="var(--sola-pillar-edge)"
                    strokeOpacity={0.4}
                    strokeWidth={1.5}
                  />
                  <line
                    x1={68}
                    y1={32}
                    x2={32}
                    y2={68}
                    stroke="var(--sola-pillar-edge)"
                    strokeOpacity={0.4}
                    strokeWidth={1.5}
                  />
                </g>
              );
            })}

          {/* Layer 3: Additive Chromatic Light Beams */}
          <g pointerEvents="none">
            {sim.segments.map((seg, i) => {
              const col = beamColor(seg.color, dark);
              const x1 = seg.x1 * cell;
              const y1 = seg.y1 * cell;
              const x2 = seg.x2 * cell;
              const y2 = seg.y2 * cell;
              const isSunbeam = seg.color === 7;
              return (
                <g key={`beam-${i}`}>
                  {/* Soft atmospheric glow */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={col}
                    strokeWidth={isSunbeam ? 20 : 16}
                    strokeLinecap="round"
                    strokeOpacity={dark ? 0.34 : 0.24}
                    filter="url(#sola-beam-glow)"
                  />
                  {/* Saturated core */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={col}
                    strokeWidth={isSunbeam ? 8 : 6.5}
                    strokeLinecap="round"
                  />
                  {/* Animated luminous filament */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isSunbeam ? '#FFFFFF' : '#FFFDF8'}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeOpacity={0.85}
                    strokeDasharray="6 10"
                    className="sola-beam-flow"
                  />
                </g>
              );
            })}
          </g>

          {/* Layer 4: Chromatic Crystals (Targets) */}
          {tiles
            .filter((t) => t.kind === 'crystal' && t.color)
            .map((t) => {
              const cx = t.x * cell + 50;
              const cy = t.y * cell + 50;
              const target = t.color!;
              const state = crystalMap.get(`${t.x},${t.y}`);
              const status = state?.status ?? 'unlit';
              const col = beamColor(target, dark);
              const pips = primaryPips(target);
              const isFused = pips.length > 1;
              const isLit = status === 'lit';
              const isPartial = status === 'partial';
              const isClash = status === 'clash';

              return (
                <g key={`crystal-${t.x}-${t.y}`}>
                  {/* Lit radial bloom ripple */}
                  {isLit && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={32}
                      fill="none"
                      stroke={col}
                      strokeWidth={3}
                      className="sola-crystal-ripple"
                    />
                  )}

                  {/* Outer carved bezel */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={35}
                    fill={
                      isLit
                        ? col
                        : isPartial
                          ? col
                          : 'var(--sola-surface)'
                    }
                    fillOpacity={isLit ? 0.22 : isPartial ? 0.1 : 0.85}
                    stroke={isClash ? '#EF4444' : col}
                    strokeWidth={isLit ? 3 : 2.2}
                    strokeDasharray={isClash ? '5 4' : undefined}
                  />

                  {/* Faceted diamond gem */}
                  <polygon
                    points={`${cx},${cy - 23} ${cx + 21},${cy} ${cx},${cy + 23} ${cx - 21},${cy}`}
                    fill={isLit ? col : isPartial ? col : 'transparent'}
                    fillOpacity={isLit ? 0.92 : isPartial ? 0.34 : 0}
                    stroke={col}
                    strokeWidth={isLit ? 2.5 : 2.4}
                    strokeLinejoin="round"
                  />
                  {/* Inner facet highlight */}
                  <polygon
                    points={`${cx},${cy - 13} ${cx + 11},${cy} ${cx},${cy + 13} ${cx - 11},${cy}`}
                    fill={isLit ? '#FFFFFF' : col}
                    fillOpacity={isLit ? 0.45 : 0.14}
                  />

                  {/* Recipe dots for fused crystals when not yet lit (zero-prose accessibility!) */}
                  {isFused && !isLit && !compact && (
                    <g>
                      {pips.map((p, idx) => {
                        const spacing = pips.length === 3 ? 11 : 13;
                        const offsetX = (idx - (pips.length - 1) / 2) * spacing;
                        const pipLit = state ? Boolean(state.receivedColor & p) : false;
                        return (
                          <circle
                            key={`pip-${p}`}
                            cx={cx + offsetX}
                            cy={cy + 31}
                            r={4.2}
                            fill={beamColor(p, dark)}
                            stroke={pipLit ? '#FFFFFF' : 'var(--sola-surface)'}
                            strokeWidth={pipLit ? 1.8 : 1.2}
                          />
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })}

          {/* Layer 5: Primary Emitters */}
          {tiles
            .filter((t) => t.kind === 'emitter' && t.color)
            .map((t) => {
              const cx = t.x * cell + 50;
              const cy = t.y * cell + 50;
              const col = beamColor(t.color!, dark);
              const angle = EMITTER_ANGLE[t.rotation] ?? 0;

              return (
                <g
                  key={`emitter-${t.x}-${t.y}`}
                  transform={`translate(${cx}, ${cy}) rotate(${angle})`}
                >
                  {/* Directional aperture barrel */}
                  <rect
                    x={-11}
                    y={-40}
                    width={22}
                    height={26}
                    rx={5}
                    fill="url(#sola-brass-grad)"
                    stroke="var(--sola-brass-dark)"
                    strokeWidth={1.6}
                  />
                  {/* Outer bronze lamp housing */}
                  <circle
                    cx={0}
                    cy={0}
                    r={28}
                    fill="var(--sola-surface)"
                    stroke="url(#sola-brass-grad)"
                    strokeWidth={4.5}
                  />
                  {/* Glowing chromatic lens */}
                  <circle
                    cx={0}
                    cy={0}
                    r={17}
                    fill={col}
                    filter="url(#sola-beam-glow)"
                  />
                  <circle cx={-4} cy={-4} r={5} fill="#FFFFFF" fillOpacity={0.55} />
                  {/* Tiny directional chevron */}
                  <polygon
                    points="0,-36 5,-28 -5,-28"
                    fill="#FFFFFF"
                    fillOpacity={0.9}
                  />
                </g>
              );
            })}

          {/* Layer 6: Interactive Rotatable Brass Mirrors & Glass Wedges */}
          {tiles
            .filter((t) => t.rotatable && t.rotIndex !== undefined)
            .map((t) => {
              const rotIdx = t.rotIndex!;
              const rot = rotations[rotIdx] ?? t.rotation;
              const cx = t.x * cell + 50;
              const cy = t.y * cell + 50;
              const isHint = hintRotIndex === rotIdx;
              const isWedge = t.kind === 'wedge';
              // Mirror: rot=0 ('/') is -45deg from horizontal (or +45deg from vertical);
              // wait: line from bottom-left (-26,+26) to top-right (+26,-26) is '/' at 0deg,
              // rotating +90deg maps it to (-26,-26)->(+26,+26) which is '\'!
              const angle = isWedge ? rot * 90 : rot * 90;

              return (
                <g
                  key={`rot-${t.x}-${t.y}`}
                  data-testid={`tile-${t.x}-${t.y}`}
                  data-kind={t.kind}
                  data-rot={rot}
                  role={interactive ? 'button' : undefined}
                  tabIndex={interactive ? 0 : undefined}
                  aria-label={`${isWedge ? 'Glass splitter wedge' : 'Brass mirror'} at column ${t.x + 1} row ${t.y + 1}, tap to rotate`}
                  onClick={() => {
                    if (interactive && onRotateTile) {
                      onRotateTile(rotIdx, isWedge);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      interactive &&
                      onRotateTile &&
                      (e.key === 'Enter' || e.key === ' ')
                    ) {
                      e.preventDefault();
                      onRotateTile(rotIdx, isWedge);
                    }
                  }}
                  style={{
                    cursor: interactive ? 'pointer' : 'default',
                    outline: 'none',
                  }}
                  className={interactive ? 'group' : undefined}
                >
                  {/* Full-cell invisible hit area for effortless mobile tapping */}
                  <rect
                    x={t.x * cell + 2}
                    y={t.y * cell + 2}
                    width={cell - 4}
                    height={cell - 4}
                    rx={12}
                    fill="transparent"
                  />

                  {/* Contextual hint pulse ring */}
                  {isHint && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={42}
                      fill="none"
                      stroke="var(--sola-accent)"
                      strokeWidth={3.5}
                      strokeDasharray="7 5"
                      className="sola-hint-ring"
                    />
                  )}

                  {/* Recessed interactive brass socket dial */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={34}
                    fill="var(--sola-surface)"
                    fillOpacity={dark ? 0.52 : 0.65}
                    stroke="url(#sola-brass-grad)"
                    strokeWidth={2.4}
                    className={interactive ? 'transition-opacity group-hover:opacity-100' : ''}
                  />
                  {/* Subtle cardinal brass tick marks */}
                  <circle
                    cx={cx}
                    cy={cy - 34}
                    r={2.2}
                    fill="var(--sola-brass)"
                  />
                  <circle
                    cx={cx + 34}
                    cy={cy}
                    r={2.2}
                    fill="var(--sola-brass)"
                  />
                  <circle
                    cx={cx}
                    cy={cy + 34}
                    r={2.2}
                    fill="var(--sola-brass)"
                  />
                  <circle
                    cx={cx - 34}
                    cy={cy}
                    r={2.2}
                    fill="var(--sola-brass)"
                  />

                  {/* Rotating Optical Element */}
                  <g
                    transform={`translate(${cx}, ${cy})`}
                  >
                    <g
                      className="sola-rotator"
                      style={{ transform: `rotate(${angle}deg)` }}
                    >
                      {isWedge ? (
                        /* Faceted Glass Splitting Wedge (rot=0 -> apex points North) */
                        <g>
                          {/* Translucent crystal triangular prism */}
                          <polygon
                            points="0,-24 23,16 -23,16"
                            fill="url(#sola-glass-wedge)"
                            stroke={dark ? '#BAE6FD' : '#0284C7'}
                            strokeWidth={2}
                            strokeLinejoin="round"
                          />
                          {/* Specular spine line showing split axis */}
                          <line
                            x1={0}
                            y1={-21}
                            x2={0}
                            y2={13}
                            stroke="#FFFFFF"
                            strokeWidth={1.6}
                            strokeOpacity={0.75}
                          />
                          {/* Solid dark-brass flat blocking base bar */}
                          <rect
                            x={-24}
                            y={13}
                            width={48}
                            height={8}
                            rx={3}
                            fill="url(#sola-brass-grad)"
                            stroke="var(--sola-brass-dark)"
                            strokeWidth={1.4}
                          />
                          {/* Sharp apex highlight gem */}
                          <circle cx={0} cy={-22} r={3.2} fill="#FFFFFF" />
                        </g>
                      ) : (
                        /* Brass-Mounted Diagonal Optical Mirror (rot=0 -> '/') */
                        <g>
                          {/* Brass backing bar */}
                          <line
                            x1={-23}
                            y1={23}
                            x2={23}
                            y2={-23}
                            stroke="url(#sola-brass-grad)"
                            strokeWidth={11}
                            strokeLinecap="round"
                          />
                          {/* Reflective silvered optical face */}
                          <line
                            x1={-21}
                            y1={21}
                            x2={21}
                            y2={-21}
                            stroke="url(#sola-mirror-blade)"
                            strokeWidth={5.2}
                            strokeLinecap="round"
                          />
                          {/* Center brass pivot pin */}
                          <circle
                            cx={0}
                            cy={0}
                            r={4.2}
                            fill="var(--sola-brass-light)"
                            stroke="var(--sola-brass-dark)"
                            strokeWidth={1.3}
                          />
                        </g>
                      )}
                    </g>
                  </g>
                </g>
              );
            })}
        </g>
      </svg>
    </div>
  );
}
