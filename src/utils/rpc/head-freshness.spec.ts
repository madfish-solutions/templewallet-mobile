import { DEFAULT_HEAD_STALE_THRESHOLD_MS, judgeHeadFreshness } from './head-freshness';

describe('judgeHeadFreshness', () => {
  const now = 1_700_000_000_000;

  it('treats a node as stale when its block timestamp is behind the leading head', () => {
    const verdicts = judgeHeadFreshness(
      [
        { index: 0, level: 1_000, timestampMs: now },
        { index: 1, level: 990, timestampMs: now - DEFAULT_HEAD_STALE_THRESHOLD_MS - 1 }
      ],
      now,
      DEFAULT_HEAD_STALE_THRESHOLD_MS
    );

    expect(verdicts).toEqual([
      { index: 0, fresh: true },
      { index: 1, fresh: false }
    ]);
  });

  it('keeps a node whose timestamp is still inside the threshold', () => {
    const verdicts = judgeHeadFreshness(
      [
        { index: 0, level: 1_000, timestampMs: now },
        { index: 1, level: 995, timestampMs: now - 30_000 }
      ],
      now,
      DEFAULT_HEAD_STALE_THRESHOLD_MS
    );

    expect(verdicts.every(verdict => verdict.fresh)).toBe(true);
  });

  it('marks a lower level with a later timestamp as not fresh', () => {
    const verdicts = judgeHeadFreshness(
      [
        { index: 0, level: 1_000, timestampMs: now - 60_000 },
        { index: 1, level: 990, timestampMs: now }
      ],
      now,
      DEFAULT_HEAD_STALE_THRESHOLD_MS
    );

    expect(verdicts).toEqual([
      { index: 0, fresh: true },
      { index: 1, fresh: false }
    ]);
  });

  it('falls back to the head timestamp when no other node can be compared', () => {
    expect(
      judgeHeadFreshness(
        [{ index: 0, level: 1, timestampMs: now - DEFAULT_HEAD_STALE_THRESHOLD_MS }],
        now,
        DEFAULT_HEAD_STALE_THRESHOLD_MS
      )
    ).toEqual([{ index: 0, fresh: true }]);

    expect(
      judgeHeadFreshness(
        [{ index: 0, level: 1_000, timestampMs: now - DEFAULT_HEAD_STALE_THRESHOLD_MS - 1 }],
        now,
        DEFAULT_HEAD_STALE_THRESHOLD_MS
      )
    ).toEqual([{ index: 0, fresh: false }]);
  });

  it('returns no verdicts when every probe failed', () => {
    expect(judgeHeadFreshness([], now, DEFAULT_HEAD_STALE_THRESHOLD_MS)).toEqual([]);
  });
});
