/** Many Tezos block intervals. Sits in the requested 2–3 minute range. */
export const DEFAULT_HEAD_STALE_THRESHOLD_MS = 150_000;

/** A stale node is left out of rotation this long before it may be probed again. */
export const DEFAULT_STALE_RPC_COOLDOWN_MS = 60_000;

export interface HeadObservation {
  index: number;
  level: number;
  timestampMs: number;
}

export interface HeadFreshnessVerdict {
  index: number;
  fresh: boolean;
}

/**
 * With two or more heads, the reference is the latest timestamp among the highest
 * levels. A node is not fresh when its timestamp is older than that reference by
 * more than the threshold, or when it reports a lower level with a later timestamp.
 * A single head is compared with the device clock.
 */
export const judgeHeadFreshness = (
  observations: HeadObservation[],
  now: number,
  staleThresholdMs: number
): HeadFreshnessVerdict[] => {
  if (observations.length === 0) {
    return [];
  }

  if (observations.length === 1) {
    const observation = observations[0];

    return [
      {
        index: observation.index,
        fresh: now - observation.timestampMs <= staleThresholdMs
      }
    ];
  }

  const leadingLevel = observations.reduce((best, observation) => Math.max(best, observation.level), 0);
  const leadingTimestampMs = observations.reduce((latest, observation) => {
    if (observation.level !== leadingLevel) {
      return latest;
    }

    return Math.max(latest, observation.timestampMs);
  }, Number.NEGATIVE_INFINITY);

  return observations.map(observation => ({
    index: observation.index,
    fresh: isFreshHead(observation, leadingLevel, leadingTimestampMs, staleThresholdMs)
  }));
};

const isFreshHead = (
  observation: HeadObservation,
  leadingLevel: number,
  leadingTimestampMs: number,
  staleThresholdMs: number
) => {
  const behindLeadingHead = leadingTimestampMs - observation.timestampMs > staleThresholdMs;
  const lowerLevelWithLaterTimestamp = observation.level < leadingLevel && observation.timestampMs > leadingTimestampMs;

  return !behindLeadingHead && !lowerLevelWithLaterTimestamp;
};
