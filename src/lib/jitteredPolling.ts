"use client";

// setInterval fires at a perfectly fixed cadence -- when many clients
// (24 participants, several admin dashboards) all start polling around
// the same moment, their ticks stay locked in phase forever and
// periodically slam the server at the exact same instant. Re-scheduling
// via setTimeout after each tick lets us add per-tick jitter, which
// desyncs clients from each other while keeping the AVERAGE interval
// (and therefore the participant/presenter sync lag) unchanged -- R:
// 평균 폴링 간격은 유지하되 동시 몰림만 분산해야 한다.
export function startJitteredPolling(
  fn: () => unknown,
  baseMs: number,
  jitterMs: number,
): () => void {
  let stopped = false;
  let timeoutId: ReturnType<typeof setTimeout>;

  function scheduleNext() {
    const delay = Math.max(0, baseMs + (Math.random() * 2 - 1) * jitterMs);
    timeoutId = setTimeout(async () => {
      if (stopped) return;
      await fn();
      if (!stopped) scheduleNext();
    }, delay);
  }
  scheduleNext();

  return () => {
    stopped = true;
    clearTimeout(timeoutId);
  };
}
