/** Matches with an assigned ID keep their allocation counters in persisted state. */
export function nextMatchSequence(state, kind) {
  const counters = state?.matchSequences;
  if (!counters) return undefined;
  return counters[kind] = (counters[kind] ?? 0) + 1;
}

/** XTEA permutes the counter so public instance IDs do not reveal recipe positions. */
export function opaqueCardSequence(sequence, key) {
  let left = sequence >>> 0;
  let right = Math.floor(sequence / 2 ** 32) >>> 0;
  let sum = 0;
  for (let round = 0; round < 32; round++) {
    left = (left + ((((right << 4) ^ (right >>> 5)) + right) ^ (sum + key[sum & 3]))) >>> 0;
    sum = (sum + 0x9e3779b9) >>> 0;
    right = (right + ((((left << 4) ^ (left >>> 5)) + left) ^ (sum + key[(sum >>> 11) & 3]))) >>> 0;
  }
  return left.toString(16).padStart(8, '0') + right.toString(16).padStart(8, '0');
}
