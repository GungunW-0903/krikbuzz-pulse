export type Role = 'fan' | 'admin';
export type MatchStatus = 'live' | 'innings_break' | 'completed';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface BallEvent {
  id?: string;
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legalBalls: number;
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: 'wide' | 'noball' | null;
  totalRuns: number;
  isLegal: boolean;
  isBoundary: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketKind: string | null;
  dismissed: string | null;
  inningsRuns: number;
  inningsWickets: number;
  oversDisplay: string;
  runRate: number;
  label: string;
  commentary: string | null;
  commentarySrc: 'gemini' | 'fallback' | 'pending';
  commitMs?: number | null;
  emittedAt?: string;
  createdAt: string;
  replayed?: boolean;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  onStrike: boolean;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  oversDisplay: string;
  runs: number;
  wickets: number;
  economy: number;
  dots: number;
  isCurrent: boolean;
}

export interface OverManhattan {
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  bucket: PredictionBucket;
  complete: boolean;
  labels: string[];
}

export interface MomentumPoint {
  seq: number;
  innings: number;
  oversDisplay: string;
  runs: number;
  wickets: number;
  winProbTeamA: number;
  isWicket: boolean;
  isBoundary: boolean;
}

export interface InningsCard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: number;
  extras: number;
  fours: number;
  sixes: number;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  overs: OverManhattan[];
  currentPartnership: { runs: number; balls: number; batters: string[] };
  fallOfWickets: Array<{ wicket: number; score: string; overs: string; batter: string; seq: number }>;
}

export interface InningsSummaryDTO {
  innings: number;
  battingTeam: string;
  score: string;
  overs: string;
  headline: string;
  highlights: string[];
  source: 'gemini' | 'fallback';
  createdAt: string;
}

export interface TurningPoint {
  seq: number;
  innings: number;
  oversDisplay: string;
  label: string;
  deltaWinProb: number;
  headline: string;
}

export interface MatchScoreboard {
  freeHitNext?: boolean;
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  format: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  oversLimit: number;
  status: MatchStatus;
  cycle: number;
  cycleStartSeq: number;
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  requiredRunRate: number | null;
  resultText: string | null;
  lastSeq: number;
  startedOver: number;
  nextPredictableOver: number | null;
  recentLabels: string[];
  striker: BatterStat | null;
  nonStriker: BatterStat | null;
  currentBowler: BowlerStat | null;
  inningsCards: InningsCard[];
  momentum: MomentumPoint[];
  summaries: InningsSummaryDTO[];
  winProbTeamA: number;
  turningPoint: TurningPoint | null;
}

export interface PredictionDTO {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status?: 'pending' | 'settled' | 'voided';
  outcomeNote?: string | null;
  actual: number | null;
  points: number | null;
  settledAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  settledCount: number;
  pendingCount: number;
}

export interface ChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: Role;
  text: string;
  moderated: boolean;
  modSource: string;
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  toolsUsed: string[];
  citations: number[];
  verifierPassed: boolean;
  verifierReason?: string;
}

export interface TelemetrySnapshot {
  startedAt: string;
  uptimeSec: number;
  ballsPublished: number;
  replaysServed: number;
  totalReplayedBalls: number;
  activeWsClients: number;
  commitMs: { count: number; p50: number; p95: number; last: number };
  fanoutMs: { count: number; p50: number; p95: number; last: number };
  catchupMs: { count: number; p50: number; p95: number; last: number };
  instanceId?: string;
  environment?: string;
  redisMode?: 'redis' | 'memory';
  matchId?: string;
  lastSeq?: number;
  pendingOutbox?: number;
  ai: {
    commentaryGemini: number;
    commentaryFallback: number;
    moderationBlocks: number;
    askGrounded: number;
    askRefused: number;
    askVerifierCatches: number;
    entitySwapCatches: number;
    circuitState: 'closed' | 'open';
    circuitOpens: number;
    lastError?: string | null;
  };
}

export interface ChaosReplayReport {
  disconnectedAtSeq: number;
  reconnectedAtSeq: number;
  replayedSeqs: number[];
  gaps: number;
  duplicates: number;
  monotonic: boolean;
  catchupMs: number;
  completedAt: string;
}
