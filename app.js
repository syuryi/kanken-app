const canvas = document.getElementById('drawCanvas');
const ctx = canvas.getContext('2d', { desynchronized: true });
const resultMark = document.getElementById('resultMark');
const statusText = document.getElementById('statusText');
const questionText = document.getElementById('questionText');
const progressText = document.getElementById('progressText');
const actionBtn = document.getElementById('actionBtn');

let questions = [];
let currentIndex = 0;
let isAnswered = false;

let isDrawing = false;
let lastPos = null;
let strokes = [];
let currentStroke = [];

// 初期設定
ctx.lineWidth = 14;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
ctx.strokeStyle = '#000000';

// questions.json を読み込む
async function loadQuestions() {
  try {
    const res = await fetch('questions.json');
    questions = await res.json();
    showQuestion();
  } catch (e) {
    questionText.textContent = '問題データの読み込みに失敗しました';
  }
}

// 現在の問題を画面に表示
function showQuestion() {
  const q = questions[currentIndex];
  progressText.textContent = `第 ${currentIndex + 1} 問 / 全 ${questions.length} 問`;
  questionText.innerHTML = `${q.before}<span class="highlight">${q.targetKana}</span>${q.after}`;
  
  clearCanvas();
  isAnswered = false;
  actionBtn.textContent = '判定する';
  actionBtn.className = 'check';
  actionBtn.onclick = checkAnswer;
}

function fillWhiteBackground() {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// Apple Pencil 描画処理
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  isDrawing = true;
  const pos = getPos(e);
  lastPos = pos;
  currentStroke = [pos];
});

canvas.addEventListener('pointermove', (e) => {
  e.preventDefault();
  if (!isDrawing) return;

  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  ctx.beginPath();
  ctx.moveTo(lastPos.x, lastPos.y);

  for (const ev of events) {
    const pos = getPos(ev);
    ctx.lineTo(pos.x, pos.y);
    currentStroke.push(pos);
    lastPos = pos;
  }
  ctx.stroke();
});

canvas.addEventListener('pointerup', (e) => {
  e.preventDefault();
  if (!isDrawing) return;
  isDrawing = false;
  if (currentStroke.length > 0) {
    strokes.push(currentStroke);
  }
});

function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * 2,
    y: (e.clientY - rect.top) * 2
  };
}

function undoStroke() {
  strokes.pop();
  redraw();
  resultMark.style.display = 'none';
  statusText.textContent = '';
}

function clearCanvas() {
  strokes = [];
  redraw();
  resultMark.style.display = 'none';
  statusText.textContent = '';
}

function redraw() {
  fillWhiteBackground();
  for (const s of strokes) {
    if (s.x.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i++) {
      ctx.lineTo(s[i].x, s[i].y);
    }
    ctx.stroke();
  }
}

// 判定処理
function checkAnswer() {
  if (strokes.length === 0) return;

  const targetKanji = questions[currentIndex].answer;

  const refCanvas = document.createElement('canvas');
  refCanvas.width = canvas.width;
  refCanvas.height = canvas.height;
  const refCtx = refCanvas.getContext('2d');

  refCtx.fillStyle = '#ffffff';
  refCtx.fillRect(0, 0, refCanvas.width, refCanvas.height);
  refCtx.fillStyle = '#000000';
  refCtx.font = 'bold 420px "Hiragino Mincho ProN", "Yu Mincho", serif';
  refCtx.textAlign = 'center';
  refCtx.textBaseline = 'middle';
  refCtx.fillText(targetKanji, refCanvas.width / 2, refCanvas.height / 2);

  const userImg = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const refImg = refCtx.getImageData(0, 0, refCanvas.width, refCanvas.height).data;

  let userBlack = 0;
  let refBlack = 0;
  let overlap = 0;

  const step = 10;
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const uHasInk = hasBlackPixel(userImg, canvas.width, x, y, step);
      const rHasInk = hasBlackPixel(refImg, refCanvas.width, x, y, step);
      if (uHasInk) userBlack++;
      if (rHasInk) refBlack++;
      if (uHasInk && rHasInk) overlap++;
    }
  }

  const precision = userBlack > 0 ? overlap / userBlack : 0;
  const recall = refBlack > 0 ? overlap / refBlack : 0;
  const score = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  if (score >= 0.42) {
    resultMark.textContent = '⭕';
    resultMark.style.color = 'rgba(255, 0, 0, 0.7)';
    statusText.textContent = `正解！（一致度：${Math.round(score * 100)}%）`;
    
    // 正解したらボタンを「次の問題へ」に切り替える
    actionBtn.textContent = '次の問題へ ▶';
    actionBtn.className = 'next';
    actionBtn.onclick = nextQuestion;
  } else {
    resultMark.textContent = '❌';
    resultMark.style.color = 'rgba(0, 0, 255, 0.7)';
    statusText.textContent = `不正解（一致度：${Math.round(score * 100)}%）`;
  }
  resultMark.style.display = 'block';
}

function nextQuestion() {
  currentIndex++;
  if (currentIndex >= questions.length) {
    alert('全問クリアです！最初に戻ります。');
    currentIndex = 0;
  }
  showQuestion();
}

function hasBlackPixel(data, width, startX, startY, size) {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const idx = ((startY + dy) * width + (startX + dx)) * 4;
      if (data[idx] < 128) return true;
    }
  }
  return false;
}

// アプリ起動時に問題を読み込む
loadQuestions();
