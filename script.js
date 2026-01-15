// --- Sudoku Core Logic ---
function isValid(b, r, c, n) {
  for (let i = 0; i < 6; i++) if (b[r][i] === n || b[i][c] === n) return false;
  const sr = Math.floor(r / 2) * 2,
    sc = Math.floor(c / 3) * 3;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) if (b[sr + i][sc + j] === n) return false;
  return true;
}

function countSols(b) {
  let count = 0;
  function backtrack() {
    if (count > 1) return;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (b[r][c] === 0) {
          for (let n = 1; n <= 6; n++) {
            if (isValid(b, r, c, n)) {
              b[r][c] = n;
              backtrack();
              b[r][c] = 0;
            }
          }
          return;
        }
      }
    }
    count++;
  }
  backtrack();
  return count;
}

function genFull() {
  const b = Array.from({ length: 6 }, () => Array(6).fill(0));
  (function fill(board) {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (board[r][c] === 0) {
          const ns = [1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
          for (let n of ns) {
            if (isValid(board, r, c, n)) {
              board[r][c] = n;
              if (fill(board)) return true;
              board[r][c] = 0;
            }
          }
          return false;
        }
      }
    }
    return true;
  })(b);
  return b;
}

function poke(full, diff) {
  const b = JSON.parse(JSON.stringify(full));
  const holes = diff === "easy" ? 14 : diff === "medium" ? 19 : 23;
  const coords = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) coords.push([r, c]);
  coords.sort(() => Math.random() - 0.5);
  let removed = 0;
  for (let [r, c] of coords) {
    if (removed >= holes) break;
    const temp = b[r][c];
    b[r][c] = 0;
    if (countSols(JSON.parse(JSON.stringify(b))) === 1) removed++;
    else b[r][c] = temp;
  }
  return b;
}

// --- State Management ---
let solvedGrid,
  initialBoard,
  currentBoard,
  notesBoard,
  historyStack = [];
let selectedIdx = null,
  seconds = 0,
  timer,
  gameOn = false,
  difficulty = "medium",
  isNotes = false,
  isBlinking = false;
let helpHighlights = false;
let errTimeouts = {};
let hintHighlightIdxs = [];
let hintSameNumberIdxs = [];
let currentHint = null;

const gridEl = document.getElementById("grid");
const timerEl = document.getElementById("timer");
const badgeEl = document.getElementById("hintBadge");
const hintTextEl = document.getElementById("hintText");
const resumeMod = document.getElementById("resumeModal");
const startMod = document.getElementById("startModal");
const endMod = document.getElementById("endModal");
const settingsMod = document.getElementById("settingsModal");
const highlightToggle = document.getElementById("highlightToggle");

// --- Analytics Tracking ---
function trackEvent(eventName, eventParams = {}) {
  if (typeof gtag !== 'undefined') {
    gtag('event', eventName, eventParams);
  }
}

// Track time spent periodically (every 30 seconds)
let timeTrackingInterval = null;
let sessionStartTime = Date.now();

function startTimeTracking() {
  if (timeTrackingInterval) clearInterval(timeTrackingInterval);
  sessionStartTime = Date.now();
  
  timeTrackingInterval = setInterval(() => {
    const timeSpent = Math.floor((Date.now() - sessionStartTime) / 1000);
    trackEvent('time_spent', {
      value: timeSpent,
      time_unit: 'seconds'
    });
  }, 30000); // Track every 30 seconds
}

function stopTimeTracking() {
  if (timeTrackingInterval) {
    clearInterval(timeTrackingInterval);
    timeTrackingInterval = null;
  }
}

// Track page view on load
if (typeof gtag !== 'undefined') {
  trackEvent('page_view');
  startTimeTracking();
}

function initGame(diff, replay = false) {
  difficulty = diff;
  document.getElementById("diffBadge").textContent = diff;
  if (!replay) {
    solvedGrid = genFull();
    initialBoard = poke(solvedGrid, diff);
  }
  currentBoard = JSON.parse(JSON.stringify(initialBoard));
  notesBoard = Array.from({ length: 6 }, () =>
    Array.from({ length: 6 }, () => [])
  );
  historyStack = [];
  Object.values(errTimeouts).forEach(clearTimeout);
  errTimeouts = {};
  selectedIdx = null;
  currentHint = null;
  clearHint();
  gameOn = false;
  isBlinking = false;
  resetClock();
  render();
  startMod.classList.add("hidden");
  endMod.classList.add("hidden");
  settingsMod.classList.add("hidden");

  // Save game state after initialization
  saveGameState();
  
  // Track game start (only for new games, not replays)
  if (!replay) {
    trackEvent('game_started', {
      difficulty: diff,
      game_type: '6x6_mini_sudoku'
    });
  }
}

function render() {
  gridEl.innerHTML = "";
  for (let i = 0; i < 36; i++) {
    const r = Math.floor(i / 6),
      c = i % 6,
      val = currentBoard[r][c],
      isGiven = initialBoard[r][c] !== 0;
    const cell = document.createElement("div");
    cell.className = "cell" + (isGiven ? " given" : " user-input");
    if (r === 1 || r === 3) cell.classList.add("grid-row-border-bottom");
    cell.dataset.index = i;

    if (val !== 0) cell.textContent = val;
    else {
      const nGrid = document.createElement("div");
      nGrid.className = "note-grid";
      for (let n = 1; n <= 6; n++) {
        const s = document.createElement("span");
        s.className = "note-num";
        if (notesBoard[r][c].includes(n)) s.textContent = n;
        nGrid.appendChild(s);
      }
      cell.appendChild(nGrid);
    }
    cell.onclick = () => {
      if (!isBlinking) {
        selectedIdx = i;
        clearHint(); // Interaction clears current hint highlighting
        render();
      }
    };
    gridEl.appendChild(cell);
  }
  if (selectedIdx !== null)
    highlight(Math.floor(selectedIdx / 6), selectedIdx % 6);
}

function highlight(r, c) {
  const val = currentBoard[r][c];
  Array.from(gridEl.children).forEach((el, idx) => {
    const row = Math.floor(idx / 6),
      col = idx % 6;

    if (idx === selectedIdx) {
      el.classList.add("selected");
    } else if (hintHighlightIdxs.includes(idx)) {
      el.classList.add("hint-depiction");
    } else if (hintSameNumberIdxs.includes(idx)) {
      el.classList.add("same-number");
    } else if (helpHighlights) {
      if (
        row === r ||
        col === c ||
        (Math.floor(row / 2) === Math.floor(r / 2) &&
          Math.floor(col / 3) === Math.floor(c / 3))
      ) {
        el.classList.add("highlighted");
      }
      if (val !== 0 && currentBoard[row][col] === val) {
        el.classList.add("same-number");
      }
    }
  });
}

function input(n) {
  if (selectedIdx === null || isBlinking) return;
  const r = Math.floor(selectedIdx / 6),
    c = selectedIdx % 6;
  if (initialBoard[r][c] !== 0) return;
  if (!gameOn) startClock();

  clearHint();

  historyStack.push({
    r,
    c,
    val: currentBoard[r][c],
    notes: JSON.parse(JSON.stringify(notesBoard[r][c])),
  });
  if (errTimeouts[selectedIdx]) clearTimeout(errTimeouts[selectedIdx]);

  if (isNotes && n !== 0) {
    const idx = notesBoard[r][c].indexOf(n);
    if (idx > -1) notesBoard[r][c].splice(idx, 1);
    else notesBoard[r][c].push(n);
    currentBoard[r][c] = 0;
  } else {
    // Allow execution when erasing (n === 0) even if cell is already 0, to clear notes
    if (currentBoard[r][c] === n && n !== 0) return;
    currentBoard[r][c] = n;
    // Clear notes when erasing (n === 0)
    if (n === 0) {
      notesBoard[r][c] = [];
    }
    if (n !== 0) {
      // Check if the user filled the hint cell with the correct value
      if (
        currentHint !== null &&
        r === currentHint.r &&
        c === currentHint.c &&
        n === currentHint.val
      ) {
        currentHint = null;
      }
      const cur = selectedIdx;
      errTimeouts[cur] = setTimeout(() => {
        const cell = gridEl.querySelector(`[data-index="${cur}"]`);
        if (
          cell &&
          currentBoard[r][c] !== solvedGrid[r][c] &&
          currentBoard[r][c] !== 0
        )
          cell.classList.add("error");
      }, 1000);
      checkComplete(r, c);
      checkWin();
    }
  }
  render();
  saveGameState();
}

function checkComplete(r, c) {
  const isDone = (arr) => !arr.includes(0) && new Set(arr).size === 6;
  let toBlink = [];
  if (isDone(currentBoard[r]))
    for (let i = 0; i < 6; i++) toBlink.push(r * 6 + i);
  const colV = currentBoard.map((row) => row[c]);
  if (isDone(colV)) for (let i = 0; i < 6; i++) toBlink.push(i * 6 + c);
  const br = Math.floor(r / 2) * 2,
    bc = Math.floor(c / 3) * 3;
  let bV = [],
    bI = [];
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) {
      bV.push(currentBoard[br + i][bc + j]);
      bI.push((br + i) * 6 + (bc + j));
    }
  if (isDone(bV)) toBlink.push(...bI);

  if (toBlink.length > 0) {
    setTimeout(() => {
      toBlink.forEach((idx) => {
        const el = gridEl.querySelector(`[data-index="${idx}"]`);
        if (el) {
          el.classList.remove("blink-success");
          void el.offsetWidth;
          el.classList.add("blink-success");
        }
      });
    }, 10);
  }
}

function checkWin() {
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 6; c++)
      if (currentBoard[r][c] === 0 || currentBoard[r][c] !== solvedGrid[r][c])
        return;
  gameOn = false;
  clearInterval(timer);
  isBlinking = true;
  
  // Track game completion
  const timeInSeconds = seconds;
  const minutes = Math.floor(timeInSeconds / 60);
  const secondsRemainder = timeInSeconds % 60;
  
  trackEvent('game_completed', {
    difficulty: difficulty,
    time_seconds: timeInSeconds,
    time_formatted: `${minutes}:${secondsRemainder.toString().padStart(2, '0')}`,
    game_type: '6x6_mini_sudoku'
  });
  
  setTimeout(() => {
    Array.from(gridEl.children).forEach((el) =>
      el.classList.add("blink-success")
    );
    setTimeout(() => {
      document.getElementById("finalTime").textContent = timerEl.textContent;
      endMod.classList.remove("hidden");
    }, 1000);
  }, 200);
}

function undo() {
  if (historyStack.length === 0) return;
  
  // Track undo usage
  trackEvent('undo_used', {
    difficulty: difficulty
  });
  
  const m = historyStack.pop();
  currentBoard[m.r][m.c] = m.val;
  notesBoard[m.r][m.c] = m.notes;
  selectedIdx = m.r * 6 + m.c;
  clearHint();
  render();
}

function getHint() {
  if (!gameOn) startClock();
  
  // Track hint usage
  const emptyCells = currentBoard.flat().filter(c => c === 0).length;
  const progress = Math.floor((36 - emptyCells) / 36 * 100);
  
  trackEvent('hint_used', {
    difficulty: difficulty,
    game_progress: progress + '%',
    empty_cells: emptyCells
  });

  let r, c, correctVal;

  // Check if there's an active hint that hasn't been filled yet
  if (
    currentHint !== null &&
    currentBoard[currentHint.r][currentHint.c] === 0
  ) {
    // Reuse the same hint
    r = currentHint.r;
    c = currentHint.c;
    correctVal = currentHint.val;
  } else {
    // Generate a new hint
    let es = [];
    for (let row = 0; row < 6; row++)
      for (let col = 0; col < 6; col++)
        if (currentBoard[row][col] === 0) es.push({ r: row, c: col });
    if (es.length === 0) return;

    const selected = es[Math.floor(Math.random() * es.length)];
    r = selected.r;
    c = selected.c;
    correctVal = solvedGrid[r][c];

    // Store the new hint
    currentHint = { r, c, val: correctVal };
  }

  hintHighlightIdxs = [];
  // Highlight Depiction: Row, Column, and Box
  for (let i = 0; i < 6; i++) hintHighlightIdxs.push(r * 6 + i);
  for (let i = 0; i < 6; i++) hintHighlightIdxs.push(i * 6 + c);
  const br = Math.floor(r / 2) * 2,
    bc = Math.floor(c / 3) * 3;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) hintHighlightIdxs.push((br + i) * 6 + (bc + j));

  // Highlight all cells containing the same number as the hint
  hintSameNumberIdxs = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      if (currentBoard[row][col] === correctVal) {
        hintSameNumberIdxs.push(row * 6 + col);
      }
    }
  }

  selectedIdx = r * 6 + c;

  hintTextEl.textContent = `Based on the depiction highlighted above, the only possible number for this cell is "${correctVal}".`;
  badgeEl.classList.remove("hidden");

  render();
}

function clearHint() {
  hintHighlightIdxs = [];
  hintSameNumberIdxs = [];
  badgeEl.classList.add("hidden");
  if (gridEl.children.length > 0) render();
}

function startClock() {
  gameOn = true;
  if (timer) clearInterval(timer);
  let saveCounter = 0;
  timer = setInterval(() => {
    seconds++;
    const m = Math.floor(seconds / 60)
        .toString()
        .padStart(2, "0"),
      s = (seconds % 60).toString().padStart(2, "0");
    timerEl.textContent = `${m}:${s}`;
    // Save game state every 5 seconds while timer is running
    saveCounter++;
    if (saveCounter >= 5) {
      saveGameState();
      saveCounter = 0;
    }
  }, 1000);
}
function saveGameState() {
  const gameState = {
    solvedGrid,
    initialBoard,
    currentBoard,
    notesBoard,
    difficulty,
    seconds,
    gameOn,
    currentHint,
  };
  try {
    localStorage.setItem("sudokuGameState", JSON.stringify(gameState));
  } catch (e) {
    console.error("Failed to save game state:", e);
  }
}

function loadGameState() {
  try {
    const saved = localStorage.getItem("sudokuGameState");
    if (!saved) return false;

    const gameState = JSON.parse(saved);

    // Validate that we have all required fields
    if (
      !gameState.solvedGrid ||
      !gameState.initialBoard ||
      !gameState.currentBoard ||
      !gameState.notesBoard
    ) {
      return false;
    }

    // Restore game state
    solvedGrid = gameState.solvedGrid;
    initialBoard = gameState.initialBoard;
    currentBoard = gameState.currentBoard;
    notesBoard = gameState.notesBoard;
    difficulty = gameState.difficulty || "medium";
    seconds = gameState.seconds || 0;
    gameOn = gameState.gameOn || false;
    currentHint = gameState.currentHint || null;

    // Update UI
    document.getElementById("diffBadge").textContent =
      difficulty.charAt(0).toUpperCase() + difficulty.slice(1);

    // Restore timer display
    const m = Math.floor(seconds / 60)
        .toString()
        .padStart(2, "0"),
      s = (seconds % 60).toString().padStart(2, "0");
    timerEl.textContent = `${m}:${s}`;

    // Restart timer if game was in progress
    if (gameOn) {
      startClock();
    }

    // Hide all modals (same as initGame does)
    startMod.classList.add("hidden");
    endMod.classList.add("hidden");
    settingsMod.classList.add("hidden");
    resumeMod.classList.add("hidden");

    // Render the board
    render();

    return true;
  } catch (e) {
    console.error("Failed to load game state:", e);
    return false;
  }
}

function hasSavedGameState() {
  try {
    const saved = localStorage.getItem("sudokuGameState");
    if (!saved) return false;

    const gameState = JSON.parse(saved);
    // Validate that we have all required fields
    if (
      !gameState.solvedGrid ||
      !gameState.initialBoard ||
      !gameState.currentBoard ||
      !gameState.notesBoard
    ) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function resetClock() {
  clearInterval(timer);
  seconds = 0;
  timerEl.textContent = "00:00";
}
function showStartModal() {
  clearInterval(timer);
  startMod.classList.remove("hidden");
  endMod.classList.add("hidden");
  settingsMod.classList.add("hidden");
  resumeMod.classList.add("hidden");
}
function showSettingsModal() {
  settingsMod.classList.remove("hidden");
}
function closeSettingsModal() {
  settingsMod.classList.add("hidden");
}

// --- Interaction Listeners ---
document
  .querySelectorAll(".difficulty-btn")
  .forEach((b) => (b.onclick = () => {
    // Track difficulty selection
    trackEvent('difficulty_selected', {
      difficulty: b.dataset.diff
    });
    initGame(b.dataset.diff);
  }));
document.getElementById("numpad").onclick = (e) => {
  const b = e.target.closest(".num-btn");
  if (!b) return;
  if (b.id === "eraseBtn") input(0);
  else if (b.id === "undoBtn") undo();
  else if (b.dataset.val) input(parseInt(b.dataset.val));
};
document.getElementById("hintBtn").onclick = getHint;
document.getElementById("notesToggleBtn").onclick = () => {
  isNotes = !isNotes;
  document
    .getElementById("notesToggleBtn")
    .classList.toggle("active-mode", isNotes);
  document.getElementById("notesStatus").textContent = isNotes
    ? "Notes ON"
    : "Notes OFF";
  
  // Track notes toggle
  trackEvent('notes_toggled', {
    enabled: isNotes,
    difficulty: difficulty
  });
};

document.getElementById("resetBtn").onclick = () => {
  // Track reset usage
  trackEvent('game_reset', {
    difficulty: difficulty,
    time_before_reset: seconds
  });
  
  initGame(difficulty, true);
};

document.getElementById("newGameTrigger").onclick = showStartModal;
document.getElementById("replayBtn").onclick = () => initGame(difficulty, true);
document.getElementById("checkBtn").onclick = () => {
  let errs = 0;
  Array.from(gridEl.children).forEach((el, idx) => {
    const r = Math.floor(idx / 6),
      c = idx % 6;
    if (currentBoard[r][c] !== 0 && currentBoard[r][c] !== solvedGrid[r][c]) {
      el.classList.add("error");
      errs++;
    }
  });
  
  // Track progress check
  trackEvent('progress_checked', {
    difficulty: difficulty,
    errors_found: errs,
    time_elapsed: seconds
  });
  
  if (errs === 0) {
    const btn = document.getElementById("checkBtn"),
      old = btn.textContent;
    btn.textContent = "All Good!";
    btn.style.backgroundColor = "#34eb77";
    setTimeout(() => {
      btn.textContent = old;
      btn.style.backgroundColor = "";
    }, 1500);
  }
};

window.addEventListener("keydown", (e) => {
  if (e.key >= "1" && e.key <= "6") input(parseInt(e.key));
  if (e.key === "Backspace" || e.key === "Delete") input(0);
  if (e.key === "z" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    undo();
  }
  if (selectedIdx !== null) {
    let r = Math.floor(selectedIdx / 6),
      c = selectedIdx % 6;
    if (e.key === "ArrowUp") r = Math.max(0, r - 1);
    if (e.key === "ArrowDown") r = Math.min(5, r + 1);
    if (e.key === "ArrowLeft") c = Math.max(0, c - 1);
    if (e.key === "ArrowRight") c = Math.min(5, c + 1);
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      selectedIdx = r * 6 + c;
      render();
    }
  }
});

highlightToggle.onchange = (e) => {
  helpHighlights = e.target.checked;
  render();
};

// Wire up resume modal buttons
document.getElementById("continueGameBtn").onclick = () => {
  resumeMod.classList.add("hidden");
  
  // Track resume game
  trackEvent('game_resumed', {});
  
  if (!loadGameState()) {
    // If load fails, show difficulty selection
    startMod.classList.remove("hidden");
  }
};

document.getElementById("startNewGameBtn").onclick = () => {
  resumeMod.classList.add("hidden");
  startMod.classList.remove("hidden");
  
  // Track new game selected from resume modal
  trackEvent('new_game_selected', {
    source: 'resume_modal'
  });
};

// Dynamic title rotation
const titleVariations = [
  "🧩 Mini Sudoku",
  "🎯 Puzzle Master",
  "🧠 Brain Teaser",
  "✨ Logic Challenge",
  "🎮 Sudoku Pro",
  "🔢 Number Puzzle",
  "🧩 Mini Sudoku",
  "⚡ Quick Solve",
  "🎯 Think Fast",
  "🧠 Mind Bender"
];

let titleIndex = 0;
function rotateTitle() {
  document.title = titleVariations[titleIndex];
  titleIndex = (titleIndex + 1) % titleVariations.length;
}

// Start title rotation every 2.5 seconds
setInterval(rotateTitle, 2500);

// Check if saved game exists on page load
if (hasSavedGameState()) {
  // Show resume modal
  resumeMod.classList.remove("hidden");
} else {
  // No saved game, show difficulty selection
  startMod.classList.remove("hidden");
}
