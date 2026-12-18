const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWER = 'abcdefghijkmnopqrstuvwxyz'
const DIGITS = '23456789'
const SYMBOLS = '!@#$%&*_-+'
const ALL = UPPER + LOWER + DIGITS + SYMBOLS

function randomIndex(max: number): number {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x1_0000_0000 / max) * max
  let value = 0
  do {
    window.crypto.getRandomValues(buf)
    value = buf[0]!
  } while (value >= limit)
  return value % max
}

/** Generates a random strong password that satisfies the app's password policy. */
export function generateStrongPassword(length = 14): string {
  const chars = [
    UPPER[randomIndex(UPPER.length)]!,
    LOWER[randomIndex(LOWER.length)]!,
    DIGITS[randomIndex(DIGITS.length)]!,
    SYMBOLS[randomIndex(SYMBOLS.length)]!,
  ]
  while (chars.length < length) {
    chars.push(ALL[randomIndex(ALL.length)]!)
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1)
    ;[chars[i], chars[j]] = [chars[j]!, chars[i]!]
  }
  return chars.join('')
}
