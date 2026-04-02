(() => {
  // ── DOM Elements ──
  const reader = document.getElementById('reader');
  const bgLayer = document.getElementById('bgLayer');
  const wordDisplay = document.getElementById('wordDisplay');
  const wpmIndicator = document.getElementById('wpmIndicator');
  const progressFill = document.getElementById('progressFill');
  const wordCount = document.getElementById('wordCount');
  const pauseBtn = document.getElementById('pauseBtn');
  const backBtn = document.getElementById('backBtn');
  const completeOverlay = document.getElementById('completeOverlay');
  const completeStats = document.getElementById('completeStats');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const recordCanvas = document.getElementById('recordCanvas');

  // ── State ──
  let words = [];
  let currentIndex = 0;
  let isPaused = false;
  let isComplete = false;
  let timer = null;
  let settings = {};

  // ── Recording State ──
  let mediaRecorder = null;
  let recordedChunks = [];
  let isRecording = false;
  let canvasCtx = null;
  let bgImage = null;
  let bgScrollY = 0;
  let animFrameId = null;

  // ── Init ──
  chrome.storage.local.get(null, (data) => {
    settings = data;
    if (!settings.textInput) {
      wordDisplay.textContent = 'No text provided';
      return;
    }

    // Apply theme
    reader.className = settings.theme || 'light';

    // Apply font
    wordDisplay.style.fontFamily = settings.fontFamily || "'Georgia', serif";
    wordDisplay.style.fontSize = (settings.fontSize || 36) + 'px';

    // Parse words
    words = settings.textInput.split(/\s+/).filter(w => w.length > 0);
    wordCount.textContent = `0 / ${words.length} words`;

    // Setup background
    setupBackground();

    // Setup recording
    setupRecording();

    // Start reading
    startReading();
  });

  // ── Background Setup ──
  function setupBackground() {
    if (settings.bgType === 'page' && settings.pageCapture) {
      reader.classList.add('page-bg-active');
      bgLayer.classList.add('page-capture');
      bgLayer.style.backgroundImage = `url(${settings.pageCapture})`;

      // Load image to get dimensions for scroll animation
      const img = new Image();
      img.onload = () => {
        bgImage = img;
        const scaledHeight = (img.height / img.width) * window.innerWidth;
        // Set animation duration based on image height - slow smooth scroll
        const scrollDuration = Math.max(30, scaledHeight / 30);
        bgLayer.style.animationDuration = scrollDuration + 's';
        bgLayer.style.backgroundSize = '100% auto';
      };
      img.src = settings.pageCapture;
    }
  }

  // ── Get current chunk of words ──
  function getCurrentChunk() {
    const count = settings.wordsPerDisplay || 1;
    return words.slice(currentIndex, currentIndex + count).join(' ');
  }

  // ── Recording Setup (9:16 short-form) ──
  function setupRecording() {
    // 9:16 mobile short-form ratio
    const canvasW = 1080;
    const canvasH = 1920;
    recordCanvas.width = canvasW;
    recordCanvas.height = canvasH;
    recordCanvas.style.width = canvasW + 'px';
    recordCanvas.style.height = canvasH + 'px';
    canvasCtx = recordCanvas.getContext('2d');

    try {
      const stream = recordCanvas.captureStream(30);
      mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp9',
        videoBitsPerSecond: 2500000
      });
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunks.push(e.data);
      };
      mediaRecorder.start(100);
      isRecording = true;

      // Start render loop
      renderFrame();
    } catch (e) {
      console.warn('Recording not available:', e);
      // Try vp8 fallback
      try {
        const stream = recordCanvas.captureStream(30);
        mediaRecorder = new MediaRecorder(stream, {
          mimeType: 'video/webm',
          videoBitsPerSecond: 2500000
        });
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) recordedChunks.push(e.data);
        };
        mediaRecorder.start(100);
        isRecording = true;
        renderFrame();
      } catch (e2) {
        console.warn('Recording fallback also failed:', e2);
      }
    }
  }

  // ── Wrap text into lines that fit within maxWidth ──
  function wrapText(ctx, text, maxWidth) {
    const allWords = text.split(' ');
    const lines = [];
    let line = '';
    for (const word of allWords) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // ── Draw outlined text (stroke + fill) centered ──
  function drawOutlinedText(ctx, text, x, y, strokeW, fillColor) {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fillColor;
    ctx.fillText(text, x, y);
  }

  // ── Canvas Render Loop (9:16 short-form) ──
  function renderFrame() {
    if (!canvasCtx) return;

    const w = recordCanvas.width;
    const h = recordCanvas.height;
    const isDark = (settings.theme || 'light') === 'dark';

    // Background
    if (settings.bgType === 'page' && bgImage) {
      canvasCtx.filter = 'blur(20px)';
      const scaledH = (bgImage.height / bgImage.width) * w;
      const yOffset = bgScrollY % scaledH;
      canvasCtx.drawImage(bgImage, 0, -yOffset, w, scaledH);
      canvasCtx.drawImage(bgImage, 0, -yOffset + scaledH, w, scaledH);
      if (-yOffset + scaledH < h) {
        canvasCtx.drawImage(bgImage, 0, -yOffset + scaledH * 2, w, scaledH);
      }
      canvasCtx.filter = 'none';
      bgScrollY += 1;
    } else {
      canvasCtx.fillStyle = isDark ? '#000000' : '#ffffff';
      canvasCtx.fillRect(0, 0, w, h);
    }

    const strokeW = settings.strokeThickness != null ? settings.strokeThickness : 3;
    // Scale stroke for 1080px canvas
    const canvasStroke = strokeW * 3;

    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'middle';

    // WPM indicator
    const currentWpm = getCurrentWpm();
    const wpmColor = getWpmColor(currentWpm);
    canvasCtx.font = '900 72px Roboto, sans-serif';
    drawOutlinedText(canvasCtx, `${currentWpm} WPM`, w / 2, h / 2 - 300, Math.max(6, canvasStroke * 1.2), wpmColor);

    // Current words (multi-word with wrapping)
    if (currentIndex < words.length) {
      const fontSize = Math.round((settings.fontSize || 36) * 2.5); // scale for 1080 canvas
      const fontFamily = settings.fontFamily || "'Georgia', serif";
      canvasCtx.font = `900 ${fontSize}px ${fontFamily}`;

      const chunk = getCurrentChunk();
      const maxWidth = w * 0.85;
      const lines = wrapText(canvasCtx, chunk, maxWidth);
      const lineHeight = fontSize * 1.3;
      const totalH = lines.length * lineHeight;
      const startY = h / 2 - totalH / 2 + lineHeight / 2;

      for (let i = 0; i < lines.length; i++) {
        const ly = startY + i * lineHeight;
        drawOutlinedText(canvasCtx, lines[i], w / 2, ly, canvasStroke * 2, '#ffffff');
      }
    }

    // Progress bar
    const wpd = settings.wordsPerDisplay || 1;
    const progress = words.length > 0 ? Math.min(1, (currentIndex + wpd) / words.length) : 0;
    const barY = h - 100;
    const barX = w * 0.1;
    const barW = w * 0.8;
    canvasCtx.fillStyle = isDark ? '#333333' : '#e0e0e8';
    canvasCtx.fillRect(barX, barY, barW, 8);
    canvasCtx.fillStyle = '#4285f4';
    canvasCtx.fillRect(barX, barY, barW * progress, 8);

    // Word count
    canvasCtx.font = '36px Roboto, sans-serif';
    const endIdx = Math.min(currentIndex + wpd, words.length);
    drawOutlinedText(canvasCtx, `${endIdx} / ${words.length} words`, w / 2, h - 50, 4, isDark ? '#888888' : '#666680');

    if (isRecording) {
      animFrameId = requestAnimationFrame(renderFrame);
    }
  }

  // ── WPM Color by Speed ──
  function getWpmColor(wpm) {
    if (wpm <= 100) return '#4caf50';       // green
    if (wpm <= 200) return '#2196f3';       // blue
    if (wpm <= 300) return '#ff9800';       // orange
    if (wpm <= 400) return '#f44336';       // red
    if (wpm <= 500) return '#e91e63';       // pink
    if (wpm <= 600) return '#9c27b0';       // purple
    return '#6a1b9a';                        // deep purple (700+)
  }

  // ── WPM Calculation ──
  function getCurrentWpm() {
    if (settings.wpmType === 'fixed') {
      return settings.wpmFixed || 250;
    }

    const from = settings.wpmFrom || 100;
    const to = settings.wpmTo || 400;
    const steps = settings.wpmSteps || 4;
    const total = words.length;

    if (settings.wpmType === 'exponential') {
      // Exponential: front-loaded acceleration then plateau
      // With N steps: first half of steps cover 3/10 of words,
      // next 3/10 steps cover next 3/10 of words, remaining steps cover 4/10
      const halfSteps = Math.ceil(steps / 2);           // steps for first phase
      const phase2Steps = Math.max(1, Math.floor(steps * 0.3)); // steps for second phase
      const phase3Steps = Math.max(1, steps - halfSteps - phase2Steps); // remaining steps

      const phase1Words = Math.floor(total * 0.3);       // 3/10 of words
      const phase2Words = Math.floor(total * 0.3);       // 3/10 of words
      const phase3Words = total - phase1Words - phase2Words; // 4/10 of words

      let seg, segSteps;
      if (currentIndex < phase1Words) {
        // Phase 1: rapid acceleration over 3/10 of text using half the steps
        const segSize = Math.max(1, Math.ceil(phase1Words / halfSteps));
        seg = Math.min(halfSteps - 1, Math.floor(currentIndex / segSize));
        segSteps = steps - 1;
      } else if (currentIndex < phase1Words + phase2Words) {
        // Phase 2: slower acceleration over next 3/10
        const posInPhase = currentIndex - phase1Words;
        const segSize = Math.max(1, Math.ceil(phase2Words / phase2Steps));
        seg = halfSteps + Math.min(phase2Steps - 1, Math.floor(posInPhase / segSize));
        segSteps = steps - 1;
      } else {
        // Phase 3: plateau at max WPM for remaining 4/10
        seg = steps - 1;
        segSteps = steps - 1;
      }

      const stepIncrement = (to - from) / segSteps;
      return Math.round(from + seg * stepIncrement);
    }

    // Linear increasing mode: N steps
    const segSize = Math.ceil(total / steps);
    const seg = Math.min(steps - 1, Math.floor(currentIndex / segSize));
    const stepIncrement = (to - from) / (steps - 1);
    return Math.round(from + seg * stepIncrement);
  }

  function getIntervalMs() {
    const wpm = getCurrentWpm();
    return 60000 / wpm;
  }

  // ── Reading Engine ──
  function startReading() {
    currentIndex = 0;
    isPaused = false;
    isComplete = false;
    completeOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    pauseBtn.textContent = 'Pause';
    showNextWord();
  }

  function showNextWord() {
    if (isPaused || isComplete) return;

    if (currentIndex >= words.length) {
      onComplete();
      return;
    }

    const wpd = settings.wordsPerDisplay || 1;
    const chunk = getCurrentChunk();
    const currentWpm = getCurrentWpm();

    // Update display
    wordDisplay.textContent = chunk;
    wpmIndicator.textContent = `${currentWpm} WPM`;
    wpmIndicator.style.color = getWpmColor(currentWpm);

    const endIdx = Math.min(currentIndex + wpd, words.length);
    wordCount.textContent = `${endIdx} / ${words.length} words`;

    // Apply stroke thickness from settings
    const stroke = settings.strokeThickness != null ? settings.strokeThickness : 3;
    wordDisplay.style.webkitTextStroke = `${stroke}px #000000`;
    wordDisplay.style.paintOrder = 'stroke fill';
    wordDisplay.style.color = '#ffffff';
    progressFill.style.width = `${(endIdx / words.length) * 100}%`;

    currentIndex += wpd;

    // Schedule next chunk
    timer = setTimeout(showNextWord, getIntervalMs());
  }

  function onComplete() {
    isComplete = true;
    clearTimeout(timer);
    const avgWpm = settings.wpmType === 'fixed'
      ? (settings.wpmFixed || 250)
      : `${settings.wpmFrom || 100}-${settings.wpmTo || 400}`;
    completeStats.textContent = `${words.length} words at ${avgWpm} WPM`;
    completeOverlay.classList.remove('hidden');

    // Stop recording
    stopRecording();
  }

  function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      isRecording = false;
      cancelAnimationFrame(animFrameId);
      mediaRecorder.stop();
    }
  }

  // ── Pause / Resume ──
  function togglePause() {
    if (isComplete) return;

    isPaused = !isPaused;

    if (isPaused) {
      clearTimeout(timer);
      pauseBtn.textContent = 'Resume';
      pauseOverlay.classList.remove('hidden');
    } else {
      pauseBtn.textContent = 'Pause';
      pauseOverlay.classList.add('hidden');
      showNextWord();
    }
  }

  // ── Download Video ──
  function downloadVideo() {
    if (recordedChunks.length === 0) {
      alert('No recording available. Please try again.');
      return;
    }

    // Make sure recording is stopped
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      isRecording = false;
      cancelAnimationFrame(animFrameId);
      mediaRecorder.stop();
    }

    // Small delay to ensure all chunks are collected
    setTimeout(() => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wpm-reader-${Date.now()}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  // ── Go Back ──
  function goBack() {
    stopRecording();
    clearTimeout(timer);
    window.close();
  }

  // ── Event Listeners ──
  // Keyboard
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (isComplete) return;
      togglePause();
    }
  });

  // Top bar buttons
  pauseBtn.addEventListener('click', togglePause);
  backBtn.addEventListener('click', goBack);

  // Complete overlay buttons
  document.getElementById('restartBtn').addEventListener('click', () => {
    recordedChunks = [];
    setupRecording();
    startReading();
  });
  document.getElementById('completeBackBtn').addEventListener('click', goBack);
  document.getElementById('downloadBtn').addEventListener('click', downloadVideo);

  // Pause overlay buttons
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('pauseRestartBtn').addEventListener('click', () => {
    recordedChunks = [];
    setupRecording();
    startReading();
  });
  document.getElementById('pauseBackBtn').addEventListener('click', goBack);
  document.getElementById('pauseDownloadBtn').addEventListener('click', downloadVideo);
})();
