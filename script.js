const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const PREVIEW_BLOCK = 24;
const LINE_POINTS = [0, 100, 300, 500, 800];
const LINES_PER_LEVEL = 5;
const LANDING_EFFECT_MS = 180;
const LINE_CLEAR_EFFECT_MS = 240;

const COLORS = {
  I: "#33d6c4",
  J: "#4f7cff",
  L: "#ff9b3f",
  O: "#f4d348",
  S: "#62d26f",
  T: "#b86dff",
  Z: "#ff6262",
};

const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
};

const boardCanvas = document.querySelector("#board");
const boardContext = boardCanvas.getContext("2d");
const holdCanvas = document.querySelector("#hold");
const holdContext = holdCanvas.getContext("2d");
const nextCanvas = document.querySelector("#next");
const nextContext = nextCanvas.getContext("2d");
const scoreElement = document.querySelector("#score");
const linesElement = document.querySelector("#lines");
const levelElement = document.querySelector("#level");
const overlay = document.querySelector("#overlay");
const overlayTitle = document.querySelector("#overlay-title");
const overlayCopy = document.querySelector("#overlay-copy");
const startButton = document.querySelector("#start-button");
const pauseButton = document.querySelector("#pause-button");
const touchControls = document.querySelector(".touch-controls");

let board = createBoard();
let bag = [];
let activePiece = null;
let nextPiece = null;
let holdPiece = null;
let canHold = true;
let score = 0;
let lines = 0;
let level = 1;
let dropCounter = 0;
let lastTime = 0;
let running = false;
let paused = false;
let gameOver = false;
let landingEffects = [];
let lineClearEffects = [];

function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function refillBag() {
  const pieces = Object.keys(SHAPES);
  for (let i = pieces.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  bag.push(...pieces);
}

function takeFromBag() {
  if (bag.length === 0) refillBag();
  return bag.pop();
}

function makePiece(type) {
  const matrix = SHAPES[type].map((row) => [...row]);
  return {
    type,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: type === "I" ? -1 : 0,
  };
}

function resetGame() {
  board = createBoard();
  bag = [];
  score = 0;
  lines = 0;
  level = 1;
  holdPiece = null;
  canHold = true;
  activePiece = makePiece(takeFromBag());
  nextPiece = makePiece(takeFromBag());
  dropCounter = 0;
  lastTime = 0;
  running = true;
  paused = false;
  gameOver = false;
  landingEffects = [];
  lineClearEffects = [];
  overlay.classList.add("hidden");
  updateStats();
  draw();
}

function rotateMatrix(matrix, direction) {
  const size = matrix.length;
  const rotated = Array.from({ length: size }, () => Array(size).fill(0));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (direction > 0) {
        rotated[x][size - 1 - y] = matrix[y][x];
      } else {
        rotated[size - 1 - x][y] = matrix[y][x];
      }
    }
  }
  return rotated;
}

function collides(piece, offsetX = 0, offsetY = 0, matrix = piece.matrix) {
  for (let y = 0; y < matrix.length; y += 1) {
    for (let x = 0; x < matrix[y].length; x += 1) {
      if (!matrix[y][x]) continue;

      const nextX = piece.x + x + offsetX;
      const nextY = piece.y + y + offsetY;
      if (nextX < 0 || nextX >= COLS || nextY >= ROWS) return true;
      if (nextY >= 0 && board[nextY][nextX]) return true;
    }
  }
  return false;
}

function getPieceCells(piece) {
  const cells = [];
  piece.matrix.forEach((row, y) => {
    row.forEach((cell, x) => {
      const boardY = piece.y + y;
      if (cell && boardY >= 0) {
        cells.push({
          x: piece.x + x,
          y: boardY,
          type: piece.type,
        });
      }
    });
  });
  return cells;
}

function mergePiece() {
  const landedCells = getPieceCells(activePiece);
  activePiece.matrix.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (cell && activePiece.y + y >= 0) {
        board[activePiece.y + y][activePiece.x + x] = activePiece.type;
      }
    });
  });
  addLandingEffect(landedCells);
}

function clearLines() {
  const fullRows = [];
  for (let y = ROWS - 1; y >= 0; y -= 1) {
    if (board[y].every(Boolean)) {
      fullRows.push(y);
    }
  }

  if (fullRows.length === 0) return;

  addLineClearEffect(fullRows);

  const fullRowSet = new Set(fullRows);
  const remainingRows = board.filter((_, y) => !fullRowSet.has(y));
  const newRows = Array.from({ length: fullRows.length }, () => Array(COLS).fill(null));
  board = [...newRows, ...remainingRows];

  lines += fullRows.length;
  level = Math.floor(lines / LINES_PER_LEVEL) + 1;
  score += LINE_POINTS[fullRows.length] * level;
  updateStats();
}

function spawnNextPiece() {
  activePiece = nextPiece;
  activePiece.x = Math.floor((COLS - activePiece.matrix[0].length) / 2);
  activePiece.y = activePiece.type === "I" ? -1 : 0;
  nextPiece = makePiece(takeFromBag());
  canHold = true;

  if (collides(activePiece)) {
    endGame();
  }
}

function movePiece(offsetX, offsetY) {
  if (!running || paused || gameOver) return false;
  if (!collides(activePiece, offsetX, offsetY)) {
    activePiece.x += offsetX;
    activePiece.y += offsetY;
    draw();
    return true;
  }
  return false;
}

function dropPiece() {
  if (!movePiece(0, 1)) {
    mergePiece();
    clearLines();
    spawnNextPiece();
    draw();
  }
  dropCounter = 0;
}

function hardDrop() {
  if (!running || paused || gameOver) return;
  let distance = 0;
  while (!collides(activePiece, 0, 1)) {
    activePiece.y += 1;
    distance += 1;
  }
  score += distance * 2;
  updateStats();
  dropPiece();
}

function softDrop() {
  if (movePiece(0, 1)) {
    score += 1;
    updateStats();
  }
}

function rotatePiece(direction) {
  if (!running || paused || gameOver || activePiece.type === "O") return;
  const rotated = rotateMatrix(activePiece.matrix, direction);
  const kicks = [0, -1, 1, -2, 2];

  for (const kick of kicks) {
    if (!collides(activePiece, kick, 0, rotated)) {
      activePiece.x += kick;
      activePiece.matrix = rotated;
      draw();
      return;
    }
  }
}

function holdCurrentPiece() {
  if (!running || paused || gameOver || !canHold) return;
  const currentType = activePiece.type;

  if (holdPiece) {
    activePiece = makePiece(holdPiece.type);
    holdPiece = makePiece(currentType);
  } else {
    holdPiece = makePiece(currentType);
    spawnNextPiece();
  }

  canHold = false;
  draw();
}

function getDropInterval() {
  return Math.max(70, 760 - (level - 1) * 85);
}

function update(time = 0) {
  if (!running) return;
  const delta = time - lastTime;
  lastTime = time;

  if (!paused && !gameOver) {
    dropCounter += delta;
    if (dropCounter > getDropInterval()) {
      dropPiece();
    }
  }

  draw();
  requestAnimationFrame(update);
}

function updateStats() {
  scoreElement.textContent = score.toLocaleString("ja-JP");
  linesElement.textContent = lines.toString();
  levelElement.textContent = level.toString();
}

function drawCell(context, x, y, size, color) {
  context.fillStyle = color;
  context.fillRect(x * size, y * size, size, size);
  context.fillStyle = "rgba(255, 255, 255, 0.22)";
  context.fillRect(x * size + 2, y * size + 2, size - 4, 4);
  context.strokeStyle = "rgba(0, 0, 0, 0.32)";
  context.lineWidth = 2;
  context.strokeRect(x * size + 1, y * size + 1, size - 2, size - 2);
}

function drawBoardBackground() {
  boardContext.fillStyle = "#090d10";
  boardContext.fillRect(0, 0, boardCanvas.width, boardCanvas.height);
  boardContext.strokeStyle = "rgba(255, 255, 255, 0.055)";
  boardContext.lineWidth = 1;

  for (let x = 0; x <= COLS; x += 1) {
    boardContext.beginPath();
    boardContext.moveTo(x * BLOCK, 0);
    boardContext.lineTo(x * BLOCK, ROWS * BLOCK);
    boardContext.stroke();
  }

  for (let y = 0; y <= ROWS; y += 1) {
    boardContext.beginPath();
    boardContext.moveTo(0, y * BLOCK);
    boardContext.lineTo(COLS * BLOCK, y * BLOCK);
    boardContext.stroke();
  }
}

function drawMatrix(context, matrix, originX, originY, size, type) {
  matrix.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (cell) {
        drawCell(context, originX + x, originY + y, size, COLORS[type]);
      }
    });
  });
}

function drawGhost() {
  const ghost = { ...activePiece, matrix: activePiece.matrix };
  while (!collides(ghost, 0, 1)) ghost.y += 1;

  boardContext.globalAlpha = 0.22;
  drawMatrix(boardContext, ghost.matrix, ghost.x, ghost.y, BLOCK, ghost.type);
  boardContext.globalAlpha = 1;
}

function drawPreview(context, canvas, piece) {
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#202a30";
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (!piece) return;

  const matrix = piece.matrix;
  const width = matrix[0].length;
  const height = matrix.length;
  const originX = Math.floor((canvas.width / PREVIEW_BLOCK - width) / 2);
  const originY = Math.floor((canvas.height / PREVIEW_BLOCK - height) / 2);
  drawMatrix(context, matrix, originX, originY, PREVIEW_BLOCK, piece.type);
}

function addLandingEffect(cells) {
  const start = performance.now();
  landingEffects.push(...cells.map((cell) => ({ ...cell, start })));
}

function addLineClearEffect(rows) {
  const start = performance.now();
  lineClearEffects.push(...rows.map((y) => ({ y, start })));
}

function drawLandingEffects(now) {
  landingEffects = landingEffects.filter((effect) => now - effect.start < LANDING_EFFECT_MS);

  landingEffects.forEach((effect) => {
    const progress = (now - effect.start) / LANDING_EFFECT_MS;
    const inset = Math.max(0, 5 - progress * 5);
    const alpha = 0.42 * (1 - progress);

    boardContext.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    boardContext.fillRect(
      effect.x * BLOCK + inset,
      effect.y * BLOCK + inset,
      BLOCK - inset * 2,
      BLOCK - inset * 2,
    );

    boardContext.strokeStyle = `rgba(244, 197, 66, ${0.78 * (1 - progress)})`;
    boardContext.lineWidth = 2;
    boardContext.strokeRect(
      effect.x * BLOCK + 2,
      effect.y * BLOCK + 2,
      BLOCK - 4,
      BLOCK - 4,
    );
  });
}

function drawLineClearEffects(now) {
  lineClearEffects = lineClearEffects.filter((effect) => now - effect.start < LINE_CLEAR_EFFECT_MS);

  lineClearEffects.forEach((effect) => {
    const progress = (now - effect.start) / LINE_CLEAR_EFFECT_MS;
    const sweepWidth = boardCanvas.width * progress;
    const alpha = 0.7 * (1 - progress);

    boardContext.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    boardContext.fillRect(0, effect.y * BLOCK, boardCanvas.width, BLOCK);

    boardContext.fillStyle = `rgba(244, 197, 66, ${0.84 * (1 - progress)})`;
    boardContext.fillRect(0, effect.y * BLOCK, sweepWidth, BLOCK);
  });
}

function draw() {
  const now = performance.now();

  drawBoardBackground();

  board.forEach((row, y) => {
    row.forEach((type, x) => {
      if (type) drawCell(boardContext, x, y, BLOCK, COLORS[type]);
    });
  });

  if (activePiece && !gameOver) {
    drawGhost();
    drawMatrix(
      boardContext,
      activePiece.matrix,
      activePiece.x,
      activePiece.y,
      BLOCK,
      activePiece.type,
    );
  }

  drawLandingEffects(now);
  drawLineClearEffects(now);
  drawPreview(holdContext, holdCanvas, holdPiece);
  drawPreview(nextContext, nextCanvas, nextPiece);
}

function togglePause() {
  if (!running || gameOver) return;
  paused = !paused;
  pauseButton.textContent = paused ? "Resume" : "Pause";
  overlayTitle.textContent = "PAUSED";
  overlayCopy.textContent = "Pauseで再開";
  startButton.textContent = "Resume";
  overlay.classList.toggle("hidden", !paused);
}

function endGame() {
  gameOver = true;
  running = false;
  overlayTitle.textContent = "GAME OVER";
  overlayCopy.textContent = `${score.toLocaleString("ja-JP")} points`;
  startButton.textContent = "Restart";
  pauseButton.textContent = "Pause";
  overlay.classList.remove("hidden");
}

function startOrRestart() {
  resetGame();
  requestAnimationFrame(update);
}

function runAction(action) {
  if (action === "start") {
    startOrRestart();
    return;
  }

  if (action === "pause") {
    togglePause();
    return;
  }

  if (!running || paused || gameOver) return;

  if (action === "left") movePiece(-1, 0);
  if (action === "right") movePiece(1, 0);
  if (action === "down") softDrop();
  if (action === "rotate-right") rotatePiece(1);
  if (action === "rotate-left") rotatePiece(-1);
  if (action === "hard-drop") hardDrop();
  if (action === "hold") holdCurrentPiece();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (!running || gameOver || paused)) {
    if (paused) togglePause();
    else {
      startOrRestart();
    }
    return;
  }

  if (event.key.toLowerCase() === "p") {
    togglePause();
    return;
  }

  if (!running || paused || gameOver) return;

  if (event.key === "ArrowLeft") movePiece(-1, 0);
  if (event.key === "ArrowRight") movePiece(1, 0);
  if (event.key === "ArrowDown") softDrop();
  if (event.key === "ArrowUp" || event.key.toLowerCase() === "x") rotatePiece(1);
  if (event.key.toLowerCase() === "z") rotatePiece(-1);
  if (event.code === "Space") {
    event.preventDefault();
    hardDrop();
  }
  if (event.key.toLowerCase() === "c") holdCurrentPiece();
});

startButton.addEventListener("click", () => {
  if (paused) {
    togglePause();
    return;
  }
  startOrRestart();
});

pauseButton.addEventListener("click", togglePause);

["contextmenu", "selectstart", "dragstart"].forEach((eventName) => {
  touchControls.addEventListener(eventName, (event) => event.preventDefault());
});

touchControls.addEventListener("pointerdown", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  event.preventDefault();
  button.setPointerCapture(event.pointerId);
  button.classList.add("is-pressed");

  const action = button.dataset.action;
  runAction(action);

  let repeatInterval = null;
  let repeatDelay = null;

  const stopPress = () => {
    if (repeatDelay) window.clearTimeout(repeatDelay);
    if (repeatInterval) window.clearInterval(repeatInterval);
    button.classList.remove("is-pressed");
    button.removeEventListener("pointerup", stopPress);
    button.removeEventListener("pointercancel", stopPress);
    button.removeEventListener("pointerleave", stopPress);
  };

  button.addEventListener("pointerup", stopPress);
  button.addEventListener("pointercancel", stopPress);
  button.addEventListener("pointerleave", stopPress);

  if (action !== "left" && action !== "right" && action !== "down") return;

  repeatDelay = window.setTimeout(() => {
    repeatInterval = window.setInterval(() => runAction(action), action === "down" ? 55 : 95);
  }, 220);
});

overlay.classList.remove("hidden");
draw();
