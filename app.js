const canvas = document.getElementById('drawCanvas');
const ctx = canvas.getContext('2d', { desynchronized: true });
const resultMark = document.getElementById('resultMark');
const statusText = document.getElementById('statusText');
const questionText = document.getElementById('questionText');
const progressText = document.getElementById('progressText');
const actionBtn = document.getElementById('actionBtn');

let questions = [];
let currentIndex = 0;

let isDrawing = false;
let lastPos = null;
let strokes = [];
let currentStroke = [];

ctx.lineWidth = 14;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
ctx.strokeStyle = '#000000';

async function loadQuestions() {
  try {
    const res = await fetch('questions.json');
    questions = await res.json();
    showQuestion();
  } catch (e) {
    questionText.textContent = '問題データの読み込みに失敗しました';
  }
}

function showQuestion() {
  const q = questions[currentIndex];
  progressText.textContent = `第 ${currentIndex + 1} 問 / 全 ${questions.length} 問`;
  questionText.innerHTML = `${q.before}<span class="highlight">${q.targetKana}</span>${q.after}`;
  
  clearCanvas();
  actionBtn.textContent = '判定する';
  actionBtn.className = 'check';
  actionBtn.onclick = checkAnswer;
}

function fillWhiteBackground() {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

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
    if (s.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i++) {
      ctx.lineTo(s[i].x, s[i].y);
    }
    ctx.stroke();
  }
}

// 【新機能】書いた文字のバウンディングボックス（上下左右の端）を取得して正規化する
function getNormalizedCanvas(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const sCtx = sourceCanvas.getContext('2d');
  const imgData = sCtx.getImageData(0, 0, w, h).data;

  let minX = w, minY = h, maxX = 0, maxY = 0;
  let hasInk = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (imgData[idx] < 128) { // 黒い線があるピクセル
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        hasInk = true;
      }
    }
  }

  // 200x200の正方形に文字をピッタリ引き伸ばして配置する
  const normSize = 200;
  const normCanvas = document.createElement('canvas');
  normCanvas.width = normSize;
  normCanvas.height = normSize;
  const nCtx = normCanvas.getContext('2d');

  nCtx.fillStyle = '#ffffff';
  nCtx.fillRect(0, 0, normSize, normSize);

  if (hasInk) {
    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);
    const pad = 16; // 余白
    const targetSize = normSize - pad * 2;
    nCtx.drawImage(sourceCanvas, minX, minY, boxW, boxH, pad, pad, targetSize, targetSize);
  }
  return normCanvas;
}

// 位置・サイズ自動補正つきの判定処理
function checkAnswer() {
  if (strokes.length === 0) return;

  const targetKanji = questions[currentIndex].answer;

  // 1. お手本用のキャンバスを作成
  const refRawCanvas = document.createElement('canvas');
  refRawCanvas.width = canvas.width;
  refRawCanvas.height = canvas.height;
  const refRawCtx = refRawCanvas.getContext('2d');

  refRawCtx.fillStyle = '#ffffff';
  refRawCtx.fillRect(0, 0, refRawCanvas.width, refRawCanvas.height);
  refRawCtx.fillStyle = '#000000';
  refRawCtx.font = 'bold 420px "Hiragino Mincho ProN", "Yu Mincho", serif';
  refRawCtx.textAlign = 'center';
  refRawCtx.textBaseline = 'middle';
  refRawCtx.fillText(targetKanji, refRawCanvas.width / 2, refRawCanvas.height / 2);

  // 2. ユーザーの字とお手本の字を、両方とも「200x200の中央揃え」に自動補正
  const normUser = getNormalizedCanvas(canvas);
  const normRef = getNormalizedCanvas(refRawCanvas);

  const userImg = normUser.getContext('2d').getImageData(0, 0, 200, 200).data;
  const refImg = normRef.getContext('2d').getImageData(0, 0, 200, 200).data;

  let userBlack = 0;
  let refBlack = 0;
  let overlap = 0;

  const step = 8;
  for (let y = 0; y < 200; y += step) {
    for (let x = 0; x < 200; x += step) {
      const uHasInk = hasBlackPixel(userImg, 200, x, y, step);
      const rHasInk = hasBlackPixel(refImg, 200, x, y, step);
      if (uHasInk) userBlack++;
      if (rHasInk) refBlack++;
      if (uHasInk && rHasInk) overlap++;
    }
  }

  const precision = userBlack > 0 ? overlap / userBlack : 0;
  const recall = refBlack > 0 ? overlap / refBlack : 0;
  const score = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  // 正規化したため判定基準を少し引き上げ（0.48以上）
  if (score >= 0.48) {
    resultMark.textContent = '⭕';
    resultMark.style.color = 'rgba(255, 0, 0, 0.7)';
    statusText.textContent = `正解！（一致度：${Math.round(score * 100)}%）`;
    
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

loadQuestions();
