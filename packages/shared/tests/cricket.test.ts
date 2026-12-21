import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBallToState,
  bucketForRuns,
  calcRequiredRunRate,
  calcRunRate,
  createDemoMatchMeta,
  createInitialMatchState,
  formatHinglishCommentary,
  formatOvers,
  isPredictionAllowed,
  scorePrediction,
  toScoreboardSnapshot,
  type BallEvent,
} from '../dist/index.js';

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    matchId: 'demo',
    seq: 1,
    cycle: 1,
    innings: 1,
    overNum: 1,
    ballInOver: 1,
    legalBallsAfter: 1,
    battingTeam: 'Mumbai Mavericks',
    bowlingTeam: 'Bengaluru Blazers',
    striker: 'Aarav Kulkarni',
    nonStriker: 'Devansh Nair',
    bowler: 'Yashwant Sharma',
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    totalRuns: 0,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    isFreeHit: false,
    label: '0',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Shared Pure Cricket Reducer (packages/shared)', () => {
  it('guards legalBalls === 0 runRate against NaN/Infinity', () => {
    assert.equal(calcRunRate(0, 0), 0);
    assert.equal(calcRunRate(5, 0), 0);
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(14), '2.2');
    assert.equal(calcRequiredRunRate(50, 20, 12, 10), 3.75);
    assert.equal(calcRequiredRunRate(null, 20, 12, 10), null);
  });

  it('handles WD and NB without incrementing legalBalls and sets freeHitNext on NB', () => {
    const meta = createDemoMatchMeta(2);
    let state = createInitialMatchState(meta, 1, 0);

    state = applyBallToState(
      state,
      makeBall({ seq: 1, extraType: 'wide', extras: 1, totalRuns: 1, isLegal: false, ballInOver: 0, legalBallsAfter: 0, label: 'WD' })
    );
    assert.equal(state.runs, 1);
    assert.equal(state.legalBalls, 0);
    assert.equal(state.freeHitNext, false);
    assert.equal(formatOvers(state.legalBalls), '0.0');

    state = applyBallToState(
      state,
      makeBall({ seq: 2, extraType: 'noball', extras: 1, runsOffBat: 4, totalRuns: 5, isLegal: false, ballInOver: 0, legalBallsAfter: 0, label: 'NB+4' })
    );
    assert.equal(state.runs, 6);
    assert.equal(state.legalBalls, 0);
    assert.equal(state.freeHitNext, true);
    assert.equal(state.batters['Aarav Kulkarni'].runs, 4);
    assert.equal(state.batters['Aarav Kulkarni'].balls, 1); // NB counts as ball faced

    // Next legal delivery clears freeHitNext
    state = applyBallToState(
      state,
      makeBall({ seq: 3, runsOffBat: 1, totalRuns: 1, isLegal: true, ballInOver: 1, legalBallsAfter: 1, isFreeHit: true, label: '1' })
    );
    assert.equal(state.legalBalls, 1);
    assert.equal(state.freeHitNext, false);
    // Odd bat run rotates strike
    assert.equal(state.striker, 'Devansh Nair');
    assert.equal(state.nonStriker, 'Aarav Kulkarni');
  });

  it('rotates strike & bowler at end of over, handles wicket replacement', () => {
    const meta = createDemoMatchMeta(2);
    let state = createInitialMatchState(meta, 1, 0);
    for (let i = 1; i <= 6; i += 1) {
      const isW = i === 3;
      state = applyBallToState(
        state,
        makeBall({
          seq: i,
          striker: state.striker,
          nonStriker: state.nonStriker,
          bowler: state.bowler,
          ballInOver: i,
          legalBallsAfter: i,
          isWicket: isW,
          wicketType: isW ? 'bowled' : null,
          dismissedPlayer: isW ? state.striker : null,
          label: isW ? 'W' : '0',
        })
      );
    }
    assert.equal(state.wickets, 1);
    assert.equal(state.legalBalls, 6);
    assert.equal(state.bowler !== 'Yashwant Sharma', true);
    assert.equal(state.overs[0].complete, true);
    assert.equal(state.striker, 'Devansh Nair'); // swapped at end of over
  });

  it('flips innings 1 -> 2, detects target chase victory, preserves monotonic seq', () => {
    const meta = createDemoMatchMeta(1);
    let state = createInitialMatchState(meta, 1, 100);
    for (let i = 1; i <= 6; i += 1) {
      state = applyBallToState(
        state,
        makeBall({
          seq: 100 + i,
          innings: 1,
          striker: state.striker,
          nonStriker: state.nonStriker,
          bowler: state.bowler,
          runsOffBat: 2,
          totalRuns: 2,
          ballInOver: i,
          legalBallsAfter: i,
          label: '2',
        })
      );
    }
    assert.equal(state.status, 'innings_break');
    assert.equal(state.target, 13);
    assert.equal(state.lastSeq, 106);

    // Chase 13 with 2 sixes + 1 single while seq climbs strictly 107 -> 109
    state = applyBallToState(state, makeBall({ seq: 107, innings: 2, battingTeam: 'Bengaluru Blazers', bowlingTeam: 'Mumbai Mavericks', striker: 'Vikramaditya Gowda', nonStriker: 'Karthik Reddy', bowler: 'Tanmay Iyer', runsOffBat: 6, totalRuns: 6, legalBallsAfter: 1, label: '6' }));
    state = applyBallToState(state, makeBall({ seq: 108, innings: 2, battingTeam: 'Bengaluru Blazers', bowlingTeam: 'Mumbai Mavericks', striker: 'Vikramaditya Gowda', nonStriker: 'Karthik Reddy', bowler: 'Tanmay Iyer', runsOffBat: 6, totalRuns: 6, legalBallsAfter: 2, label: '6' }));
    state = applyBallToState(state, makeBall({ seq: 109, innings: 2, battingTeam: 'Bengaluru Blazers', bowlingTeam: 'Mumbai Mavericks', striker: 'Vikramaditya Gowda', nonStriker: 'Karthik Reddy', bowler: 'Tanmay Iyer', runsOffBat: 1, totalRuns: 1, legalBallsAfter: 3, label: '1' }));

    assert.equal(state.status, 'completed');
    assert.equal(state.lastSeq, 109);
    assert.match(state.resultText ?? '', /Bengaluru Blazers won/);
    const snap = toScoreboardSnapshot(state);
    assert.equal(snap.overs, '0.3');
    assert.equal(snap.runsNeeded, 0);
  });

  it('scores predictions accurately including 6-10 adjacency and lock gate', () => {
    assert.equal(bucketForRuns(5), '0-5');
    assert.equal(bucketForRuns(6), '6-10');
    assert.equal(bucketForRuns(11), '11+');

    assert.equal(scorePrediction('0-5', 3), 10);
    assert.equal(scorePrediction('0-5', 8), 3);
    assert.equal(scorePrediction('0-5', 14), 0);
    assert.equal(scorePrediction('6-10', 4), 3);
    assert.equal(scorePrediction('6-10', 12), 3);
    assert.equal(scorePrediction('11+', 15), 10);

    assert.equal(isPredictionAllowed({ innings: 1, over: 1, currentInnings: 1, currentStartedOver: 1, status: 'live', oversLimit: 20 }).allowed, false);
    assert.equal(isPredictionAllowed({ innings: 1, over: 2, currentInnings: 1, currentStartedOver: 1, status: 'live', oversLimit: 20 }).allowed, true);
    assert.equal(isPredictionAllowed({ innings: 2, over: 1, currentInnings: 1, currentStartedOver: 5, status: 'live', oversLimit: 20 }).allowed, true);
  });

  it('generates zero-quota Gully Hinglish commentary strictly from ball facts', () => {
    const sixBall = makeBall({ runsOffBat: 6, totalRuns: 6, label: '6' });
    const text = formatHinglishCommentary(sixBall);
    assert.match(text, /CHHAKKA/i);
    assert.match(text, /Kulkarni/);
    assert.match(text, /Sharma/);
  });
});
