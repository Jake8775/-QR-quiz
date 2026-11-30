import "server-only";

export type StrikeBallResult = { strikes: number; balls: number; outs: number };

// secret and guess are both already validated to be `digitCount` digits
// with no repeats (isValidBaseballNumber) -- strike = same digit, same
// position; ball = digit exists elsewhere in secret, wrong position;
// out = digit not in secret at all.
export function computeStrikeBall(secret: string, guess: string): StrikeBallResult {
  let strikes = 0;
  let balls = 0;
  for (let i = 0; i < guess.length; i++) {
    const digit = guess[i];
    if (secret[i] === digit) {
      strikes++;
    } else if (secret.includes(digit)) {
      balls++;
    }
  }
  const outs = guess.length - strikes - balls;
  return { strikes, balls, outs };
}
