document.addEventListener('DOMContentLoaded', () => {
  const app = document.getElementById('app');
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = themeToggle.querySelector('.theme-icon');
  const wpmType = document.getElementById('wpmType');
  const wpmFixedGroup = document.getElementById('wpmFixedGroup');
  const wpmRangeGroup = document.getElementById('wpmRangeGroup');
  const wpmStepsGroup = document.getElementById('wpmStepsGroup');
  const wpmSteps = document.getElementById('wpmSteps');
  const stepsValue = document.getElementById('stepsValue');
  const wordsPerDisplay = document.getElementById('wordsPerDisplay');
  const wordsPerDisplayValue = document.getElementById('wordsPerDisplayValue');
  const strokeThickness = document.getElementById('strokeThickness');
  const strokeValue = document.getElementById('strokeValue');
  const fontSize = document.getElementById('fontSize');
  const fontSizeValue = document.getElementById('fontSizeValue');
  const startBtn = document.getElementById('startBtn');
  const textInput = document.getElementById('textInput');

  // Load saved settings
  chrome.storage.local.get(['theme', 'wpmType', 'wpmFixed', 'wpmFrom', 'wpmTo', 'wpmSteps', 'wordsPerDisplay', 'strokeThickness', 'fontSize', 'fontFamily', 'bgType', 'textInput'], (data) => {
    if (data.theme) {
      app.className = data.theme;
      themeIcon.innerHTML = data.theme === 'dark' ? '&#9788;' : '&#9790;';
    }
    if (data.wpmType) {
      wpmType.value = data.wpmType;
      toggleWpmInputs(data.wpmType);
    }
    if (data.wpmFixed) document.getElementById('wpmFixed').value = data.wpmFixed;
    if (data.wpmFrom) document.getElementById('wpmFrom').value = data.wpmFrom;
    if (data.wpmTo) document.getElementById('wpmTo').value = data.wpmTo;
    if (data.wpmSteps) {
      wpmSteps.value = data.wpmSteps;
      stepsValue.textContent = data.wpmSteps;
    }
    if (data.wordsPerDisplay) {
      wordsPerDisplay.value = data.wordsPerDisplay;
      wordsPerDisplayValue.textContent = data.wordsPerDisplay;
    }
    if (data.strokeThickness != null) {
      strokeThickness.value = data.strokeThickness;
      strokeValue.textContent = data.strokeThickness;
    }
    if (data.fontSize) {
      fontSize.value = data.fontSize;
      fontSizeValue.textContent = data.fontSize;
    }
    if (data.fontFamily) document.getElementById('fontFamily').value = data.fontFamily;
    if (data.bgType) document.getElementById('bgType').value = data.bgType;
    if (data.textInput) textInput.value = data.textInput;
  });

  // Theme toggle
  themeToggle.addEventListener('click', () => {
    const isDark = app.classList.contains('dark');
    app.className = isDark ? 'light' : 'dark';
    themeIcon.innerHTML = isDark ? '&#9790;' : '&#9788;';
    chrome.storage.local.set({ theme: app.className });
  });

  // WPM Type toggle
  wpmType.addEventListener('change', () => {
    toggleWpmInputs(wpmType.value);
  });

  function toggleWpmInputs(type) {
    if (type === 'fixed') {
      wpmFixedGroup.classList.remove('hidden');
      wpmRangeGroup.classList.add('hidden');
      wpmStepsGroup.classList.add('hidden');
    } else {
      // increasing or exponential both need range + steps
      wpmFixedGroup.classList.add('hidden');
      wpmRangeGroup.classList.remove('hidden');
      wpmStepsGroup.classList.remove('hidden');
    }
  }

  // Steps slider
  wpmSteps.addEventListener('input', () => {
    stepsValue.textContent = wpmSteps.value;
  });

  // Words per display slider
  wordsPerDisplay.addEventListener('input', () => {
    wordsPerDisplayValue.textContent = wordsPerDisplay.value;
  });

  // Stroke thickness slider
  strokeThickness.addEventListener('input', () => {
    strokeValue.textContent = strokeThickness.value;
  });

  // Font size slider
  fontSize.addEventListener('input', () => {
    fontSizeValue.textContent = fontSize.value;
  });

  // Start button
  startBtn.addEventListener('click', async () => {
    const text = textInput.value.trim();
    if (!text) {
      textInput.style.borderColor = '#f44336';
      textInput.placeholder = 'Please enter some text to read...';
      setTimeout(() => { textInput.style.borderColor = ''; }, 2000);
      return;
    }

    const settings = {
      theme: app.className,
      wpmType: wpmType.value,
      wpmFixed: parseInt(document.getElementById('wpmFixed').value) || 250,
      wpmFrom: parseInt(document.getElementById('wpmFrom').value) || 100,
      wpmTo: parseInt(document.getElementById('wpmTo').value) || 400,
      wpmSteps: parseInt(wpmSteps.value) || 4,
      wordsPerDisplay: parseInt(wordsPerDisplay.value) || 1,
      strokeThickness: parseFloat(strokeThickness.value) || 3,
      fontSize: parseInt(fontSize.value),
      fontFamily: document.getElementById('fontFamily').value,
      bgType: document.getElementById('bgType').value,
      textInput: text
    };

    // If page capture, request screenshot from background
    if (settings.bgType === 'page') {
      try {
        const response = await chrome.runtime.sendMessage({ action: 'captureTab' });
        if (response && response.dataUrl) {
          settings.pageCapture = response.dataUrl;
        }
      } catch (e) {
        console.warn('Page capture failed, using default background:', e);
        settings.bgType = 'default';
      }
    }

    // Save settings and open reader
    chrome.storage.local.set(settings, () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('reader.html') });
    });
  });
});
