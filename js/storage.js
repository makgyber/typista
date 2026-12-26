// storage.js
// Handles persistence of player progress via localStorage.
// Tracks per-level best WPM/accuracy, which levels are unlocked, and a
// rolling history of completed rounds for the progress dashboard.

const STORAGE_KEY = "typista.progress.v1";

const DEFAULT_STATE = {
  // Per-level bests keyed by level id: { bestWpm, bestAccuracy, attempts, cleared }
  levels: {},
  // Highest unlocked level id (level 1 always unlocked).
  unlocked: 1,
  // Chronological list of finished rounds (capped).
  history: [],
  // Word Invaders arcade stats.
  invaders: {
    highScore: 0,     // most points ever reached
    bestWords: 0,     // most words destroyed in a run
    bestTimeMs: 0,    // longest survival time
    runs: [],         // recent runs (capped)
  },
  // Baybayin practice, keyed by mode number (1 = flash cards, 2 = match words,
  // 3 = Latin to Baybayin): { attempts, bestAccuracy, fastestPerfectMs }.
  baybayin: { modes: {}, runs: [] },
};

const HISTORY_CAP = 100;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    // Merge with defaults so older/partial saves stay valid.
    const inv = parsed.invaders || {};
    return {
      levels: parsed.levels || {},
      unlocked: parsed.unlocked || 1,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      invaders: {
        highScore: inv.highScore || 0,
        bestWords: inv.bestWords || 0,
        bestTimeMs: inv.bestTimeMs || 0,
        runs: Array.isArray(inv.runs) ? inv.runs : [],
      },
      baybayin: {
        modes: (parsed.baybayin && parsed.baybayin.modes) || {},
        runs: Array.isArray(parsed.baybayin && parsed.baybayin.runs)
          ? parsed.baybayin.runs
          : [],
      },
    };
  } catch (err) {
    console.warn("Failed to load progress, starting fresh.", err);
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Failed to save progress.", err);
  }
}

const Storage = {
  get() {
    return loadState();
  },

  getLevelStats(levelId) {
    const state = loadState();
    return (
      state.levels[levelId] || {
        bestWpm: 0,
        bestAccuracy: 0,
        attempts: 0,
        cleared: false,
      }
    );
  },

  isUnlocked(levelId) {
    return loadState().unlocked >= levelId;
  },

  // Record a finished round. Returns an object describing what changed
  // (new bests, whether the round cleared the level, newly unlocked level).
  recordRound({ levelId, wpm, accuracy, errors, durationMs, passWpm, passAccuracy, totalLevels }) {
    const state = loadState();
    const prev = state.levels[levelId] || {
      bestWpm: 0,
      bestAccuracy: 0,
      attempts: 0,
      cleared: false,
    };

    const isNewBestWpm = wpm > prev.bestWpm;
    const isNewBestAccuracy = accuracy > prev.bestAccuracy;
    const clearedThisRound = wpm >= passWpm && accuracy >= passAccuracy;

    const updated = {
      bestWpm: Math.max(prev.bestWpm, wpm),
      bestAccuracy: Math.max(prev.bestAccuracy, accuracy),
      attempts: prev.attempts + 1,
      cleared: prev.cleared || clearedThisRound,
    };
    state.levels[levelId] = updated;

    // Unlock the next level if this round cleared the requirements.
    let newlyUnlocked = null;
    if (clearedThisRound && levelId === state.unlocked && levelId < totalLevels) {
      state.unlocked = levelId + 1;
      newlyUnlocked = state.unlocked;
    }

    state.history.unshift({
      levelId,
      wpm,
      accuracy,
      errors,
      durationMs,
      cleared: clearedThisRound,
      at: Date.now(),
    });
    if (state.history.length > HISTORY_CAP) {
      state.history.length = HISTORY_CAP;
    }

    saveState(state);

    return {
      isNewBestWpm,
      isNewBestAccuracy,
      clearedThisRound,
      newlyUnlocked,
      stats: updated,
    };
  },

  // Aggregate stats for the dashboard header.
  summary() {
    const state = loadState();
    const history = state.history;
    const rounds = history.length;
    if (rounds === 0) {
      return { rounds: 0, avgWpm: 0, avgAccuracy: 0, bestWpm: 0, unlocked: state.unlocked };
    }
    const totalWpm = history.reduce((s, h) => s + h.wpm, 0);
    const totalAcc = history.reduce((s, h) => s + h.accuracy, 0);
    const bestWpm = history.reduce((m, h) => Math.max(m, h.wpm), 0);
    return {
      rounds,
      avgWpm: Math.round(totalWpm / rounds),
      avgAccuracy: Math.round(totalAcc / rounds),
      bestWpm,
      unlocked: state.unlocked,
    };
  },

  recentHistory(n = 10) {
    return loadState().history.slice(0, n);
  },

  // --- Word Invaders -------------------------------------------------------
  getInvaders() {
    return loadState().invaders;
  },

  // Record a finished invaders run. Returns which records were broken.
  recordInvadersRun({ score, wordsDestroyed, durationMs }) {
    const state = loadState();
    const inv = state.invaders;

    const isHighScore = score > inv.highScore;
    const isBestWords = wordsDestroyed > inv.bestWords;
    const isBestTime = durationMs > inv.bestTimeMs;

    inv.highScore = Math.max(inv.highScore, score);
    inv.bestWords = Math.max(inv.bestWords, wordsDestroyed);
    inv.bestTimeMs = Math.max(inv.bestTimeMs, durationMs);

    inv.runs.unshift({ score, wordsDestroyed, durationMs, at: Date.now() });
    if (inv.runs.length > HISTORY_CAP) inv.runs.length = HISTORY_CAP;

    saveState(state);
    return { isHighScore, isBestWords, isBestTime };
  },

  recentInvadersRuns(n = 10) {
    return loadState().invaders.runs.slice(0, n);
  },

  // --- Baybayin ------------------------------------------------------------
  getBaybayinMode(mode) {
    const m = loadState().baybayin.modes[mode];
    return m || { attempts: 0, bestAccuracy: 0, fastestPerfectMs: null };
  },
  recordBaybayinRun({ mode, correct, total, durationMs }) {
    const state = loadState();
    const prev = state.baybayin.modes[mode] || {
      attempts: 0,
      bestAccuracy: 0,
      fastestPerfectMs: null,
    };
    const accuracy = total ? Math.round((correct / total) * 100) : 0;
    const perfect = total > 0 && correct === total;
    const isNewBestAccuracy = accuracy > prev.bestAccuracy;
    const isNewFastest =
      perfect && (prev.fastestPerfectMs === null || durationMs < prev.fastestPerfectMs);
    state.baybayin.modes[mode] = {
      attempts: prev.attempts + 1,
      bestAccuracy: Math.max(prev.bestAccuracy, accuracy),
      fastestPerfectMs: isNewFastest ? durationMs : prev.fastestPerfectMs,
    };
    state.baybayin.runs.unshift({ mode, correct, total, accuracy, durationMs, at: Date.now() });
    if (state.baybayin.runs.length > HISTORY_CAP) state.baybayin.runs.length = HISTORY_CAP;
    saveState(state);
    return { accuracy, isNewBestAccuracy, isNewFastest };
  },
  reset() {
    localStorage.removeItem(STORAGE_KEY);
  },
};

window.Storage = Storage;
