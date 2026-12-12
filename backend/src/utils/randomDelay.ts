export async function randomDelay(
  minMs: number,
  maxMs: number,
): Promise<void> {
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    throw new Error("randomDelay requires finite delay values");
  }

  if (minMs < 0 || maxMs < minMs) {
    throw new Error("randomDelay requires a valid min/max range");
  }

  const delayMs =
    Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;

  await new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}
