export type UserRole = 'fan' | 'admin';
export type MatchStatus = 'live' | 'innings_break' | 'completed';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type ExtraType = 'wide' | 'noball' | null;
export type WicketType = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | null;
export type CommentarySource = 'llm' | 'fallback' | 'cache' | 'pending';
export type CommentaryTone = 'classic' | 'hinglish';
export type ReactionEmoji = '🔥' | '🏏' | '😱' | '👏';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface TeamFixture {
  name: string;
  short: string;
  batters: string[];
  bowlers: string[];
}

export interface MatchMeta {
  id: string;
  title: string;
  venue: string;
  oversLimit: number;
  teamA: TeamFixture;
  teamB: TeamFixture;
}

/**
 * Immutable event-sourced ball record stored in Postgres (`balls` table).
 *
 * CRITICAL INVARIANT: `seq` is strictly monotonically increasing FOREVER across
 * looping demo match cycles — NEVER reset `seq` to 1. `cycle` scopes the UI
 * Time-Travel scrubber and scorecard to the current match playthrough.
 */
export interface BallEvent {
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  overNum: number; // 1-indexed (legal balls 1..6 = over 1, 7..12 = over 2)
  ballInOver: number; // 1..6 for legal balls; previous count for WD/NB
  legalBallsAfter: number; // cumulative legal balls in innings AFTER this delivery
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedPlayer: string | null;
  isFreeHit: boolean;
  label: string; // e.g. "0", "1", "4", "6", "W", "WD", "NB+4"
  commentary: string | null;
  commentarySource: CommentarySource;
  createdAt: string;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface BowlerLine {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  dots: number;
  economy: number;
}

export interface OverSummary {
  innings: 1 | 2;
  overNum: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  dots: number;
  complete: boolean;
  bucket: PredictionBucket;
  labels: string[];
}

export interface MatchState {
  meta: MatchMeta;
  cycle: number;
  lastSeq: number;
  status: MatchStatus;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  resultText: string | null;
  freeHitNext: boolean;
  striker: string;
  nonStriker: string;
  bowler: string;
  nextBatterIdx: number;
  seenBatters: string[];
  innings1Score: { runs: number; wickets: number; overs: string } | null;
  batters: Record<string, BatterLine>;
  bowlers: Record<string, BowlerLine>;
  overs: OverSummary[];
  recentLabels: string[];
  recentLegalRuns: number[]; // last 6 legal deliveries for deterministic Pressure Gauge
  extrasTotal: number;
  foursTotal: number;
  sixesTotal: number;
}

/**
 * Exact scoreboard snapshot returned by `GET /api/matches` and attached to WS `ball` frames.
 * All numeric display fields are safe against `NaN`/`Infinity` when `legalBalls === 0`.
 */
export interface ScoreboardSnapshot {
  id: string;
  title: string;
  venue: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  oversLimit: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string; // exact cricket notation "10.2"
  legalBalls: number;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  requiredRunRate: number | null;
  innings: 1 | 2;
  currentCycle: number;
  lastSeq: number;
  completedOvers: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  strikerStats: BatterLine | null;
  nonStrikerStats: BatterLine | null;
  bowlerStats: BowlerLine | null;
  freeHitNext: boolean;
  status: MatchStatus;
  resultText: string | null;
  innings1Score: { runs: number; wickets: number; overs: string } | null;
  thisOverLabels: string[];
  recentLabels: string[];
  oversChart: OverSummary[];
  pressureLabel: string;
  batters: BatterLine[];
  bowlers: BowlerLine[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  settledCount: number;
  accuracyPct: number;
}

export interface AskResponseMeta {
  intent: string;
  seqRange: [number, number] | [];
  verified: boolean;
  factsUsed: Record<string, unknown>;
  source: 'sql+llm' | 'sql-template' | 'refusal';
  rejectedDraft?: boolean;
}

export type ServerWsMessage =
  | {
      type: 'connected';
      matchId: string;
      instanceId: string;
      replayedCount: number;
      duplicatesDropped: number;
      bufferPeak: number;
      lastSeq: number;
      serverTime: string;
    }
  | {
      type: 'ball';
      seq: number;
      ball: BallEvent;
      scoreboard: ScoreboardSnapshot;
      replayed?: boolean;
    }
  | {
      type: 'commentary';
      seq: number;
      text: string;
      source: Exclude<CommentarySource, 'pending'>;
    }
  | {
      type: 'leaderboard_update';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      settledOver?: { innings: 1 | 2; overNum: number; actualRuns: number; bucket: PredictionBucket };
    }
  | {
      type: 'chat';
      id: string;
      matchId: string;
      userId: string;
      userName: string;
      userRole: UserRole;
      text: string;
      createdAt: string;
    }
  | {
      type: 'reaction';
      emoji: ReactionEmoji;
      ts: string;
    }
  | {
      type: 'innings_summary';
      innings: 1 | 2;
      cycle: number;
      headline: string;
      highlights: string[];
      source: 'llm' | 'fallback';
    }
  | {
      type: 'cycle_reset';
      cycle: number;
      lastSeq: number;
      resultText: string | null;
    }
  | { type: 'pong'; serverTime: string };
