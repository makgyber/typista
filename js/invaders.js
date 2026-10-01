// invaders.js
// "Word Invaders" arcade mode.
//
// Words fall from the top of a play field. The player types a falling word to
// destroy it, gaining points scaled by the word's length and complexity. If a
// word reaches the bottom, the same point value is deducted. The player starts
// with a pool of points; when points reach 0 or below, the run ends.
//
// Difficulty ramps over time: words fall faster and spawn more frequently, and
// harder word tiers become more likely (see invadersWord() in levels.js).

(function () {
  const Storage = window.Storage;
  const invadersWord = window.invadersWord;

  // --- Tunables -------------------------------------------------------------
  const START_POINTS = 100;
  const SPAWN_START_MS = 2200;   // initial gap between spawns
  const SPAWN_MIN_MS = 650;      // fastest spawn gap
  const FALL_START = 26;         // px/sec initial fall speed
  const FALL_MAX = 150;          // px/sec cap
  const RAMP_FULL_MS = 120000;   // time to reach full difficulty (2 min)

  // --- DOM ------------------------------------------------------------------
  const el = {};
  function cache() {
    el.view = document.getElementById("invaders-view");
    el.field = document.getElementById("invaders-field");
    el.points = document.getElementById("inv-points");
    el.destroyed = document.getElementById("inv-destroyed");
    el.time = document.getElementById("inv-time");
    el.streak = document.getElementById("inv-streak");
    el.input = document.getElementById("inv-input");
    el.quit = document.getElementById("inv-quit");
    el.pointsBar = document.getElementById("inv-points-bar");

    el.over = document.getElementById("inv-over-view");
    el.overTitle = document.getElementById("inv-over-title");
    el.overScore = document.getElementById("inv-over-score");
    el.overWords = document.getElementById("inv-over-words");
    el.overTime = document.getElementById("inv-over-time");
    el.overBadges = document.getElementById("inv-over-badges");
    el.overPlayAgain = document.getElementById("inv-play-again");
    el.overMenu = document.getElementById("inv-over-menu");
  }

  // --- Run state ------------------------------------------------------------
  let run = null;
  let nextId = 1;

  function newRun() {
    return {
      points: START_POINTS,
      peakPoints: START_POINTS,
      words: [],          // active falling words: {id, text, points, tier, x, y, el, matched}
      destroyed: 0,
      startTime: performance.now(),
      lastFrame: performance.now(),
      lastSpawn: 0,
      spawnGap: SPAWN_START_MS,
      streak: 0,
      bestStreak: 0,
      running: false,
      rafHandle: null,
    };
  }

  // --- Difficulty ramp (0..1) ----------------------------------------------
  function ramp(now) {
    return Math.min(1, (now - run.startTime) / RAMP_FULL_MS);
  }

  // --- Spawning -------------------------------------------------------------
  function spawnWord(now) {
    const r = ramp(now);
    const { word, tier, points } = invadersWord(r);

    const chip = document.createElement("div");
    chip.className = "inv-word tier-" + tier;
    chip.dataset.id = String(nextId);
    renderChip(chip, word, 0);

    // Place at a random horizontal position; clamp so it stays fully visible.
    const fieldW = el.field.clientWidth || 600;
    // Approximate chip width; refined after it's in the DOM.
    el.field.appendChild(chip);
    const chipW = chip.offsetWidth || 80;
    const maxX = Math.max(0, fieldW - chipW - 8);
    const x = Math.floor(Math.random() * maxX) + 4;
    chip.style.left = x + "px";
    chip.style.top = "0px";

    run.words.push({
      id: nextId,
      text: word,
      points,
      tier,
      x,
      y: 0,
      el: chip,
      matched: 0,
    });
    nextId++;
  }

  // Render a chip showing how many leading characters have been matched.
  function renderChip(chipEl, text, matched) {
    chipEl.innerHTML = "";
    for (let i = 0; i < text.length; i++) {
      const s = document.createElement("span");
      s.textContent = text[i];
      s.className = i < matched ? "inv-char matched" : "inv-char";
      chipEl.appendChild(s);
    }
  }

  // --- Input handling -------------------------------------------------------
  // The player types freely. On each input we look for a falling word that the
  // current buffer matches (as a prefix). The lowest matching word is the
  // active target and shows progress. A full match destroys it.
  function onInput() {
    if (!run || !run.running) return;
    const buffer = el.input.value;

    if (buffer.length === 0) {
      clearHighlights();
      return;
    }

    // Find candidate words whose text starts with the buffer.
    const candidates = run.words.filter(
      (w) => w.text.startsWith(buffer) && !w.dead
    );

    clearHighlights();

    if (candidates.length === 0) {
      // No match: flash the input to signal a miss, but don't penalize points.
      el.input.classList.remove("miss");
      // Force reflow to restart the animation.
      void el.input.offsetWidth;
      el.input.classList.add("miss");
      return;
    }

    // Target the lowest (closest to bottom) matching word — most urgent.
    candidates.sort((a, b) => b.y - a.y);
    const target = candidates[0];
    target.el.classList.add("targeted");
    renderChip(target.el, target.text, buffer.length);

    if (buffer === target.text) {
      destroyWord(target);
      el.input.value = "";
      clearHighlights();
    }
  }

  function clearHighlights() {
    run.words.forEach((w) => {
      if (!w.dead) {
        w.el.classList.remove("targeted");
        renderChip(w.el, w.text, 0);
      }
    });
  }

  // --- Destroy / miss -------------------------------------------------------
  function destroyWord(w) {
    if (w.dead) return;
    w.dead = true;
    run.points += w.points;
    run.peakPoints = Math.max(run.peakPoints, run.points);
    run.destroyed++;
    run.streak++;
    run.bestStreak = Math.max(run.bestStreak, run.streak);

    // Floating +points and explosion animation.
    spawnFloat(w, "+" + w.points, "gain");
    w.el.classList.add("exploding");
    const chip = w.el;
    setTimeout(() => chip.remove(), 350);

    // Remove from active list.
    run.words = run.words.filter((x) => x.id !== w.id);
    updateHud();
  }

  function wordHitBottom(w) {
    w.dead = true;
    run.points -= w.points;
    run.streak = 0;
    spawnFloat(w, "-" + w.points, "loss");
    w.el.classList.add("missed");
    const chip = w.el;
    setTimeout(() => chip.remove(), 300);
    run.words = run.words.filter((x) => x.id !== w.id);
    updateHud();

    if (run.points <= 0) {
      run.points = 0;
      updateHud();
      endRun();
    }
  }

  function spawnFloat(w, text, kind) {
    const f = document.createElement("div");
    f.className = "inv-float " + kind;
    f.textContent = text;
    f.style.left = w.x + "px";
    f.style.top = w.y + "px";
    el.field.appendChild(f);
    setTimeout(() => f.remove(), 800);
  }

  // --- HUD ------------------------------------------------------------------
  function updateHud() {
    el.points.textContent = Math.round(run.points);
    el.destroyed.textContent = run.destroyed;
    el.streak.textContent = run.streak + "x";
    const pct = Math.min(100, (run.points / (run.peakPoints || START_POINTS)) * 100);
    el.pointsBar.style.width = pct + "%";
    el.pointsBar.classList.toggle("danger", run.points <= 25);
  }

  // --- Main loop ------------------------------------------------------------
  function frame(now) {
    if (!run || !run.running) return;

    const dt = (now - run.lastFrame) / 1000; // seconds
    run.lastFrame = now;
    const r = ramp(now);

    // Fall speed and spawn gap both scale with the ramp.
    const fallSpeed = FALL_START + (FALL_MAX - FALL_START) * r; // px/sec
    run.spawnGap = SPAWN_START_MS - (SPAWN_START_MS - SPAWN_MIN_MS) * r;

    // Spawn on cadence.
    if (now - run.lastSpawn >= run.spawnGap) {
      spawnWord(now);
      run.lastSpawn = now;
    }

    // Advance words. Field height defines the "bottom".
    const bottom = el.field.clientHeight;
    // Iterate on a copy since wordHitBottom mutates run.words.
    for (const w of [...run.words]) {
      if (w.dead) continue;
      w.y += fallSpeed * dt;
      const chipH = w.el.offsetHeight || 28;
      if (w.y + chipH >= bottom) {
        w.y = bottom - chipH;
        w.el.style.top = w.y + "px";
        wordHitBottom(w);
      } else {
        w.el.style.top = w.y + "px";
      }
    }

    el.time.textContent = ((now - run.startTime) / 1000).toFixed(0) + "s";

    if (run.running) {
      run.rafHandle = requestAnimationFrame(frame);
    }
  }

  // --- Lifecycle ------------------------------------------------------------
  function start() {
    stop(); // clear any previous run
    // Take over the screen from the level-mode views.
    if (window.Typista && window.Typista.hideLevelViews) {
      window.Typista.hideLevelViews();
    }
    el.field.innerHTML = "";
    run = newRun();
    run.running = true;
    run.lastFrame = performance.now();
    run.startTime = performance.now();
    run.lastSpawn = 0;

    el.input.value = "";
    el.input.disabled = false;
    updateHud();

    showView("play");
    setTimeout(() => el.input.focus(), 0);
    run.rafHandle = requestAnimationFrame(frame);
  }

  function stop() {
    if (run && run.rafHandle) cancelAnimationFrame(run.rafHandle);
    if (run) run.running = false;
  }

  function endRun() {
    stop();
    el.input.disabled = true;
    const durationMs = performance.now() - run.startTime;

    const rec = Storage.recordInvadersRun({
      score: run.peakPoints,
      wordsDestroyed: run.destroyed,
      durationMs,
    });

    el.overScore.textContent = run.peakPoints;
    el.overWords.textContent = run.destroyed;
    el.overTime.textContent = (durationMs / 1000).toFixed(1) + "s";

    el.overBadges.innerHTML = "";
    const badges = [];
    if (rec.isHighScore) badges.push({ t: "New high score", c: "badge-wpm" });
    if (rec.isBestWords) badges.push({ t: "Most words destroyed", c: "badge-acc" });
    if (rec.isBestTime) badges.push({ t: "Longest survival", c: "badge-unlock" });
    badges.forEach((b) => {
      const span = document.createElement("span");
      span.className = "badge " + b.c;
      span.textContent = b.t;
      el.overBadges.appendChild(span);
    });

    el.overTitle.textContent =
      run.destroyed === 0 ? "Game over" : `Destroyed ${run.destroyed} words!`;

    showView("over");
  }

  // Show one of the invaders sub-views: "play" or "over".
  function showView(which) {
    el.view.classList.toggle("hidden", which !== "play");
    el.over.classList.toggle("hidden", which !== "over");
  }

  function hideAll() {
    // Guard: hideAll may be reached before cache() has populated refs.
    if (el.view) el.view.classList.add("hidden");
    if (el.over) el.over.classList.add("hidden");
  }

  // --- Public API + wiring --------------------------------------------------
  function init() {
    cache();

    el.input.addEventListener("input", onInput);
    el.input.addEventListener("paste", (e) => e.preventDefault());

    el.quit.addEventListener("click", () => {
      stop();
      hideAll();
      window.Typista.showMenu();
    });

    el.overPlayAgain.addEventListener("click", () => start());
    el.overMenu.addEventListener("click", () => {
      hideAll();
      window.Typista.showMenu();
    });
  }

  window.Invaders = {
    init,
    start,
    stop,
    hideAll,
  };
})();
