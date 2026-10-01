// levels.js
// Defines the game's progressive difficulty tiers.
// Each level has: id, name, description, difficulty, and a generator that
// returns the target text for a round. Difficulty rises via longer content,
// punctuation, casing, numbers, symbols, and eventually code-like text.
//
// Levels are gated: to unlock the next level, the player must clear the
// current one at or above its `passWpm` and `passAccuracy` thresholds.

const WORD_BANKS = {
  common: [
    "the", "and", "you", "that", "was", "for", "are", "with", "his", "they",
    "this", "have", "from", "one", "had", "word", "but", "not", "what", "all",
    "were", "when", "your", "can", "said", "there", "use", "each", "which",
    "she", "how", "their", "will", "other", "about", "out", "many", "then",
    "them", "these", "some", "her", "would", "make", "like", "him", "into",
    "time", "look", "two", "more", "write", "see", "number", "way", "could",
    "people", "than", "first", "water", "been", "call", "who", "now", "find",
  ],
  medium: [
    "between", "important", "children", "sometimes", "mountain", "example",
    "together", "different", "although", "language", "measure", "product",
    "happened", "complete", "remember", "possible", "continue", "distance",
    "material", "sentence", "practice", "position", "national", "American",
    "however", "special", "several", "morning", "instead", "certain",
    "develop", "consider", "actually", "increase", "decision", "president",
  ],
  hard: [
    "acknowledge", "bureaucracy", "conscientious", "entrepreneur",
    "idiosyncratic", "juxtaposition", "kaleidoscope", "labyrinthine",
    "onomatopoeia", "perspicacious", "quintessential", "rendezvous",
    "surreptitious", "unequivocally", "vicissitude", "xenophobia",
    "zealousness", "phenomenon", "algorithm", "asynchronous",
    "polymorphism", "encapsulation", "abstraction", "concurrency",
  ],
};

const SENTENCES = [
  "The quick brown fox jumps over the lazy dog.",
  "A journey of a thousand miles begins with a single step.",
  "All that glitters is not gold, and not all who wander are lost.",
  "Practice makes perfect, so keep your fingers on the home row.",
  "Typing well is a skill built slowly through steady repetition.",
  "The early bird catches the worm, but the second mouse gets the cheese.",
  "Well begun is half done; a stitch in time saves nine.",
  "Curiosity did not kill the cat; it simply taught it new tricks.",
];

const PUNCTUATED = [
  'She asked, "Is it ready yet?" — and I replied: "Almost!"',
  "The order (item #42) shipped on 03/14; it arrives by 5:30 p.m.",
  "Wait... what? That's a 25% increase, isn't it? Incredible!",
  'He said: "Numbers like 1,024 and 2,048 are powers of two."',
  "Email me at user@example.com; I'll reply within 24-48 hours.",
  "Costs rose ~15% (from $9.99 to $11.49) between Q1 & Q2.",
];

const CODE_SNIPPETS = [
  'const sum = (a, b) => a + b;',
  'for (let i = 0; i < arr.length; i++) { total += arr[i]; }',
  'if (user && user.isActive) { return user.name.toUpperCase(); }',
  'const data = await fetch(url).then(res => res.json());',
  'function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }',
  'export default class Node { constructor(val) { this.val = val; } }',
];

function pick(arr, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(arr[Math.floor(Math.random() * arr.length)]);
  }
  return out;
}

function sample(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// Capitalize a fraction of words to add casing difficulty.
function withCasing(words, fraction) {
  return words.map((w) =>
    Math.random() < fraction ? w.charAt(0).toUpperCase() + w.slice(1) : w
  );
}

const LEVELS = [
  {
    id: 1,
    name: "Home Row",
    description: "Short common words. Get comfortable with the basics.",
    difficulty: "Beginner",
    passWpm: 15,
    passAccuracy: 90,
    generate: () => pick(WORD_BANKS.common, 18).join(" "),
  },
  {
    id: 2,
    name: "Common Words",
    description: "More common words, longer runs.",
    difficulty: "Beginner",
    passWpm: 22,
    passAccuracy: 92,
    generate: () => pick(WORD_BANKS.common, 28).join(" "),
  },
  {
    id: 3,
    name: "Mixed Casing",
    description: "Common words with capitals sprinkled in.",
    difficulty: "Easy",
    passWpm: 28,
    passAccuracy: 92,
    generate: () => withCasing(pick(WORD_BANKS.common, 26), 0.35).join(" "),
  },
  {
    id: 4,
    name: "Longer Words",
    description: "Multi-syllable words that stretch your reach.",
    difficulty: "Medium",
    passWpm: 30,
    passAccuracy: 93,
    generate: () => pick(WORD_BANKS.medium, 20).join(" "),
  },
  {
    id: 5,
    name: "Full Sentences",
    description: "Real sentences with natural rhythm.",
    difficulty: "Medium",
    passWpm: 34,
    passAccuracy: 94,
    generate: () => [sample(SENTENCES), sample(SENTENCES)].join(" "),
  },
  {
    id: 6,
    name: "Punctuation & Numbers",
    description: "Commas, quotes, symbols, and digits.",
    difficulty: "Hard",
    passWpm: 36,
    passAccuracy: 94,
    generate: () => [sample(PUNCTUATED), sample(PUNCTUATED)].join(" "),
  },
  {
    id: 7,
    name: "Advanced Vocabulary",
    description: "Long, tricky words that test precision.",
    difficulty: "Hard",
    passWpm: 38,
    passAccuracy: 95,
    generate: () => pick(WORD_BANKS.hard, 16).join(" "),
  },
  {
    id: 8,
    name: "Code Mode",
    description: "Source code with symbols and strict spacing.",
    difficulty: "Expert",
    passWpm: 40,
    passAccuracy: 96,
    generate: () => [sample(CODE_SNIPPETS), sample(CODE_SNIPPETS)].join(" "),
  },
];

// Expose globally for non-module script usage.
window.LEVELS = LEVELS;


// ============================================================================
// Word Invaders mode content
// ----------------------------------------------------------------------------
// A pool of words tiered by complexity, plus a scoring function that rewards
// longer and more complex words. Score maps directly to points gained when a
// word is destroyed and points lost when it reaches the bottom.

const INVADERS_WORDS = {
  // Tier 1: short, simple, lowercase.
  easy: [
    "cat", "run", "sky", "map", "jump", "code", "leaf", "star", "wind", "gold",
    "fire", "moon", "rock", "wave", "byte", "loop", "node", "ship", "beam", "core",
  ],
  // Tier 2: medium length, common vocabulary.
  medium: [
    "planet", "rocket", "keyboard", "gravity", "meteor", "cluster", "signal",
    "orbit", "photon", "reactor", "engine", "matrix", "packet", "buffer",
    "thruster", "console", "monitor", "capsule", "circuit", "network",
  ],
  // Tier 3: long / mixed case, harder to type quickly.
  hard: [
    "asynchronous", "polymorphism", "constellation", "encapsulation",
    "quintessential", "extraterrestrial", "supernova", "hyperdrive",
    "Interstellar", "Nanotechnology", "Cryptography", "Bioluminescent",
    "Thermodynamics", "Astrophysicist", "Electromagnetic", "Reconnaissance",
  ],
  // Tier 4: symbols/digits/punctuation — highest complexity.
  elite: [
    "warp-9", "x=42;", "req(200)", "async()", "0xFF00", "grid[3]", "v2.1.0",
    "$payload", "shield++", "core#7", "flux%2", "n<<3;", "ping!?", "hp:100",
  ],
};

// Complexity weight of a single character (used to size point value).
function charWeight(ch) {
  if (/[a-z]/.test(ch)) return 1;      // lowercase letter
  if (/[A-Z]/.test(ch)) return 1.5;    // uppercase letter (shift)
  if (/[0-9]/.test(ch)) return 1.75;   // digit
  return 2.5;                          // symbol / punctuation
}

// Points for a word = sum of character weights, scaled. Longer + more complex
// words are worth (and cost) more. Rounded to a tidy integer.
function scoreForWord(word) {
  let raw = 0;
  for (const ch of word) raw += charWeight(ch);
  // Length bonus: reward committing to longer words.
  const lengthBonus = 1 + Math.max(0, word.length - 3) * 0.08;
  return Math.max(1, Math.round(raw * lengthBonus * 2));
}

// Pick a word for a given difficulty ramp (0..1). As the ramp rises, harder
// tiers become more likely.
function invadersWord(ramp) {
  // Weighted tier selection based on ramp.
  const r = Math.min(1, Math.max(0, ramp));
  const weights = {
    easy: Math.max(0.05, 1 - r * 1.1),
    medium: 0.4 + r * 0.2,
    hard: r * 0.7,
    elite: Math.max(0, (r - 0.35) * 0.9),
  };
  const tiers = Object.keys(weights);
  const total = tiers.reduce((s, t) => s + weights[t], 0);
  let roll = Math.random() * total;
  let tier = "easy";
  for (const t of tiers) {
    roll -= weights[t];
    if (roll <= 0) { tier = t; break; }
  }
  const pool = INVADERS_WORDS[tier];
  const word = pool[Math.floor(Math.random() * pool.length)];
  return { word, tier, points: scoreForWord(word) };
}

window.INVADERS_WORDS = INVADERS_WORDS;
window.scoreForWord = scoreForWord;
window.invadersWord = invadersWord;
