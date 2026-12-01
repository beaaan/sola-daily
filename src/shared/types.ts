export type Dir = 0 | 1 | 2 | 3; // 0=N, 1=E, 2=S, 3=W

/**
 * 3-bit additive chromatic color mask:
 * 1 = Coral Red (R)
 * 2 = Amber Gold (Y)
 * 4 = Cobalt Blue (B)
 * 3 = Flame Orange (R+Y)
 * 5 = Violet (R+B)
 * 6 = Jade Emerald (Y+B)
 * 7 = Sunbeam White (R+Y+B)
 */
export type PrimaryColor = 1 | 2 | 4;
export type ColorMask = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type TileKind =
  | 'empty'
  | 'pillar'
  | 'emitter'
  | 'crystal'
  | 'mirror'
  | 'wedge';

export type PuzzleTile = {
  x: number;
  y: number;
  kind: TileKind;
  /** For emitter: firing direction. For mirror: 0='/' 1='\'. For wedge: 0=N 1=E 2=S 3=W apex. */
  rotation: number;
  /** For emitter (PrimaryColor) or crystal (ColorMask). */
  color?: ColorMask;
  /** True for interactive tiles (mirror / wedge). */
  rotatable: boolean;
  /** Stable index in the rotatable array (0..k-1) if rotatable. */
  rotIndex?: number;
};

export type StageId = 0 | 1 | 2;

export type StagePuzzle = {
  stageId: StageId;
  stageName: 'Dawn' | 'Fusion' | 'Prism';
  stageRoman: 'I' | 'II' | 'III';
  size: number;
  par: number;
  tiles: PuzzleTile[];
  /** Starting rotations for rotatable tiles (indexed by rotIndex). */
  initialRotations: number[];
  /** Unique verified solved rotations (indexed by rotIndex). */
  solutionRotations: number[];
  /** Number of crystals on this stage. */
  crystalCount: number;
  /** True if at least one crystal requires a fused multi-primary color. */
  hasFusion: boolean;
};

export type DailyTriad = {
  dayKey: string; // YYYY-MM-DD (UTC)
  puzzleNumber: number; // #1 starting 2026-11-01
  stages: [StagePuzzle, StagePuzzle, StagePuzzle];
  totalPar: number;
};

export type BeamSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: ColorMask;
};

export type CrystalStatus = 'unlit' | 'partial' | 'lit' | 'clash';

export type CrystalState = {
  x: number;
  y: number;
  targetColor: ColorMask;
  receivedColor: number;
  status: CrystalStatus;
};

export type SimulationResult = {
  /** Merged per-cell-half segments with combined additive colors for clean rendering. */
  segments: BeamSegment[];
  crystals: CrystalState[];
  litCount: number;
  totalCrystals: number;
  solved: boolean;
};

export type StageOutcome = {
  stageId: StageId;
  taps: number;
  par: number;
  hints: number;
  stars: 1 | 2 | 3;
  elapsedSec: number;
};

export type DailyRunResult = {
  dayKey: string;
  puzzleNumber: number;
  stages: [StageOutcome, StageOutcome, StageOutcome];
  totalTaps: number;
  totalPar: number;
  totalHints: number;
  totalStars: number; // 3..9
  elapsedSec: number;
  score: number;
  completedAt: string;
  sharedToComments?: boolean;
  claimedFlair?: boolean;
};

export type UserStreakStats = {
  currentStreak: number;
  bestStreak: number;
  totalDaysSolved: number;
  lastSolvedDay: string | null;
};

export type LeaderboardEntry = {
  rank: number;
  username: string;
  snoovatarUrl: string | null;
  totalStars: number;
  totalTaps: number;
  totalPar: number;
  totalHints: number;
  elapsedSec: number;
  streak: number;
  isCurrentUser?: boolean;
};

export type CommunityDayStats = {
  dayKey: string;
  puzzleNumber: number;
  totalSolvers: number;
  parMasterCount: number;
  medianTaps: number | null;
};

export type InitResponse = {
  username: string;
  snoovatarUrl: string | null;
  subredditName: string;
  postId: string | null;
  dayKey: string;
  todayUtc: string;
  puzzleNumber: number;
  savedResult: DailyRunResult | null;
  streak: UserStreakStats;
  community: CommunityDayStats;
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  percentile: number | null;
  isArchive: boolean;
};

export type CompleteRequest = {
  dayKey: string;
  finalRotations: [number[], number[], number[]];
  stageTaps: [number, number, number];
  stageHints: [number, number, number];
  stageElapsedSec: [number, number, number];
  isArchive?: boolean;
};

export type CompleteResponse = {
  result: DailyRunResult;
  streak: UserStreakStats;
  community: CommunityDayStats;
  leaderboard: LeaderboardEntry[];
  userRank: number | null;
  percentile: number | null;
  alreadyCompleted: boolean;
};

export type ShareCommentRequest = {
  dayKey: string;
};

export type ShareCommentResponse = {
  ok: boolean;
  alreadyShared: boolean;
  commentId: string | null;
  commentUrl: string | null;
  shareText: string;
  message: string;
};

export type ClaimFlairResponse = {
  ok: boolean;
  flairText: string;
  message: string;
};
