import type {
  BeamSegment,
  ColorMask,
  CrystalState,
  CrystalStatus,
  DailyTriad,
  Dir,
  PrimaryColor,
  PuzzleTile,
  SimulationResult,
  StageId,
  StagePuzzle,
} from './types';

export const EPOCH_UTC_MS = Date.UTC(2026, 10, 1); // 2026-11-01 -> SOLA #1

const DX: readonly [number, number, number, number] = [0, 1, 0, -1];
const DY: readonly [number, number, number, number] = [-1, 0, 1, 0];

/**
 * Reflection lookup for 2-state Brass Mirror:
 * state 0 = '/'  (N<->E, S<->W)
 * state 1 = '\'  (N<->W, S<->E)
 */
const MIRROR_REFLECT: readonly [
  readonly [Dir, Dir, Dir, Dir],
  readonly [Dir, Dir, Dir, Dir],
] = [
  [1, 0, 3, 2],
  [3, 2, 1, 0],
];

/**
 * Faceted Glass Wedge (4-state, apex points in direction `rot`: 0=N, 1=E, 2=S, 3=W):
 * - Beam traveling directly into the apex (inDir === (rot + 2) % 4) SPLITS 90° left & right.
 * - Beam hitting either sloped crystal side (inDir === (rot + 1) % 4 or (rot + 3) % 4) DEFLECTS out the apex (rot).
 * - Beam hitting the flat brass back (inDir === rot) is BLOCKED.
 */
export function wedgeOutputs(inDir: Dir, rot: number): Dir[] {
  const apex = (((rot % 4) + 4) % 4) as Dir;
  const intoApex = ((apex + 2) % 4) as Dir;
  if (inDir === intoApex) {
    return [((apex + 1) % 4) as Dir, ((apex + 3) % 4) as Dir];
  }
  if (inDir === apex) {
    return [];
  }
  return [apex];
}

export function getTodayUtcDayKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isValidDayKey(dayKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  const parsed = Date.parse(`${dayKey}T00:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  return getTodayUtcDayKey(parsed) === dayKey;
}

export function shiftDayKey(dayKey: string, deltaDays: number): string {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  return getTodayUtcDayKey(ms + deltaDays * 86_400_000);
}

export function getPuzzleNumber(dayKey: string): number {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  const diff = Math.floor((ms - EPOCH_UTC_MS) / 86_400_000) + 1;
  return Math.max(1, diff);
}

export function getRecentDayKeys(todayDayKey: string, count: number = 7): string[] {
  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    keys.push(shiftDayKey(todayDayKey, -i));
  }
  return keys;
}

/** Deterministic string hash (FNV-1a 32-bit) */
function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic Mulberry32 PRNG */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, maxInclusive: number): number {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function tileMod(kind: PuzzleTile['kind']): number {
  if (kind === 'mirror') return 2;
  if (kind === 'wedge') return 4;
  return 1;
}

export function tapsBetween(fromRot: number, toRot: number, mod: number): number {
  return ((toRot - fromRot) % mod + mod) % mod;
}

/**
 * Pure deterministic optical ray-tracer.
 * Guarantees loop termination via visited (x, y, inDir, primaryColor) tracking.
 * Aggregates additive chromatic bitmasks per half-cell segment so overlapping
 * beams render in their true fused hue (Violet, Flame, Jade, Sunbeam White).
 */
export function simulateBoard(
  size: number,
  tiles: readonly PuzzleTile[],
  rotations: readonly number[]
): SimulationResult {
  const grid: PuzzleTile[] = new Array(size * size);
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    grid[t.y * size + t.x] = t;
  }

  // Track additive color per undirected half-edge: cell (x,y) center <-> edge dir
  const halfEdgeColors = new Map<string, number>();
  const addHalfEdge = (x: number, y: number, dir: Dir, color: PrimaryColor) => {
    const key = `${x},${y},${dir}`;
    halfEdgeColors.set(key, (halfEdgeColors.get(key) ?? 0) | color);
  };

  // Track received color mask at each crystal cell
  const crystalReceived = new Map<number, number>();
  const visited = new Set<number>();

  type Ray = { x: number; y: number; dir: Dir; color: PrimaryColor };
  const queue: Ray[] = [];

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    if (t.kind === 'emitter' && t.color) {
      const primary = t.color as PrimaryColor;
      const dir = (t.rotation & 3) as Dir;
      addHalfEdge(t.x, t.y, dir, primary);
      const nx = t.x + DX[dir]!;
      const ny = t.y + DY[dir]!;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        queue.push({ x: nx, y: ny, dir, color: primary });
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const ray = queue[head++]!;
    const cellIdx = ray.y * size + ray.x;
    const visitKey = (cellIdx << 5) | (ray.dir << 3) | ray.color;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const tile = grid[cellIdx];
    if (!tile) continue;

    // Entering cell from opposite of travel direction
    const enterEdge = ((ray.dir + 2) % 4) as Dir;

    if (tile.kind === 'pillar' || tile.kind === 'emitter') {
      // Beam terminates at the outer edge of a stone pillar / emitter housing
      continue;
    }

    // Beam enters cell center
    addHalfEdge(ray.x, ray.y, enterEdge, ray.color);

    let outDirs: Dir[];
    if (tile.kind === 'empty') {
      outDirs = [ray.dir];
    } else if (tile.kind === 'crystal') {
      crystalReceived.set(cellIdx, (crystalReceived.get(cellIdx) ?? 0) | ray.color);
      outDirs = [ray.dir];
    } else if (tile.kind === 'mirror') {
      const rot = (rotations[tile.rotIndex!] ?? tile.rotation) & 1;
      outDirs = [MIRROR_REFLECT[rot]![ray.dir]!];
    } else if (tile.kind === 'wedge') {
      const rot = rotations[tile.rotIndex!] ?? tile.rotation;
      outDirs = wedgeOutputs(ray.dir, rot);
    } else {
      outDirs = [];
    }

    for (let j = 0; j < outDirs.length; j++) {
      const outDir = outDirs[j]!;
      addHalfEdge(ray.x, ray.y, outDir, ray.color);
      const nx = ray.x + DX[outDir]!;
      const ny = ray.y + DY[outDir]!;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        queue.push({ x: nx, y: ny, dir: outDir, color: ray.color });
      }
    }
  }

  const segments: BeamSegment[] = [];
  for (const [key, mask] of halfEdgeColors) {
    const parts = key.split(',');
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    const dir = Number(parts[2]) as Dir;
    const cx = x + 0.5;
    const cy = y + 0.5;
    segments.push({
      x1: cx,
      y1: cy,
      x2: cx + DX[dir]! * 0.5,
      y2: cy + DY[dir]! * 0.5,
      color: mask as ColorMask,
    });
  }

  const crystals: CrystalState[] = [];
  let litCount = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    if (t.kind === 'crystal' && t.color) {
      const received = crystalReceived.get(t.y * size + t.x) ?? 0;
      const target = t.color;
      let status: CrystalStatus;
      if (received === target) {
        status = 'lit';
        litCount++;
      } else if (received === 0) {
        status = 'unlit';
      } else if ((received & ~target) !== 0) {
        status = 'clash';
      } else {
        status = 'partial';
      }
      crystals.push({
        x: t.x,
        y: t.y,
        targetColor: target,
        receivedColor: received,
        status,
      });
    }
  }

  return {
    segments,
    crystals,
    litCount,
    totalCrystals: crystals.length,
    solved: crystals.length > 0 && litCount === crystals.length,
  };
}

/**
 * Fast lightweight solver-check (skips segment creation) for exhaustive uniqueness proof.
 */
function checkSolvedFast(
  size: number,
  grid: readonly PuzzleTile[],
  emitters: readonly PuzzleTile[],
  crystals: readonly PuzzleTile[],
  rotations: readonly number[]
): { solved: boolean; litCount: number; receivedByCell: Int8Array } {
  const totalCells = size * size;
  const received = new Int8Array(totalCells);
  const visited = new Uint8Array(totalCells * 32);

  // Small flat queue arrays to avoid GC churn inside exhaustive search
  const qx: number[] = [];
  const qy: number[] = [];
  const qd: number[] = [];
  const qc: number[] = [];

  for (let i = 0; i < emitters.length; i++) {
    const e = emitters[i]!;
    const dir = (e.rotation & 3) as Dir;
    const nx = e.x + DX[dir]!;
    const ny = e.y + DY[dir]!;
    if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
      qx.push(nx);
      qy.push(ny);
      qd.push(dir);
      qc.push(e.color!);
    }
  }

  let head = 0;
  while (head < qx.length) {
    const x = qx[head]!;
    const y = qy[head]!;
    const dir = qd[head]! as Dir;
    const color = qc[head]!;
    head++;

    const cellIdx = y * size + x;
    const visitKey = (cellIdx << 5) | (dir << 3) | color;
    if (visited[visitKey]) continue;
    visited[visitKey] = 1;

    const tile = grid[cellIdx]!;
    if (tile.kind === 'pillar' || tile.kind === 'emitter') continue;

    if (tile.kind === 'crystal') {
      received[cellIdx] = (received[cellIdx]! | color);
      const nx = x + DX[dir]!;
      const ny = y + DY[dir]!;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        qx.push(nx);
        qy.push(ny);
        qd.push(dir);
        qc.push(color);
      }
    } else if (tile.kind === 'empty') {
      const nx = x + DX[dir]!;
      const ny = y + DY[dir]!;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        qx.push(nx);
        qy.push(ny);
        qd.push(dir);
        qc.push(color);
      }
    } else if (tile.kind === 'mirror') {
      const rot = (rotations[tile.rotIndex!] ?? tile.rotation) & 1;
      const nd = MIRROR_REFLECT[rot]![dir]!;
      const nx = x + DX[nd]!;
      const ny = y + DY[nd]!;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        qx.push(nx);
        qy.push(ny);
        qd.push(nd);
        qc.push(color);
      }
    } else if (tile.kind === 'wedge') {
      const rot = rotations[tile.rotIndex!] ?? tile.rotation;
      const apex = (((rot % 4) + 4) % 4) as Dir;
      const intoApex = ((apex + 2) % 4) as Dir;
      if (dir === intoApex) {
        const d1 = ((apex + 1) % 4) as Dir;
        const d2 = ((apex + 3) % 4) as Dir;
        const n1x = x + DX[d1]!;
        const n1y = y + DY[d1]!;
        if (n1x >= 0 && n1x < size && n1y >= 0 && n1y < size) {
          qx.push(n1x);
          qy.push(n1y);
          qd.push(d1);
          qc.push(color);
        }
        const n2x = x + DX[d2]!;
        const n2y = y + DY[d2]!;
        if (n2x >= 0 && n2x < size && n2y >= 0 && n2y < size) {
          qx.push(n2x);
          qy.push(n2y);
          qd.push(d2);
          qc.push(color);
        }
      } else if (dir !== apex) {
        const nx = x + DX[apex]!;
        const ny = y + DY[apex]!;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          qx.push(nx);
          qy.push(ny);
          qd.push(apex);
          qc.push(color);
        }
      }
    }
  }

  let litCount = 0;
  for (let i = 0; i < crystals.length; i++) {
    const c = crystals[i]!;
    if (received[c.y * size + c.x] === c.color) {
      litCount++;
    }
  }
  return {
    solved: crystals.length > 0 && litCount === crystals.length,
    litCount,
    receivedByCell: received,
  };
}

/**
 * Exhaustively enumerates ALL rotation states for a puzzle.
 * Returns up to `maxSolutions` solutions so we can prove uniqueness (count === 1).
 */
export function solveExhaustively(
  size: number,
  tiles: readonly PuzzleTile[],
  maxSolutions: number = 2
): number[][] {
  const grid: PuzzleTile[] = new Array(size * size);
  const emitters: PuzzleTile[] = [];
  const crystals: PuzzleTile[] = [];
  const rotatables: PuzzleTile[] = [];

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    grid[t.y * size + t.x] = t;
    if (t.kind === 'emitter') emitters.push(t);
    else if (t.kind === 'crystal') crystals.push(t);
    else if (t.rotatable) rotatables[t.rotIndex!] = t;
  }

  const mods = rotatables.map((t) => tileMod(t.kind));
  const current = new Array<number>(rotatables.length).fill(0);
  const solutions: number[][] = [];

  const dfs = (idx: number) => {
    if (solutions.length >= maxSolutions) return;
    if (idx === rotatables.length) {
      if (checkSolvedFast(size, grid, emitters, crystals, current).solved) {
        solutions.push([...current]);
      }
      return;
    }
    const mod = mods[idx]!;
    for (let r = 0; r < mod; r++) {
      current[idx] = r;
      dfs(idx + 1);
      if (solutions.length >= maxSolutions) return;
    }
  };

  dfs(0);
  return solutions;
}

type StageSpec = {
  stageId: StageId;
  stageName: 'Dawn' | 'Fusion' | 'Prism';
  stageRoman: 'I' | 'II' | 'III';
  size: number;
  emitterCount: number;
  mirrorCount: number;
  wedgeCount: number;
  pillarCount: number;
  minCrystals: number;
  maxCrystals: number;
  requireFusion: boolean;
  minPar: number;
  maxPar: number;
};

const STAGE_SPECS: readonly [StageSpec, StageSpec, StageSpec] = [
  {
    stageId: 0,
    stageName: 'Dawn',
    stageRoman: 'I',
    size: 4,
    emitterCount: 1,
    mirrorCount: 3,
    wedgeCount: 0,
    pillarCount: 1,
    minCrystals: 1,
    maxCrystals: 2,
    requireFusion: false,
    minPar: 2,
    maxPar: 3,
  },
  {
    stageId: 1,
    stageName: 'Fusion',
    stageRoman: 'II',
    size: 5,
    emitterCount: 2,
    mirrorCount: 4,
    wedgeCount: 1,
    pillarCount: 2,
    minCrystals: 2,
    maxCrystals: 3,
    requireFusion: true,
    minPar: 4,
    maxPar: 6,
  },
  {
    stageId: 2,
    stageName: 'Prism',
    stageRoman: 'III',
    size: 6,
    emitterCount: 3,
    mirrorCount: 5,
    wedgeCount: 2,
    pillarCount: 3,
    minCrystals: 3,
    maxCrystals: 4,
    requireFusion: true,
    minPar: 6,
    maxPar: 10,
  },
];

const PRIMARIES: readonly PrimaryColor[] = [1, 2, 4];

function isFusedColor(mask: number): boolean {
  return mask === 3 || mask === 5 || mask === 6 || mask === 7;
}

function generateCandidateStage(
  spec: StageSpec,
  rng: () => number
): StagePuzzle | null {
  const { size } = spec;
  const totalCells = size * size;

  const grid: PuzzleTile[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      grid.push({ x, y, kind: 'empty', rotation: 0, rotatable: false });
    }
  }

  const occupied = new Set<number>();

  // 1. Place emitters on border cells pointing inward
  type BorderSlot = { x: number; y: number; dir: Dir };
  const borderSlots: BorderSlot[] = [];
  for (let i = 0; i < size; i++) {
    // Avoid extreme corners facing along borders; all inward slots are valid
    borderSlots.push({ x: i, y: 0, dir: 2 });
    borderSlots.push({ x: i, y: size - 1, dir: 0 });
    borderSlots.push({ x: 0, y: i, dir: 1 });
    borderSlots.push({ x: size - 1, y: i, dir: 3 });
  }

  const shuffledBorders = shuffle(borderSlots, rng);
  const shuffledColors = shuffle([...PRIMARIES], rng);
  const emitters: PuzzleTile[] = [];

  for (const slot of shuffledBorders) {
    if (emitters.length >= spec.emitterCount) break;
    const idx = slot.y * size + slot.x;
    if (occupied.has(idx)) continue;
    const nearConflict = emitters.some(
      (e) => Math.abs(e.x - slot.x) + Math.abs(e.y - slot.y) <= 1
    );
    if (nearConflict) continue;

    const color = shuffledColors[emitters.length % shuffledColors.length]!;
    const tile: PuzzleTile = {
      x: slot.x,
      y: slot.y,
      kind: 'emitter',
      rotation: slot.dir,
      color,
      rotatable: false,
    };
    grid[idx] = tile;
    occupied.add(idx);
    emitters.push(tile);
  }
  if (emitters.length < spec.emitterCount) return null;

  // 2. Constructive ray-sculpting: trace currently illuminated empty cells and
  //    place wedges & mirrors DIRECTLY onto active beams so every piece is live!
  const rotatables: PuzzleTile[] = [];
  const solutionRotations: number[] = [];

  const piecePlan: Array<'wedge' | 'mirror'> = [];
  for (let w = 0; w < spec.wedgeCount; w++) piecePlan.push('wedge');
  for (let m = 0; m < spec.mirrorCount; m++) piecePlan.push('mirror');

  for (const kind of piecePlan) {
    const sim = simulateBoard(size, grid, solutionRotations);
    // Collect empty cells currently crossed by at least one beam
    const litEmpty = new Map<number, Set<Dir>>();
    for (const seg of sim.segments) {
      const mx = (seg.x1 + seg.x2) / 2;
      const my = (seg.y1 + seg.y2) / 2;
      const cx = Math.floor(mx);
      const cy = Math.floor(my);
      const idx = cy * size + cx;
      if (occupied.has(idx)) continue;
      // Determine direction from center to segment endpoint
      const dx = seg.x2 - seg.x1;
      const dy = seg.y2 - seg.y1;
      let d: Dir;
      if (dx > 0.1) d = 1;
      else if (dx < -0.1) d = 3;
      else if (dy > 0.1) d = 2;
      else d = 0;
      const set = litEmpty.get(idx) ?? new Set<Dir>();
      set.add(d);
      litEmpty.set(idx, set);
    }

    const candidates = shuffle([...litEmpty.keys()], rng);
    if (candidates.length === 0) return null;

    let placed = false;
    for (const idx of candidates) {
      const x = idx % size;
      const y = Math.floor(idx / size);
      const dirs = [...(litEmpty.get(idx) ?? [])];

      if (kind === 'wedge') {
        // Orient wedge so its apex faces an incoming beam (for a clean 2-way split!)
        // or a sloped side deflects it cleanly inside the board
        const rots = shuffle([0, 1, 2, 3], rng);
        // Prefer apex splitting an active ray
        rots.sort((a, b) => {
          const aSplits = dirs.includes(a as Dir) ? 1 : 0;
          const bSplits = dirs.includes(b as Dir) ? 1 : 0;
          return bSplits - aSplits;
        });
        for (const rot of rots) {
          const rotIndex = rotatables.length;
          const tile: PuzzleTile = {
            x,
            y,
            kind: 'wedge',
            rotation: rot,
            rotatable: true,
            rotIndex,
          };
          grid[idx] = tile;
          rotatables.push(tile);
          solutionRotations.push(rot);
          occupied.add(idx);
          placed = true;
          break;
        }
      } else {
        // Place mirror with a rotation that keeps the reflected beam inside the grid
        const rots = shuffle([0, 1], rng);
        let chosenRot: number | null = null;
        for (const rot of rots) {
          // Check at least one outgoing reflected neighbor is in-bounds
          const anyInBounds = dirs.some((exitDir) => {
            const inDir = exitDir; // straight pass-through dir in empty cell
            const reflected = MIRROR_REFLECT[rot]![inDir]!;
            const nx = x + DX[reflected]!;
            const ny = y + DY[reflected]!;
            return nx >= 0 && nx < size && ny >= 0 && ny < size && !occupied.has(ny * size + nx);
          });
          if (anyInBounds) {
            chosenRot = rot;
            break;
          }
        }
        const rot = chosenRot ?? rots[0]!;
        const rotIndex = rotatables.length;
        const tile: PuzzleTile = {
          x,
          y,
          kind: 'mirror',
          rotation: rot,
          rotatable: true,
          rotIndex,
        };
        grid[idx] = tile;
        rotatables.push(tile);
        solutionRotations.push(rot);
        occupied.add(idx);
        placed = true;
      }
      if (placed) break;
    }
    if (!placed) return null;
  }

  // 3. Trace beams under the candidate solution to find illuminated empty cells
  const baseSim = simulateBoard(size, grid, solutionRotations);
  const cellColor = new Map<number, number>();
  for (const seg of baseSim.segments) {
    const x = Math.floor((seg.x1 + seg.x2) / 2);
    const y = Math.floor((seg.y1 + seg.y2) / 2);
    const idx = y * size + x;
    if (!occupied.has(idx)) {
      cellColor.set(idx, (cellColor.get(idx) ?? 0) | seg.color);
    }
  }

  // Place fixed stone pillars on UN-LIT empty cells (architectural framing + narrows alternate paths!)
  const unlitEmpty: number[] = [];
  for (let i = 0; i < totalCells; i++) {
    if (!occupied.has(i) && !cellColor.has(i)) {
      unlitEmpty.push(i);
    }
  }
  const shuffledUnlit = shuffle(unlitEmpty, rng);
  for (let p = 0; p < spec.pillarCount && p < shuffledUnlit.length; p++) {
    const idx = shuffledUnlit[p]!;
    const x = idx % size;
    const y = Math.floor(idx / size);
    grid[idx] = { x, y, kind: 'pillar', rotation: 0, rotatable: false };
    occupied.add(idx);
  }

  // 4. Select crystal cells that maximize sensitivity to rotatable tiles!
  //    Measure which empty lit cells change color when each rotatable tile is perturbed.
  const cellDeps = new Map<number, number>(); // idx -> bitmask of rotatable tiles that affect it
  for (let r = 0; r < rotatables.length; r++) {
    const mod = tileMod(rotatables[r]!.kind);
    const testRot = [...solutionRotations];
    for (let d = 1; d < mod; d++) {
      testRot[r] = (solutionRotations[r]! + d) % mod;
      const altSim = simulateBoard(size, grid, testRot);
      const altColor = new Map<number, number>();
      for (const seg of altSim.segments) {
        const x = Math.floor((seg.x1 + seg.x2) / 2);
        const y = Math.floor((seg.y1 + seg.y2) / 2);
        const idx = y * size + x;
        if (!occupied.has(idx)) {
          altColor.set(idx, (altColor.get(idx) ?? 0) | seg.color);
        }
      }
      for (const [idx, baseMask] of cellColor) {
        if ((altColor.get(idx) ?? 0) !== baseMask) {
          cellDeps.set(idx, (cellDeps.get(idx) ?? 0) | (1 << r));
        }
      }
    }
  }

  const allRotMask = (1 << rotatables.length) - 1;
  const fusedCandidates: Array<{ idx: number; color: ColorMask; deps: number }> = [];
  const primaryCandidates: Array<{ idx: number; color: ColorMask; deps: number }> = [];

  for (const [idx, mask] of cellColor) {
    if (mask === 0) continue;
    const deps = cellDeps.get(idx) ?? 0;
    if (deps === 0) continue; // Ignore cells unaffected by any rotatable piece
    if (isFusedColor(mask)) {
      fusedCandidates.push({ idx, color: mask as ColorMask, deps });
    } else {
      primaryCandidates.push({ idx, color: mask as ColorMask, deps });
    }
  }

  if (spec.requireFusion && fusedCandidates.length === 0) return null;

  // Greedily pick crystals to cover ALL rotatable tiles (allRotMask) while prioritizing fusion!
  const chosenCrystals: Array<{ idx: number; color: ColorMask; deps: number }> = [];
  let coveredMask = 0;

  if (spec.requireFusion) {
    const sortedFused = shuffle(fusedCandidates, rng).sort((a, b) => {
      if (b.color === 7 && a.color !== 7) return 1;
      if (a.color === 7 && b.color !== 7) return -1;
      return popcount(b.deps) - popcount(a.deps);
    });
    const first = sortedFused[0]!;
    chosenCrystals.push(first);
    coveredMask |= first.deps;
  }

  const allPool = shuffle([...fusedCandidates, ...primaryCandidates], rng);
  while (chosenCrystals.length < spec.maxCrystals) {
    const uncovered = allRotMask & ~coveredMask;
    let best: { idx: number; color: ColorMask; deps: number } | null = null;
    let bestGain = -1;

    for (const cand of allPool) {
      if (chosenCrystals.some((c) => c.idx === cand.idx)) continue;
      const gain = popcount(cand.deps & uncovered);
      const fusedBonus = isFusedColor(cand.color) ? 0.4 : 0;
      const score = gain + fusedBonus;
      if (score > bestGain) {
        bestGain = score;
        best = cand;
      }
    }
    if (!best) break;
    if (uncovered === 0 && chosenCrystals.length >= spec.minCrystals) break;
    chosenCrystals.push(best);
    coveredMask |= best.deps;
  }

  if (chosenCrystals.length < spec.minCrystals) return null;
  if (coveredMask !== allRotMask) return null; // Every rotatable must be load-bearing!

  const crystalTiles: PuzzleTile[] = [];
  for (const c of chosenCrystals) {
    const x = c.idx % size;
    const y = Math.floor(c.idx / size);
    const tile: PuzzleTile = {
      x,
      y,
      kind: 'crystal',
      rotation: 0,
      color: c.color,
      rotatable: false,
    };
    grid[c.idx] = tile;
    occupied.add(c.idx);
    crystalTiles.push(tile);
  }

  // 5. Exhaustive solver proof: MUST have EXACTLY ONE unique solution!
  const allSolutions = solveExhaustively(size, grid, 2);
  if (allSolutions.length !== 1) return null;
  const verifiedSolution = allSolutions[0]!;

  // 6. Pick a clean scrambled initial state with exact Par in [minPar, maxPar]
  //    and ideally 0 crystals lit initially (at most 1 teaser if Stage III).
  let bestStart: number[] | null = null;
  let bestLit = 999;
  let bestPar = 0;

  for (let attempt = 0; attempt < 40; attempt++) {
    const start = [...verifiedSolution];
    let totalTaps = 0;

    const order = shuffle(
      rotatables.map((_, idx) => idx),
      rng
    );
    for (const rIdx of order) {
      const mod = tileMod(rotatables[rIdx]!.kind);
      const remainingMax = spec.maxPar - totalTaps;
      if (remainingMax <= 0) break;

      if (mod === 2) {
        const mustFlip = totalTaps < spec.minPar;
        if (mustFlip || rng() < 0.7) {
          start[rIdx] = (verifiedSolution[rIdx]! + 1) % 2;
          totalTaps += 1;
        }
      } else {
        const maxSteps = Math.min(3, remainingMax);
        const steps = randInt(rng, 1, maxSteps);
        start[rIdx] = (verifiedSolution[rIdx]! - steps + 4) % 4;
        totalTaps += steps;
      }
    }

    if (totalTaps < spec.minPar || totalTaps > spec.maxPar) continue;

    let exactPar = 0;
    for (let i = 0; i < rotatables.length; i++) {
      exactPar += tapsBetween(
        start[i]!,
        verifiedSolution[i]!,
        tileMod(rotatables[i]!.kind)
      );
    }
    if (exactPar < spec.minPar || exactPar > spec.maxPar) continue;

    const startCheck = checkSolvedFast(size, grid, emitters, crystalTiles, start);
    if (startCheck.solved) continue;
    if (startCheck.litCount < bestLit) {
      bestLit = startCheck.litCount;
      bestStart = start;
      bestPar = exactPar;
      if (bestLit === 0) break;
    }
  }

  if (!bestStart) return null;
  if (spec.stageId < 2 && bestLit > 0) return null;
  if (spec.stageId === 2 && bestLit > 1) return null;

  const finalTiles = grid.map((t) =>
    t.rotatable ? { ...t, rotation: bestStart[t.rotIndex!]! } : t
  );

  return {
    stageId: spec.stageId,
    stageName: spec.stageName,
    stageRoman: spec.stageRoman,
    size,
    par: bestPar,
    tiles: finalTiles,
    initialRotations: bestStart,
    solutionRotations: verifiedSolution,
    crystalCount: crystalTiles.length,
    hasFusion: crystalTiles.some((c) => isFusedColor(c.color!)),
  };
}

function popcount(n: number): number {
  let x = n >>> 0;
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

export function generateStagePuzzle(
  dayKey: string,
  stageId: StageId
): StagePuzzle {
  const spec = STAGE_SPECS[stageId];
  const baseSeed = hashString(`sola-v1:${dayKey}:stage-${stageId}`);

  // Deterministic search loop — empirically succeeds within ~5-80 attempts (<15ms)
  for (let nonce = 0; nonce < 4000; nonce++) {
    const rng = createRng((baseSeed + Math.imul(nonce, 0x9e3779b1)) >>> 0);
    const candidate = generateCandidateStage(spec, rng);
    if (candidate) return candidate;
  }

  throw new Error(`Failed to generate valid unique SOLA stage ${stageId} for ${dayKey}`);
}

const triadCache = new Map<string, DailyTriad>();

export function generateDailyTriad(dayKey: string): DailyTriad {
  const cached = triadCache.get(dayKey);
  if (cached) return cached;

  const s0 = generateStagePuzzle(dayKey, 0);
  const s1 = generateStagePuzzle(dayKey, 1);
  const s2 = generateStagePuzzle(dayKey, 2);

  const triad: DailyTriad = {
    dayKey,
    puzzleNumber: getPuzzleNumber(dayKey),
    stages: [s0, s1, s2],
    totalPar: s0.par + s1.par + s2.par,
  };
  triadCache.set(dayKey, triad);
  return triad;
}

export function generatePracticeTriad(seedLabel: string): DailyTriad {
  const key = `practice-${seedLabel}`;
  const s0 = generateStagePuzzle(key, 0);
  const s1 = generateStagePuzzle(key, 1);
  const s2 = generateStagePuzzle(key, 2);
  return {
    dayKey: key,
    puzzleNumber: 0,
    stages: [s0, s1, s2],
    totalPar: s0.par + s1.par + s2.par,
  };
}

export function computeStageStars(taps: number, par: number, hints: number): 1 | 2 | 3 {
  if (taps <= par && hints === 0) return 3;
  if (taps <= par + 2 && hints <= 1) return 2;
  return 1;
}

export function computeCompositeScore(
  totalTaps: number,
  totalPar: number,
  totalHints: number,
  elapsedSec: number
): number {
  const excessTaps = Math.max(0, totalTaps - totalPar);
  const clampedTime = Math.max(1, Math.min(9999, Math.round(elapsedSec)));
  return Math.max(
    1,
    1_000_000 - excessTaps * 10_000 - totalHints * 15_000 - clampedTime
  );
}

/**
 * Server-side anti-cheat verification: checks that the submitted final rotations
 * genuinely solve all 3 stages of the deterministic daily triad.
 */
export function verifyDailySubmission(
  dayKey: string,
  finalRotations: readonly [readonly number[], readonly number[], readonly number[]]
): boolean {
  const triad = generateDailyTriad(dayKey);
  for (let i = 0; i < 3; i++) {
    const stage = triad.stages[i]!;
    const submitted = finalRotations[i];
    if (!submitted || submitted.length !== stage.solutionRotations.length) {
      return false;
    }
    const sim = simulateBoard(stage.size, stage.tiles, submitted);
    if (!sim.solved) return false;
  }
  return true;
}

/**
 * Returns the rotIndex of ONE misaligned rotatable tile for a gentle contextual hint.
 */
export function getHintTileIndex(
  stage: StagePuzzle,
  currentRotations: readonly number[]
): number | null {
  for (let i = 0; i < stage.solutionRotations.length; i++) {
    if (currentRotations[i] !== stage.solutionRotations[i]) {
      return i;
    }
  }
  return null;
}

export const COLOR_META: Record<
  ColorMask,
  { name: string; hex: string; glow: string; darkHex: string; short: string }
> = {
  1: { name: 'Coral', hex: '#E63946', glow: '#FF6B78', darkHex: '#FF5A67', short: 'R' },
  2: { name: 'Amber', hex: '#E89611', glow: '#FBBF24', darkHex: '#FBBF24', short: 'Y' },
  4: { name: 'Cobalt', hex: '#2563EB', glow: '#60A5FA', darkHex: '#4F8BFF', short: 'B' },
  3: { name: 'Flame', hex: '#F97316', glow: '#FB923C', darkHex: '#FB923C', short: 'R+Y' },
  5: { name: 'Violet', hex: '#9333EA', glow: '#C084FC', darkHex: '#B87BFF', short: 'R+B' },
  6: { name: 'Jade', hex: '#059669', glow: '#34D399', darkHex: '#34D399', short: 'Y+B' },
  7: { name: 'Sunbeam', hex: '#F59E0B', glow: '#FFFBEB', darkHex: '#FEF3C7', short: 'R+Y+B' },
};
