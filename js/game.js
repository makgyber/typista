// game.js
// Core typing engine: renders the target text, tracks keystrokes against it,
// computes live WPM / accuracy / errors, and reports results to Storage.

(function () {
  const LEVELS = window.LEVELS;
  const Storage = window.Storage;
  const TOTAL_LEVELS = LEVELS.length;

  // --- DOM references -------------------------------------------------------
  const el = {
    menuView: document.getElementById("menu-view"),
    gameView: document.getElementById("game-view"),
    resultView: document.getElementById("result-view"),

    levelList: document.getElementById("level-list"),
    summaryRounds: document.getElementById("summary-rounds"),
    summaryAvgWpm: document.getElementById("summary-avg-wpm"),
    summaryAvgAcc: document.getElementById("summary-avg-acc"),
    summaryBestWpm: document.getElementById("summary-best-wpm"),
    historyList: document.getElementById("history-list"),
    resetBtn: document.getElementById("reset-btn"),

    gameLevelName: document.getElementById("game-level-name"),
    gameLevelDesc: document.getElementById("game-level-desc"),
    textDisplay: document.getElementById("text-display"),
    typingInput: document.getElementById("typing-input"),
    liveWpm: document.getElementById("live-wpm"),
    liveAcc: document.getElementById("live-acc"),
    liveErrors: document.getElementById("live-errors"),
    liveTime: document.getElementById("live-time"),
    liveProgress: document.getElementById("live-progress"),
    quitBtn: document.getElementById("quit-btn"),
    restartBtn: document.getElementById("restart-btn"),

    resultTitle: document.getElementById("result-title"),
    resultWpm: document.getElementById("result-wpm"),
    resultAcc: document.getElementById("result-acc"),
    resultErrors: document.getElementById("result-errors"),
    resultTime: document.getElementById("result-time"),
    resultBadges: document.getElementById("result-badges"),
    resultRequirement: document.getElementById("result-requirement"),
    nextLevelBtn: document.getElementById("next-level-btn"),
    retryBtn: document.getElementById("retry-btn"),
    menuBtn: document.getElementById("menu-btn"),

    // Mode switching + invaders menu card
    tabLevels: document.getElementById("tab-levels"),
    tabInvaders: document.getElementById("tab-invaders"),
    tabBaybayin: document.getElementById("tab-baybayin"),
    panelBaybayin: document.getElementById("panel-baybayin"),
    panelLevels: document.getElementById("panel-levels"),
    panelInvaders: document.getElementById("panel-invaders"),
    invStartBtn: document.getElementById("inv-start-btn"),
    invHighScore: document.getElementById("inv-high-score"),
    invBestWords: document.getElementById("inv-best-words"),
    invBestTime: document.getElementById("inv-best-time"),
    invRunsList: document.getElementById("inv-runs-list"),
  };

  // --- Round state ----------------------------------------------------------
  let state = null;

  function newRoundState(level) {
    return {
      level,
      target: level.generate(),
      typed: "",
      startTime: null,
      finished: false,
      tickHandle: null,
      // Count of keystrokes that were wrong at the moment they were typed.
      totalKeystrokes: 0,
      wrongKeystrokes: 0,
    };
  }

  // --- View switching -------------------------------------------------------
  function showView(name) {
    el.menuView.classList.toggle("hidden", name !== "menu");
    el.gameView.classList.toggle("hidden", name !== "game");
    el.resultView.classList.toggle("hidden", name !== "result");
    // Whenever we show a level-mode view, make sure invaders views are hidden.
    if (window.Invaders) window.Invaders.hideAll();
    if (window.Baybayin) window.Baybayin.hideAll();
  }

  // Switch the menu's mode panels (levels, invaders, baybayin).
  function setMode(mode) {
    el.tabLevels.classList.toggle("active", mode === "levels");
    el.tabInvaders.classList.toggle("active", mode === "invaders");
    el.tabBaybayin.classList.toggle("active", mode === "baybayin");
    el.panelLevels.classList.toggle("hidden", mode !== "levels");
    el.panelInvaders.classList.toggle("hidden", mode !== "invaders");
    el.panelBaybayin.classList.toggle("hidden", mode !== "baybayin");
    if (mode === "invaders") renderInvadersMenu();
    if (mode === "baybayin" && window.Baybayin) window.Baybayin.renderMenu();
  }

  // --- Metrics --------------------------------------------------------------
  function elapsedMs() {
    if (!state || !state.startTime) return 0;
    return Date.now() - state.startTime;
  }

  // Standard WPM: (characters typed / 5) / minutes elapsed.
  function computeWpm() {
    const minutes = elapsedMs() / 60000;
    if (minutes <= 0) return 0;
    const words = state.typed.length / 5;
    return Math.max(0, Math.round(words / minutes));
  }

  // Accuracy based on correctness of each keystroke as it was made.
  function computeAccuracy() {
    if (state.totalKeystrokes === 0) return 100;
    const correct = state.totalKeystrokes - state.wrongKeystrokes;
    return Math.round((correct / state.totalKeystrokes) * 100);
  }

  // Current number of characters that don't match the target.
  function currentErrors() {
    let errors = 0;
    for (let i = 0; i < state.typed.length; i++) {
      if (state.typed[i] !== state.target[i]) errors++;
    }
    return errors;
  }

  // --- Rendering ------------------------------------------------------------
  function renderText() {
    const { target, typed } = state;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < target.length; i++) {
      const span = document.createElement("span");
      span.className = "char";
      // Render spaces visibly when they are the current/incorrect position.
      span.textContent = target[i];

      if (i < typed.length) {
        span.classList.add(typed[i] === target[i] ? "correct" : "incorrect");
        if (typed[i] !== target[i] && target[i] === " ") {
          span.classList.add("space-error");
        }
      } else if (i === typed.length) {
        span.classList.add("current");
      }
      frag.appendChild(span);
    }

    el.textDisplay.innerHTML = "";
    el.textDisplay.appendChild(frag);

    // Keep the active character in view for long passages.
    const current = el.textDisplay.querySelector(".current");
    if (current) current.scrollIntoView({ block: "nearest" });
  }

  function renderLiveStats() {
    el.liveWpm.textContent = computeWpm();
    el.liveAcc.textContent = computeAccuracy() + "%";
    el.liveErrors.textContent = currentErrors();
    el.liveTime.textContent = (elapsedMs() / 1000).toFixed(1) + "s";
    const pct = state.target.length
      ? Math.min(100, Math.round((state.typed.length / state.target.length) * 100))
      : 0;
    el.liveProgress.style.width = pct + "%";
  }

  function startTicker() {
    stopTicker();
    state.tickHandle = setInterval(renderLiveStats, 100);
  }

  function stopTicker() {
    if (state && state.tickHandle) {
      clearInterval(state.tickHandle);
      state.tickHandle = null;
    }
  }

  // --- Input handling -------------------------------------------------------
  function onInput() {
    if (!state || state.finished) return;

    const value = el.typingInput.value;

    // Start the clock on first keystroke.
    if (state.startTime === null && value.length > 0) {
      state.startTime = Date.now();
      startTicker();
    }

    // Detect newly added characters to score keystroke accuracy.
    if (value.length > state.typed.length) {
      for (let i = state.typed.length; i < value.length; i++) {
        state.totalKeystrokes++;
        if (value[i] !== state.target[i]) state.wrongKeystrokes++;
      }
    }

    // Clamp typed length to target length so overtyping can't run past the end.
    state.typed = value.slice(0, state.target.length);
    if (value.length > state.target.length) {
      el.typingInput.value = state.typed;
    }

    renderText();
    renderLiveStats();

    if (state.typed.length === state.target.length) {
      finishRound();
    }
  }

  function finishRound() {
    if (state.finished) return;
    state.finished = true;
    stopTicker();
    el.typingInput.blur();
    el.typingInput.disabled = true;

    const wpm = computeWpm();
    const accuracy = computeAccuracy();
    const errors = currentErrors();
    const durationMs = elapsedMs();
    const { passWpm, passAccuracy } = state.level;

    const result = Storage.recordRound({
      levelId: state.level.id,
      wpm,
      accuracy,
      errors,
      durationMs,
      passWpm,
      passAccuracy,
      totalLevels: TOTAL_LEVELS,
    });

    showResult({ wpm, accuracy, errors, durationMs, result });
  }

  // --- Result screen --------------------------------------------------------
  function showResult({ wpm, accuracy, errors, durationMs, result }) {
    const level = state.level;

    el.resultTitle.textContent = result.clearedThisRound
      ? `Level ${level.id} cleared!`
      : `Level ${level.id} — keep practicing`;
    el.resultTitle.classList.toggle("success", result.clearedThisRound);
    el.resultTitle.classList.toggle("fail", !result.clearedThisRound);

    el.resultWpm.textContent = wpm;
    el.resultAcc.textContent = accuracy + "%";
    el.resultErrors.textContent = errors;
    el.resultTime.textContent = (durationMs / 1000).toFixed(1) + "s";

    el.resultRequirement.textContent =
      `Target: ${level.passWpm}+ WPM and ${level.passAccuracy}%+ accuracy.`;

    // Badges for new records / unlocks.
    el.resultBadges.innerHTML = "";
    const badges = [];
    if (result.isNewBestWpm) badges.push({ text: "New best WPM", cls: "badge-wpm" });
    if (result.isNewBestAccuracy) badges.push({ text: "New best accuracy", cls: "badge-acc" });
    if (result.newlyUnlocked) {
      const unlocked = LEVELS.find((l) => l.id === result.newlyUnlocked);
      badges.push({ text: `Unlocked: ${unlocked.name}`, cls: "badge-unlock" });
    }
    badges.forEach((b) => {
      const span = document.createElement("span");
      span.className = "badge " + b.cls;
      span.textContent = b.text;
      el.resultBadges.appendChild(span);
    });

    // Enable "Next level" only if a next level exists and is unlocked.
    const nextId = level.id + 1;
    const nextExists = nextId <= TOTAL_LEVELS;
    const nextUnlocked = nextExists && Storage.isUnlocked(nextId);
    el.nextLevelBtn.disabled = !nextUnlocked;
    el.nextLevelBtn.dataset.levelId = nextExists ? String(nextId) : "";
    el.nextLevelBtn.textContent = nextExists
      ? nextUnlocked
        ? `Next: Level ${nextId}`
        : `Level ${nextId} locked`
      : "All levels done";

    el.retryBtn.dataset.levelId = String(level.id);

    showView("result");
  }

  // --- Starting a level -----------------------------------------------------
  function startLevel(levelId) {
    const level = LEVELS.find((l) => l.id === levelId);
    if (!level) return;
    if (!Storage.isUnlocked(levelId)) return;

    stopTicker();
    state = newRoundState(level);

    el.gameLevelName.textContent = `Level ${level.id}: ${level.name}`;
    el.gameLevelDesc.textContent =
      `${level.description} (Target: ${level.passWpm}+ WPM, ${level.passAccuracy}%+ acc)`;
    el.typingInput.value = "";
    el.typingInput.disabled = false;

    renderText();
    renderLiveStats();
    showView("game");
    // Focus so the player can type immediately.
    setTimeout(() => el.typingInput.focus(), 0);
  }

  // --- Menu / dashboard rendering -------------------------------------------
  function renderMenu() {
    // Summary
    const s = Storage.summary();
    el.summaryRounds.textContent = s.rounds;
    el.summaryAvgWpm.textContent = s.avgWpm;
    el.summaryAvgAcc.textContent = s.avgAccuracy + "%";
    el.summaryBestWpm.textContent = s.bestWpm;

    // Level cards
    el.levelList.innerHTML = "";
    LEVELS.forEach((level) => {
      const unlocked = Storage.isUnlocked(level.id);
      const stats = Storage.getLevelStats(level.id);

      const card = document.createElement("button");
      card.className = "level-card";
      card.classList.toggle("locked", !unlocked);
      card.classList.toggle("cleared", stats.cleared);
      card.disabled = !unlocked;

      const clearedMark = stats.cleared ? '<span class="check">✓</span>' : "";
      const lockMark = !unlocked ? '<span class="lock">🔒</span>' : "";

      card.innerHTML = `
        <div class="level-head">
          <span class="level-num">Level ${level.id}</span>
          <span class="level-diff diff-${level.difficulty.toLowerCase()}">${level.difficulty}</span>
        </div>
        <div class="level-name">${level.name} ${clearedMark}${lockMark}</div>
        <div class="level-desc">${level.description}</div>
        <div class="level-stats">
          <span>Best: <strong>${stats.bestWpm}</strong> wpm</span>
          <span><strong>${stats.bestAccuracy}%</strong> acc</span>
          <span>${stats.attempts} tries</span>
        </div>
        <div class="level-target">Unlock next: ${level.passWpm}+ wpm, ${level.passAccuracy}%+ acc</div>
      `;

      if (unlocked) {
        card.addEventListener("click", () => startLevel(level.id));
      }
      el.levelList.appendChild(card);
    });

    // History
    const history = Storage.recentHistory(10);
    el.historyList.innerHTML = "";
    if (history.length === 0) {
      const li = document.createElement("li");
      li.className = "history-empty";
      li.textContent = "No rounds yet. Pick a level to get started.";
      el.historyList.appendChild(li);
    } else {
      history.forEach((h) => {
        const level = LEVELS.find((l) => l.id === h.levelId);
        const li = document.createElement("li");
        li.className = "history-item";
        const when = new Date(h.at).toLocaleString();
        li.innerHTML = `
          <span class="hist-level">L${h.levelId} · ${level ? level.name : "?"}</span>
          <span class="hist-metric">${h.wpm} wpm</span>
          <span class="hist-metric">${h.accuracy}%</span>
          <span class="hist-result ${h.cleared ? "pass" : "fail"}">${h.cleared ? "cleared" : "practice"}</span>
          <span class="hist-when">${when}</span>
        `;
        el.historyList.appendChild(li);
      });
    }
  }

  // --- Event wiring ---------------------------------------------------------
  // --- Word Invaders menu ---------------------------------------------------
  function renderInvadersMenu() {
    const inv = Storage.getInvaders();
    el.invHighScore.textContent = inv.highScore;
    el.invBestWords.textContent = inv.bestWords;
    el.invBestTime.textContent = (inv.bestTimeMs / 1000).toFixed(0) + "s";

    const runs = Storage.recentInvadersRuns(8);
    el.invRunsList.innerHTML = "";
    if (runs.length === 0) {
      const li = document.createElement("li");
      li.className = "history-empty";
      li.textContent = "No runs yet. Hit Start to play.";
      el.invRunsList.appendChild(li);
      return;
    }
    runs.forEach((r) => {
      const li = document.createElement("li");
      li.className = "history-item inv-run-item";
      li.innerHTML = `
        <span class="hist-metric"><strong>${r.score}</strong> pts</span>
        <span class="hist-metric">${r.wordsDestroyed} words</span>
        <span class="hist-metric">${(r.durationMs / 1000).toFixed(0)}s</span>
        <span class="hist-when">${new Date(r.at).toLocaleString()}</span>
      `;
      el.invRunsList.appendChild(li);
    });
  }

  // --- Event wiring ---------------------------------------------------------
  function wireEvents() {
    el.typingInput.addEventListener("input", onInput);

    // Mode tabs + starting Word Invaders.
    el.tabLevels.addEventListener("click", () => setMode("levels"));
    el.tabInvaders.addEventListener("click", () => setMode("invaders"));
    el.tabBaybayin.addEventListener("click", () => setMode("baybayin"));
    el.invStartBtn.addEventListener("click", () => {
      if (window.Invaders) window.Invaders.start();
    });

    // Block paste so metrics stay honest.
    el.typingInput.addEventListener("paste", (e) => e.preventDefault());

    el.quitBtn.addEventListener("click", () => {
      stopTicker();
      state = null;
      renderMenu();
      showView("menu");
    });

    el.restartBtn.addEventListener("click", () => {
      if (state) startLevel(state.level.id);
    });

    el.nextLevelBtn.addEventListener("click", () => {
      const id = Number(el.nextLevelBtn.dataset.levelId);
      if (id && Storage.isUnlocked(id)) startLevel(id);
    });

    el.retryBtn.addEventListener("click", () => {
      const id = Number(el.retryBtn.dataset.levelId);
      if (id) startLevel(id);
    });

    el.menuBtn.addEventListener("click", () => {
      state = null;
      renderMenu();
      showView("menu");
    });

    el.resetBtn.addEventListener("click", () => {
      const ok = confirm("Reset all progress? This cannot be undone.");
      if (ok) {
        Storage.reset();
        renderMenu();
      }
    });
  }

  // Public API used by the invaders module to return to the menu.
  function showMenu(mode = "invaders") {
    state = null;
    stopTicker();
    renderMenu();
    renderInvadersMenu();
    setMode(mode);
    showView("menu");
  }

  // Hide all level-mode sections so an external mode (Invaders) can take over
  // the screen. Invaders manages its own sections.
  function hideLevelViews() {
    stopTicker();
    state = null;
    el.menuView.classList.add("hidden");
    el.gameView.classList.add("hidden");
    el.resultView.classList.add("hidden");
  }

  // --- Init -----------------------------------------------------------------
  function init() {
    // Initialize Invaders first so its DOM refs exist before any showView()
    // call reaches into window.Invaders.hideAll().
    if (window.Invaders) window.Invaders.init();
    if (window.Baybayin) window.Baybayin.init();
    wireEvents();
    renderMenu();
    setMode("levels");
    showView("menu");
  }

  window.Typista = { showMenu, hideLevelViews };

  document.addEventListener("DOMContentLoaded", init);
})();
