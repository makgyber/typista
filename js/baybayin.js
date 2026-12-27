// baybayin.js
// Baybayin practice modes. The player types real Unicode Baybayin (Tagalog
// block, U+1700-U+171F), so a Baybayin keyboard or layout is required. Before
// the first round of a page session the player must pass a keyboard check.
//
//   Mode 1: Flash cards. One huge character; type it; the Latin reading is
//           revealed after the input.
//   Mode 2: Match. A word written in Baybayin is shown; type it exactly.
//   Mode 3: Translate. A Tagalog word in Latin letters is shown; type it in
//           Baybayin.
(function () {
  const Storage = window.Storage;

  // --- Data -----------------------------------------------------------------
  // [Baybayin, Latin reading] for the 17 base characters.
  const CHARS = [
    ["\u1700", "a"], ["\u1701", "i / e"], ["\u1702", "u / o"],
    ["\u1703", "ka"], ["\u1704", "ga"], ["\u1705", "nga"],
    ["\u1706", "ta"], ["\u1707", "da / ra"], ["\u1708", "na"],
    ["\u1709", "pa"], ["\u170A", "ba"], ["\u170B", "ma"],
    ["\u170C", "ya"], ["\u170E", "la"], ["\u170F", "wa"],
    ["\u1710", "sa"], ["\u1711", "ha"],
  ].map(([baybayin, latin]) => ({ baybayin, latin }));

  // Baybayin is generated from the Latin spelling by transliterate(). A
  // consonant with no following vowel (final consonants and clusters) is
  // written with the pamudpod (virama, U+1714).
  const WORD_SOURCE = [
    ["ako", "I, me"], ["aso", "dog"], ["ate", "older sister"], ["ina", "mother"],
    ["ama", "father"], ["bata", "child"], ["mata", "eye"], ["kama", "bed"],
    ["sala", "living room"], ["tama", "correct"], ["lupa", "soil"], ["lima", "five"],
    ["pito", "seven"], ["walo", "eight"], ["tuko", "gecko"], ["gabi", "night"],
    ["gawa", "work, made"], ["puti", "white"], ["pula", "red"], ["sana", "hope"],
    ["tala", "star"], ["bago", "new"], ["luma", "old"], ["mura", "cheap"],
    ["wala", "none"], ["sino", "who"], ["kuya", "older brother"], ["dila", "tongue"],
    ["bunga", "fruit"], ["sanga", "branch"], ["dalaga", "young woman"],
    ["binata", "young man"], ["mabuti", "good"], ["masaya", "happy"],
    ["ligaya", "joy"], ["pako", "nail"],
    ["buko", "young coconut"], ["hari", "king"], ["baka", "cow"],
    ["bahay", "house"], ["araw", "sun, day"], ["buwan", "moon, month"],
    ["tubig", "water"], ["kain", "eat, food"], ["ilog", "river"],
    ["bundok", "mountain"], ["langit", "sky"], ["maganda", "beautiful"],
    ["mahal", "dear, expensive"], ["salamat", "thank you"], ["kaibigan", "friend"],
    ["pamilya", "family"], ["bayan", "town, country"], ["pagkain", "food"],
    ["kapatid", "sibling"], ["paaralan", "school"], ["kanin", "cooked rice"],
    ["isda", "fish"], ["gatas", "milk"], ["bulaklak", "flower"],
    ["kamay", "hand"], ["ngipin", "tooth"], ["ngayon", "now"],
    ["mabait", "kind"], ["tao", "person"], ["puso", "heart"],
  ];

  const CONSONANT = {
    k: "\u1703", g: "\u1704", ng: "\u1705", t: "\u1706", d: "\u1707",
    r: "\u1707", n: "\u1708", p: "\u1709", b: "\u170A", m: "\u170B",
    y: "\u170C", l: "\u170E", w: "\u170F", s: "\u1710", h: "\u1711",
  };
  const VOWEL = { a: "\u1700", e: "\u1701", i: "\u1701", o: "\u1702", u: "\u1702" };
  const VIRAMA = "\u1714";
  const KUDLIT = { a: "", e: "\u1712", i: "\u1712", o: "\u1713", u: "\u1713" };

  // Latin to Baybayin. Throws on anything unsupported so
  // a bad word-list entry fails loudly instead of showing a wrong answer.
  function transliterate(word) {
    let out = "";
    let i = 0;
    while (i < word.length) {
      const c = word[i];
      if (VOWEL[c]) {
        out += VOWEL[c];
        i += 1;
        continue;
      }
      const cons = word.startsWith("ng", i) ? "ng" : c;
      const base = CONSONANT[cons];
      const v = word[i + cons.length];
      if (!base) {
        throw new Error(`Cannot transliterate "${word}" at index ${i}`);
      }
      if (VOWEL[v]) {
        out += base + KUDLIT[v];
        i += cons.length + 1;
      } else {
        // No vowel follows: final consonant or cluster.
        out += base + VIRAMA;
        i += cons.length;
      }
    }
    return out;
  }

  const WORDS = WORD_SOURCE.map(([latin, gloss]) => ({
    latin,
    gloss,
    baybayin: transliterate(latin),
  }));

  // Characters the keyboard check types: ki + ngu + m with pamudpod. Covers
  // consonants, both kudlit (vowel) signs and the pamudpod.
  const CHECK_TEXT = "\u1703\u1712\u1705\u1713\u170B\u1714";

  const MODES = {
    1: { name: "Flash Cards", desc: "Type the character you see." },
    2: { name: "Match Words", desc: "Type the Baybayin word exactly as shown." },
    3: { name: "Translate", desc: "Type the Baybayin for the Tagalog word." },
  };
  const WORDS_PER_ROUND = 10;
  const DELAY_CORRECT_MS = 900;
  const DELAY_WRONG_MS = 2400;

  const BAYBAYIN_RE = /[\u1700-\u171F]/;
  const NOT_BAYBAYIN_RE = /[^\u1700-\u171F]/g;

  // --- Helpers --------------------------------------------------------------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function codePoints(str) {
    return Array.from(str)
      .map((c) => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"))
      .join(" ");
  }

  function charSpan(text, cls) {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    return s;
  }

  // --- DOM ------------------------------------------------------------------
  const el = {};
  function cache() {
    const $ = (id) => document.getElementById(id);
    el.menuStart = { 1: $("bb-start-1"), 2: $("bb-start-2"), 3: $("bb-start-3") };
    el.menuBest = { 1: $("bb-best-1"), 2: $("bb-best-2"), 3: $("bb-best-3") };

    el.checkView = $("bb-check-view");
    el.checkTarget = $("bb-check-target");
    el.checkInput = $("bb-check-input");
    el.checkStatus = $("bb-check-status");
    el.checkBack = $("bb-check-back");

    el.playView = $("bb-play-view");
    el.playName = $("bb-play-name");
    el.playDesc = $("bb-play-desc");
    el.quit = $("bb-quit");
    el.hudCount = $("bb-count");
    el.hudCorrect = $("bb-correct");
    el.hudAcc = $("bb-acc");
    el.hudTime = $("bb-time");
    el.progress = $("bb-progress");
    el.card = $("bb-card");
    el.prompt = $("bb-prompt");
    el.sub = $("bb-sub");
    el.feedback = $("bb-feedback");
    el.input = $("bb-input");

    el.overView = $("bb-over-view");
    el.overTitle = $("bb-over-title");
    el.overBadges = $("bb-over-badges");
    el.overCorrect = $("bb-over-correct");
    el.overAcc = $("bb-over-acc");
    el.overTime = $("bb-over-time");
    el.overMissed = $("bb-over-missed");
    el.overAgain = $("bb-over-again");
    el.overMenu = $("bb-over-menu");
  }

  // --- State ----------------------------------------------------------------
  let keyboardVerified = false; // for this page session
  let pendingMode = null;
  let run = null;
  let timerHandle = null; // clock tick
  let advanceHandle = null; // delay before the next item

  function elapsedMs() {
    return run ? performance.now() - run.startTime : 0;
  }

  // --- Views ----------------------------------------------------------------
  function showView(which) {
    el.checkView.classList.toggle("hidden", which !== "check");
    el.playView.classList.toggle("hidden", which !== "play");
    el.overView.classList.toggle("hidden", which !== "over");
  }

  function hideAll() {
    if (el.checkView) showView(null);
  }

  // --- Menu -----------------------------------------------------------------
  function renderMenu() {
    [1, 2, 3].forEach((m) => {
      const s = Storage.getBaybayinMode(m);
      const fastest =
        s.fastestPerfectMs === null ? "-" : (s.fastestPerfectMs / 1000).toFixed(1) + "s";
      el.menuBest[m].textContent =
        s.attempts === 0
          ? "No runs yet"
          : `Best ${s.bestAccuracy}% · fastest perfect ${fastest} · ${s.attempts} runs`;
    });
  }

  // --- Keyboard check -------------------------------------------------------
  function showCheck() {
    el.checkTarget.textContent = CHECK_TEXT;
    el.checkInput.value = "";
    setCheckStatus("", "");
    showView("check");
    setTimeout(() => el.checkInput.focus(), 0);
  }

  function setCheckStatus(text, cls) {
    el.checkStatus.textContent = text;
    el.checkStatus.className = "bb-status " + cls;
  }

  function evaluateCheck(force) {
    const v = el.checkInput.value.trim();
    if (v === CHECK_TEXT) {
      keyboardVerified = true;
      el.checkInput.readOnly = true;
      setCheckStatus("Keyboard OK. Starting...", "ok");
      setTimeout(() => {
        el.checkInput.readOnly = false;
        begin(pendingMode);
      }, 700);
      return;
    }
    if (v.length === 0) {
      if (force) setCheckStatus("Type the characters shown above, then press Enter.", "");
      return;
    }
    if (!BAYBAYIN_RE.test(v)) {
      setCheckStatus(
        "No Baybayin characters received. The keyboard is sending Latin letters. " +
          "Switch to your Baybayin keyboard or layout (on macOS, use the input menu " +
          "in the menu bar or your input-source shortcut), then try again.",
        "bad"
      );
      return;
    }
    if (force || v.length >= CHECK_TEXT.length) {
      setCheckStatus(
        `Received ${codePoints(v)} but expected ${codePoints(CHECK_TEXT)}. ` +
          "Your keyboard needs to send the consonants, the vowel signs " +
          "(U+1712, U+1713) and the pamudpod (U+1714) as separate characters. Clear the box and try again.",
        "bad"
      );
    }
  }

  // --- Round setup ----------------------------------------------------------
  function start(mode) {
    stopClocks();
    run = null;
    pendingMode = mode;
    if (window.Typista && window.Typista.hideLevelViews) window.Typista.hideLevelViews();
    if (keyboardVerified) begin(mode);
    else showCheck();
  }

  function buildItems(mode) {
    return mode === 1 ? shuffle(CHARS) : shuffle(WORDS).slice(0, WORDS_PER_ROUND);
  }

  function begin(mode) {
    const items = buildItems(mode);
    run = {
      mode,
      items,
      index: 0,
      results: [], // { item, typed, correct }
      startTime: performance.now(),
      locked: false,
    };
    el.playName.textContent = `Baybayin ${mode}: ${MODES[mode].name}`;
    el.playDesc.textContent = MODES[mode].desc;
    el.card.dataset.mode = String(mode);
    showView("play");
    renderItem();
    renderHud();
    clearInterval(timerHandle);
    timerHandle = setInterval(renderHud, 200);
  }

  function stopClocks() {
    clearInterval(timerHandle);
    clearTimeout(advanceHandle);
    timerHandle = null;
    advanceHandle = null;
  }

  // --- Rendering ------------------------------------------------------------
  function renderHud() {
    if (!run) return;
    const done = run.results.length;
    const correct = run.results.filter((r) => r.correct).length;
    el.hudCount.textContent = `${Math.min(done + 1, run.items.length)}/${run.items.length}`;
    el.hudCorrect.textContent = correct;
    el.hudAcc.textContent = (done ? Math.round((correct / done) * 100) : 100) + "%";
    el.hudTime.textContent = (elapsedMs() / 1000).toFixed(1) + "s";
    el.progress.style.width = Math.round((done / run.items.length) * 100) + "%";
  }

  function renderPrompt(typed) {
    const item = run.items[run.index];
    el.prompt.textContent = "";
    if (run.mode === 1) {
      el.prompt.textContent = item.baybayin;
    } else if (run.mode === 2) {
      // Per-character feedback while typing.
      for (let i = 0; i < item.baybayin.length; i++) {
        let cls = "char";
        if (i < typed.length) cls += typed[i] === item.baybayin[i] ? " correct" : " incorrect";
        else if (i === typed.length) cls += " current";
        el.prompt.appendChild(charSpan(item.baybayin[i], cls));
      }
    } else {
      el.prompt.textContent = item.latin;
    }
  }

  function renderItem() {
    run.locked = false;
    el.sub.textContent = "";
    el.feedback.textContent = "";
    el.feedback.className = "bb-feedback";
    el.card.classList.remove("is-correct", "is-wrong");
    el.input.value = "";
    el.input.readOnly = false;
    renderPrompt("");
    setTimeout(() => el.input.focus(), 0);
  }

  function setFeedback(text, cls) {
    el.feedback.textContent = text;
    el.feedback.className = "bb-feedback " + (cls || "");
  }

  function reveal(item, typed, correct) {
    el.card.classList.add(correct ? "is-correct" : "is-wrong");
    el.sub.textContent = "";

    if (run.mode === 1) {
      el.sub.appendChild(charSpan(item.latin, "bb-sub-main"));
    } else if (run.mode === 2) {
      el.sub.appendChild(charSpan(item.latin, "bb-sub-main"));
      el.sub.appendChild(charSpan(item.gloss, "bb-sub-note"));
      renderPrompt(typed);
    } else {
      el.sub.appendChild(charSpan(item.baybayin, "bb-sub-main bb-glyphs"));
      el.sub.appendChild(charSpan(item.gloss, "bb-sub-note"));
    }

    if (correct) {
      setFeedback("Correct", "ok");
    } else {
      let msg = "Not quite.";
      if (run.mode === 1) {
        const hit = CHARS.find((c) => c.baybayin === typed);
        msg = hit ? `You typed ${typed} (${hit.latin}).` : `You typed ${typed}.`;
      } else if (typed) {
        msg = `You typed ${typed}.`;
      }
      setFeedback(msg + " Press Enter to continue.", "bad");
    }
  }

  // --- Input ----------------------------------------------------------------
  function onInput() {
    if (!run || run.locked) return;

    // Only Baybayin characters are valid. Anything else means the layout
    // switched back to Latin, so drop it and say so.
    const raw = el.input.value;
    const clean = raw.replace(NOT_BAYBAYIN_RE, "");
    if (clean !== raw) {
      el.input.value = clean;
      setFeedback(
        "A non-Baybayin character was ignored. Check that your Baybayin keyboard or layout is still active.",
        "warn"
      );
    } else if (el.feedback.classList.contains("warn")) {
      setFeedback("", "");
    }

    const typed = el.input.value;
    if (typed.length === 0) {
      if (run.mode === 2) renderPrompt("");
      return;
    }

    const item = run.items[run.index];
    if (run.mode === 1) {
      // Flash cards judge on the first input.
      submit(typed);
    } else {
      if (run.mode === 2) renderPrompt(typed);
      if (typed.length >= item.baybayin.length) submit(typed);
    }
  }

  function onKeyDown(e) {
    if (e.key !== "Enter" || !run) return;
    e.preventDefault();
    if (run.locked) {
      advance();
    } else if (run.mode !== 1 && el.input.value.length > 0) {
      submit(el.input.value);
    }
  }

  function submit(typed) {
    if (!run || run.locked) return;
    run.locked = true;
    el.input.readOnly = true;

    const item = run.items[run.index];
    const correct = typed === item.baybayin;
    run.results.push({ item, typed, correct });

    reveal(item, typed, correct);
    renderHud();
    clearTimeout(advanceHandle);
    advanceHandle = setTimeout(advance, correct ? DELAY_CORRECT_MS : DELAY_WRONG_MS);
  }

  function advance() {
    if (!run || !run.locked) return;
    clearTimeout(advanceHandle);
    advanceHandle = null;
    run.index += 1;
    if (run.index >= run.items.length) {
      finish();
    } else {
      renderItem();
      renderHud();
    }
  }

  // --- Finish ---------------------------------------------------------------
  function finish() {
    stopClocks();
    const durationMs = elapsedMs();
    const total = run.results.length;
    const correct = run.results.filter((r) => r.correct).length;

    const rec = Storage.recordBaybayinRun({ mode: run.mode, correct, total, durationMs });

    el.overTitle.textContent =
      correct === total ? "Perfect round!" : `${correct} of ${total} correct`;
    el.overTitle.classList.toggle("success", correct === total);
    el.overTitle.classList.toggle("fail", correct !== total);
    el.overCorrect.textContent = `${correct}/${total}`;
    el.overAcc.textContent = rec.accuracy + "%";
    el.overTime.textContent = (durationMs / 1000).toFixed(1) + "s";

    el.overBadges.innerHTML = "";
    if (rec.isNewBestAccuracy) addBadge("New best accuracy", "badge-acc");
    if (rec.isNewFastest) addBadge("Fastest perfect round", "badge-wpm");

    el.overMissed.innerHTML = "";
    const missed = run.results.filter((r) => !r.correct);
    if (missed.length === 0) {
      const li = document.createElement("li");
      li.className = "history-empty";
      li.textContent = "Nothing missed.";
      el.overMissed.appendChild(li);
    } else {
      missed.forEach((r) => {
        const li = document.createElement("li");
        li.className = "history-item bb-missed-item";
        li.appendChild(charSpan(r.item.baybayin, "bb-glyphs bb-missed-glyph"));
        li.appendChild(charSpan(r.item.latin, "hist-metric"));
        li.appendChild(charSpan(r.item.gloss || "", "hist-when"));
        el.overMissed.appendChild(li);
      });
    }

    el.overAgain.dataset.mode = String(run.mode);
    showView("over");
  }

  function addBadge(text, cls) {
    const span = document.createElement("span");
    span.className = "badge " + cls;
    span.textContent = text;
    el.overBadges.appendChild(span);
  }

  function leave() {
    stopClocks();
    run = null;
    hideAll();
    window.Typista.showMenu("baybayin");
  }

  // --- Init -----------------------------------------------------------------
  function init() {
    cache();
    [1, 2, 3].forEach((m) => el.menuStart[m].addEventListener("click", () => start(m)));

    el.checkInput.addEventListener("input", () => evaluateCheck(false));
    el.checkInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        evaluateCheck(true);
      }
    });
    el.checkInput.addEventListener("paste", (e) => e.preventDefault());
    el.checkBack.addEventListener("click", leave);

    el.input.addEventListener("input", onInput);
    el.input.addEventListener("keydown", onKeyDown);
    el.input.addEventListener("paste", (e) => e.preventDefault());
    el.quit.addEventListener("click", leave);

    el.overAgain.addEventListener("click", () => start(Number(el.overAgain.dataset.mode)));
    el.overMenu.addEventListener("click", leave);
  }

  window.Baybayin = { init, hideAll, renderMenu, _transliterate: transliterate, _words: WORDS };
})();
