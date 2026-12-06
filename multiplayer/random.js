const WORD_RANGE = 2 ** 32;
const WORDS_PER_BLOCK = 16;
const STREAM_WORD_LIMIT = WORD_RANGE * WORDS_PER_BLOCK;
const CONSTANTS = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];

function rotate(word, bits) {
  return (word << bits) | (word >>> (32 - bits));
}

function quarterRound(words, a, b, c, d) {
  words[a] += words[b];
  words[d] = rotate(words[d] ^ words[a], 16);
  words[c] += words[d];
  words[b] = rotate(words[b] ^ words[c], 12);
  words[a] += words[b];
  words[d] = rotate(words[d] ^ words[a], 8);
  words[c] += words[d];
  words[b] = rotate(words[b] ^ words[c], 7);
}

// ChaCha20 (RFC 8439). Each stream has its own independently generated key,
// so a fixed zero nonce is unique for that key. The offset is a word index.
function randomBlock(key, counter) {
  const initial = Uint32Array.of(...CONSTANTS, ...key, counter, 0, 0, 0);
  const words = initial.slice();
  for (let round = 0; round < 10; round++) {
    quarterRound(words, 0, 4, 8, 12);
    quarterRound(words, 1, 5, 9, 13);
    quarterRound(words, 2, 6, 10, 14);
    quarterRound(words, 3, 7, 11, 15);
    quarterRound(words, 0, 5, 10, 15);
    quarterRound(words, 1, 6, 11, 12);
    quarterRound(words, 2, 7, 8, 13);
    quarterRound(words, 3, 4, 9, 14);
  }
  return words.map((word, index) => word + initial[index]);
}

function newStream() {
  return { key: Array.from(crypto.getRandomValues(new Uint32Array(8))), offset: 0 };
}

function randomStream({ key, offset }) {
  if (!Array.isArray(key) || key.length !== 8 || key.some(word => !Number.isInteger(word) || word < 0 || word >= WORD_RANGE) ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > STREAM_WORD_LIMIT) {
    throw new RangeError('Invalid match random stream.');
  }
  key = [...key];
  let block;
  let blockCounter = -1;
  return {
    next() {
      if (offset === STREAM_WORD_LIMIT) throw new RangeError('Match random stream exhausted.');
      const counter = Math.floor(offset / WORDS_PER_BLOCK);
      if (blockCounter !== counter) {
        block = randomBlock(key, counter);
        blockCounter = counter;
      }
      return block[offset++ % WORDS_PER_BLOCK] / WORD_RANGE;
    },
    checkpoint: () => ({ key: [...key], offset }),
  };
}

export function createMatchRandomness(checkpoint = { game: newStream(), shuffle: newStream(), setup: newStream() }) {
  const game = randomStream(checkpoint.game);
  const shuffle = randomStream(checkpoint.shuffle);
  const setup = randomStream(checkpoint.setup);
  return {
    rng: game.next,
    shuffleRng: shuffle.next,
    setupRng: setup.next,
    checkpoint: () => ({ game: game.checkpoint(), shuffle: shuffle.checkpoint(), setup: setup.checkpoint() }),
  };
}
