(() => {
  "use strict";

  const game = document.querySelector("[data-runner]");
  if (!game) return;

  const canvas = game.querySelector("[data-runner-canvas]");
  const context = canvas && canvas.getContext("2d");
  const elements = {
    score: game.querySelector("[data-runner-score]"),
    best: game.querySelector("[data-runner-best]"),
    lives: game.querySelector("[data-runner-lives]"),
    cardCount: game.querySelector("[data-runner-card-count]"),
    sound: game.querySelector("[data-runner-sound]"),
    pause: game.querySelector("[data-runner-pause]"),
    overlay: game.querySelector("[data-runner-overlay]"),
    overlayTitle: game.querySelector("[data-runner-overlay-title]"),
    overlayMessage: game.querySelector("[data-runner-overlay-message]"),
    overlayStats: game.querySelector("[data-runner-overlay-stats]"),
    start: game.querySelector("[data-runner-start]"),
    restart: game.querySelector("[data-runner-restart]"),
    notification: game.querySelector("[data-runner-notification]"),
    damageAlert: game.querySelector("[data-runner-damage-alert]"),
    unlockBanner: game.querySelector("[data-runner-unlock-banner]"),
    unlockLabel: game.querySelector("[data-runner-unlock-label]")
  };
  const runnerSection = game.closest(".runner-section");
  const cards = runnerSection ? Array.from(runnerSection.querySelectorAll("[data-runner-card]")) : [];
  const missingElements = Object.entries({ canvas, context, ...elements })
    .filter(([, element]) => !element)
    .map(([name]) => name);

  if (missingElements.length || cards.length === 0) {
    console.error("Skill Sprint could not start because required game elements are missing.", missingElements);
    return;
  }

  const lifeHearts = Array.from(elements.lives.querySelectorAll("[data-life-heart]"));
  const maxLives = lifeHearts.length;
  if (maxLives === 0) {
    console.error("Skill Sprint could not start because its life-heart indicators are missing.");
    return;
  }

  const bestScoreKey = "nigar-portfolio-skill-sprint-best";
  const STAGE_SPEED_INCREMENT = 0.035;
  const MAX_STAGE_SPEED_BONUS = 0.14;
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  const symbols = [
    { text: "∑", x: 0.12, y: 0.25, speed: 0.012, size: 30 },
    { text: "π", x: 0.28, y: 0.52, speed: 0.018, size: 22 },
    { text: "∫", x: 0.76, y: 0.32, speed: 0.014, size: 28 },
    { text: "∞", x: 0.9, y: 0.58, speed: 0.01, size: 25 },
    { text: "√", x: 0.65, y: 0.18, speed: 0.016, size: 20 },
    { text: "Δ", x: 0.42, y: 0.68, speed: 0.011, size: 24 }
  ];
  const skyline = [0.16, 0.28, 0.19, 0.34, 0.22, 0.27, 0.15, 0.31, 0.2, 0.25, 0.17, 0.3];
  const obstacles = [];
  const nodes = [];
  const particles = [];
  const afterimages = [];
  const scorePopups = [];
  const player = {
    lane: 1,
    targetLane: 1,
    jumpHeight: 0,
    jumpVelocity: 0,
    ducking: false,
    invulnerable: 0,
    tilt: 0,
    runCycle: 0,
    trailTimer: 0
  };

  let state = "ready";
  let reducedMotion = reducedMotionQuery.matches;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let distance = 0;
  let careerDistance = 0;
  let careerPoints = 0;
  let stageSpeedBonus = 0;
  let bonusScore = 0;
  let comboCount = 0;
  let comboTimer = 0;
  let lives = maxLives;
  let bestScore = readBestScore();
  let audioContext = null;
  let soundEnabled = false;
  let obstacleTimer = 1.65;
  let nodeTimer = 0.8;
  let roadOffset = 0;
  let elapsedTime = 0;
  let notificationTimer = 0;
  let damageAlertTimer = 0;
  let damageFeedbackTimer = 0;
  let unlockBannerTimer = 0;
  let frameHandle = 0;
  let lastFrameTime = 0;
  let landingWave = null;

  function readBestScore() {
    try {
      const saved = Number(window.localStorage.getItem(bestScoreKey));
      return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;
    } catch (error) {
      console.warn("Skill Sprint could not read the saved best score; this run will still work.", error);
      return 0;
    }
  }

  function saveBestScore() {
    try {
      window.localStorage.setItem(bestScoreKey, String(bestScore));
    } catch (error) {
      console.warn("Skill Sprint could not save the best score in this browser.", error);
    }
  }

  function currentScore() {
    return Math.floor(distance) + bonusScore;
  }

  function updateSoundButton() {
    if (!AudioContextConstructor) {
      elements.sound.textContent = "Sound unavailable";
      elements.sound.setAttribute("aria-label", "Game sounds are unavailable in this browser");
      elements.sound.disabled = true;
      return;
    }

    elements.sound.textContent = soundEnabled ? "Sound on" : "Sound off";
    elements.sound.setAttribute("aria-pressed", String(soundEnabled));
    elements.sound.setAttribute("aria-label", soundEnabled ? "Turn game sounds off" : "Turn game sounds on");
  }

  function toggleSound() {
    if (!AudioContextConstructor) return;
    if (soundEnabled) {
      soundEnabled = false;
      updateSoundButton();
      return;
    }

    try {
      if (!audioContext) audioContext = new AudioContextConstructor();
    } catch (error) {
      console.warn("Skill Sprint could not create game audio in this browser.", error);
      notify("Game sound could not be enabled in this browser.");
      return;
    }

    soundEnabled = true;
    updateSoundButton();
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => {
        console.warn("Skill Sprint could not resume game audio.", error);
        soundEnabled = false;
        updateSoundButton();
        notify("Game sound could not be enabled. You can try again.");
      });
    }
  }

  function scheduleTone(frequency, delay, duration, waveform, volume) {
    if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
    const startTime = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  function playSound(effect, multiplier) {
    if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
    if (effect === "pickup") {
      scheduleTone(620 + Math.min(multiplier, 5) * 35, 0, 0.11, "sine", 0.022);
      if (multiplier > 1) scheduleTone(910, 0.07, 0.13, "sine", 0.018);
    } else if (effect === "unlock") {
      [523, 659, 784, 988].forEach((frequency, index) => {
        scheduleTone(frequency, index * 0.085, 0.18, "sine", 0.024);
      });
    } else if (effect === "hit") {
      scheduleTone(145, 0, 0.2, "triangle", 0.03);
    }
  }

  function unlockedCardCount() {
    return cards.filter((card) => card.classList.contains("is-unlocked")).length;
  }

  function updateHud() {
    const score = currentScore();
    bestScore = Math.max(bestScore, score);
    elements.score.textContent = String(score);
    elements.best.textContent = String(bestScore);
    elements.lives.setAttribute("aria-label", `${lives} of ${maxLives} lives remaining`);
    lifeHearts.forEach((heart, index) => {
      const isFull = index < lives;
      heart.textContent = isFull ? "♥" : "♡";
      heart.classList.toggle("is-full", isFull);
      heart.classList.toggle("is-empty", !isFull);
    });
    elements.cardCount.textContent = `${unlockedCardCount()} / ${cards.length}`;
  }

  function notify(message) {
    window.clearTimeout(notificationTimer);
    elements.notification.textContent = message;
    elements.notification.hidden = false;
    notificationTimer = window.setTimeout(() => {
      elements.notification.hidden = true;
    }, 2500);
  }

  function showUnlockBanner() {
    window.clearTimeout(unlockBannerTimer);
    elements.unlockLabel.textContent = `Card ${unlockedCardCount()} Unlocked`;
    elements.unlockBanner.hidden = false;
    unlockBannerTimer = window.setTimeout(() => {
      elements.unlockBanner.hidden = true;
      elements.unlockLabel.textContent = "";
    }, 4200);
  }

  function clearUnlockBanner() {
    window.clearTimeout(unlockBannerTimer);
    elements.unlockBanner.hidden = true;
    elements.unlockLabel.textContent = "";
  }

  function clearDamageFeedback() {
    window.clearTimeout(damageAlertTimer);
    window.clearTimeout(damageFeedbackTimer);
    elements.damageAlert.hidden = true;
    elements.damageAlert.textContent = "";
    game.classList.remove("is-damaged");
    lifeHearts.forEach((heart) => heart.classList.remove("is-losing"));
  }

  function showDamageAlert(obstacleType) {
    window.clearTimeout(damageAlertTimer);
    const advice = obstacleType === "gate"
      ? "Duck or change lanes."
      : obstacleType === "block"
        ? "Change lanes to avoid the ERR block."
        : "Jump or change lanes.";
    elements.damageAlert.textContent = `-1 Life · ${advice}`;
    elements.damageAlert.hidden = false;
    damageAlertTimer = window.setTimeout(() => {
      elements.damageAlert.hidden = true;
      elements.damageAlert.textContent = "";
    }, 1700);
  }

  function animateLostHeart() {
    const heart = lifeHearts[lives];
    if (!heart) return;
    heart.classList.remove("is-losing");
    if (!reducedMotion) void heart.offsetWidth;
    heart.classList.add("is-losing");
    window.setTimeout(() => heart.classList.remove("is-losing"), 620);
  }

  function triggerDamageFeedback() {
    window.clearTimeout(damageFeedbackTimer);
    game.classList.remove("is-damaged");
    if (!reducedMotion) void game.offsetWidth;
    game.classList.add("is-damaged");
    damageFeedbackTimer = window.setTimeout(() => {
      game.classList.remove("is-damaged");
    }, reducedMotion ? 650 : 620);
  }

  function lockCards() {
    cards.forEach((card) => {
      card.classList.remove("is-unlocked");
      card.classList.add("is-locked");
      const stateLabel = card.querySelector("[data-runner-card-state]");
      const copy = card.querySelector("[data-runner-card-copy]");
      const pointsRequired = Number(card.dataset.unlockPoints);
      const distanceRequired = Number(card.dataset.unlockDistance).toLocaleString("en-US");
      stateLabel.textContent = `Locked · ${pointsRequired} points or ${distanceRequired} m`;
      copy.hidden = true;
    });
  }

  function checkCardUnlocks() {
    cards.forEach((card) => {
      if (card.classList.contains("is-unlocked")) return;

      const pointThreshold = Number(card.dataset.unlockPoints);
      const distanceThreshold = Number(card.dataset.unlockDistance);
      if (careerPoints < pointThreshold && careerDistance < distanceThreshold) return;

      card.classList.remove("is-locked");
      card.classList.add("is-unlocked");
      card.querySelector("[data-runner-card-state]").textContent = "Unlocked";
      card.querySelector("[data-runner-card-copy]").hidden = false;
      stageSpeedBonus = Math.min(MAX_STAGE_SPEED_BONUS, stageSpeedBonus + STAGE_SPEED_INCREMENT);
      showUnlockBanner();
      playSound("unlock", 1);
    });
    updateHud();
  }

  function setOverlay(title, message, buttonText, statsText) {
    elements.overlayTitle.textContent = title;
    elements.overlayMessage.textContent = message;
    elements.start.textContent = buttonText;
    elements.overlayStats.textContent = statsText || "";
    elements.overlayStats.hidden = !statsText;
    elements.overlay.hidden = state === "running";
    elements.pause.disabled = state !== "running";
    elements.restart.hidden = state !== "paused";
    game.dataset.state = state;
  }

  function resetRun() {
    distance = 0;
    careerDistance = 0;
    careerPoints = 0;
    bonusScore = 0;
    comboCount = 0;
    comboTimer = 0;
    elapsedTime = 0;
    lives = maxLives;
    obstacleTimer = 1.65;
    nodeTimer = 0.8;
    stageSpeedBonus = 0;
    obstacles.length = 0;
    nodes.length = 0;
    particles.length = 0;
    scorePopups.length = 0;
    landingWave = null;
    player.lane = 1;
    player.targetLane = 1;
    player.jumpHeight = 0;
    player.jumpVelocity = 0;
    player.ducking = false;
    player.invulnerable = 0;
    player.tilt = 0;
    player.runCycle = 0;
    player.trailTimer = 0;
    afterimages.length = 0;
    window.clearTimeout(notificationTimer);
    elements.notification.hidden = true;
    elements.notification.textContent = "";
    clearUnlockBanner();
    clearDamageFeedback();
    lockCards();
    const duckButton = game.querySelector('[data-runner-action="duck"]');
    if (duckButton) duckButton.setAttribute("aria-pressed", "false");
    updateHud();
  }

  function startRun() {
    if (state === "ready" || state === "gameover") resetRun();
    state = "running";
    setOverlay("", "", "", "");
    lastFrameTime = performance.now();
    game.focus({ preventScroll: true });
    ensureAnimation();
  }

  function restartRun() {
    resetRun();
    state = "running";
    setOverlay("", "", "", "");
    lastFrameTime = performance.now();
    game.focus({ preventScroll: true });
    ensureAnimation();
  }

  function pauseRun() {
    if (state !== "running") return;
    state = "paused";
    setOverlay("Run paused", "Take a breather. Your progress is waiting.", "Resume", "");
    elements.start.focus();
  }

  function finishRun() {
    state = "gameover";
    bestScore = Math.max(bestScore, currentScore());
    saveBestScore();
    const stats = `Score ${currentScore()} · Distance ${Math.floor(distance)} m · Cards ${unlockedCardCount()} / ${cards.length}`;
    setOverlay("Run over", "The track can wait. Ready to try another route?", "Restart", stats);
    updateHud();
    elements.start.focus();
  }

  function moveLane(direction) {
    const previousLane = player.targetLane;
    player.targetLane = Math.max(0, Math.min(2, player.targetLane + direction));
    if (player.targetLane === previousLane) return;
    player.tilt = direction * 0.2;
    createBurst(laneCenter(previousLane, height * 0.88), height * 0.88, "#83eaff", 5);
  }

  function jump() {
    if (state !== "running" || player.jumpHeight > 0 || player.jumpVelocity > 0 || player.ducking) return;
    player.jumpVelocity = height * 1.55;
  }

  function setDucking(pressed) {
    player.ducking = pressed;
    if (pressed && player.jumpHeight > 0) {
      player.jumpVelocity = Math.min(player.jumpVelocity, -height * 2.8);
    }
    const duckButton = game.querySelector('[data-runner-action="duck"]');
    if (duckButton) duckButton.setAttribute("aria-pressed", String(pressed));
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    const isArrow = event.key.startsWith("Arrow");
    const isButton = event.target instanceof HTMLButtonElement;

    if (state === "running" && (isArrow || event.code === "Space")) {
      event.preventDefault();
    }

    if (event.repeat) return;
    if (state === "running" && event.code === "Space" && isButton) {
      event.target.click();
      return;
    }
    if (event.code === "Space" && !isButton && state !== "running") {
      event.preventDefault();
      startRun();
      return;
    }
    if (state !== "running" || (event.code === "Space" && isButton)) return;

    if (key === "arrowleft" || key === "a") moveLane(-1);
    else if (key === "arrowright" || key === "d") moveLane(1);
    else if (event.code === "Space" || key === "arrowup" || key === "w") jump();
    else if (key === "arrowdown" || key === "s") setDucking(true);
  }

  function onKeyUp(event) {
    const key = event.key.toLowerCase();
    if (key === "arrowdown" || key === "s") setDucking(false);
  }

  function addActionButtons() {
    game.querySelectorAll("[data-runner-action]").forEach((button) => {
      const action = button.dataset.runnerAction;
      if (action === "duck") {
        button.addEventListener("pointerdown", (event) => {
          if (state !== "running") return;
          event.preventDefault();
          setDucking(true);
          button.setPointerCapture(event.pointerId);
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach((eventName) => {
          button.addEventListener(eventName, () => setDucking(false));
        });
        button.addEventListener("click", (event) => {
          if (event.detail !== 0 || state !== "running") return;
          setDucking(true);
          window.setTimeout(() => setDucking(false), 420);
        });
        return;
      }

      button.addEventListener("click", () => {
        if (state !== "running") return;
        if (action === "left") moveLane(-1);
        else if (action === "right") moveLane(1);
        else if (action === "jump") jump();
      });
    });
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (state !== "running") draw(0);
  }

  function trackEdges(y) {
    const horizon = height * 0.27;
    const ground = height * 0.9;
    const depth = Math.max(0, Math.min(1, (y - horizon) / (ground - horizon)));
    const halfWidth = width * (0.12 + depth * 0.34);
    return { left: width / 2 - halfWidth, right: width / 2 + halfWidth };
  }

  function laneCenter(lane, y) {
    const edges = trackEdges(y);
    return edges.left + ((edges.right - edges.left) * (lane + 0.5)) / 3;
  }

  function depthY(depth) {
    return height * (0.27 + depth * 0.63);
  }

  function drawBackground(dt) {
    const sky = context.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#071b38");
    sky.addColorStop(0.54, "#123b67");
    sky.addColorStop(1, "#0b2545");
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);

    const glow = context.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, width * 0.55);
    glow.addColorStop(0, "rgba(97, 207, 255, 0.2)");
    glow.addColorStop(1, "rgba(97, 207, 255, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);

    const horizon = height * 0.29;
    skyline.forEach((ratio, index) => {
      const x = (width / skyline.length) * index;
      const buildingWidth = width / skyline.length + 2;
      const buildingHeight = height * ratio * 0.45;
      context.fillStyle = index % 2 ? "rgba(7, 26, 54, 0.68)" : "rgba(9, 36, 70, 0.82)";
      context.fillRect(x, horizon - buildingHeight, buildingWidth, buildingHeight);
      context.fillStyle = "rgba(110, 211, 255, 0.2)";
      for (let row = 0; row < 3; row += 1) {
        const windowY = horizon - buildingHeight + 9 + row * 11;
        if (windowY < horizon - 3) context.fillRect(x + 5, windowY, 2, 3);
      }
    });

    symbols.forEach((symbol) => {
      if (!reducedMotion && state === "running") {
        symbol.y += symbol.speed * dt;
        if (symbol.y > 0.76) symbol.y = 0.12;
      }
      context.fillStyle = "rgba(166, 230, 255, 0.2)";
      context.font = `${Math.max(14, symbol.size * (width / 960))}px Georgia, serif`;
      context.fillText(symbol.text, width * symbol.x, height * symbol.y);
    });
  }

  function drawTrack(dt) {
    const horizon = height * 0.27;
    const ground = height * 0.9;
    const top = trackEdges(horizon);
    const bottom = trackEdges(ground);
    const road = context.createLinearGradient(0, horizon, 0, ground);
    road.addColorStop(0, "#132e50");
    road.addColorStop(1, "#07182f");
    context.beginPath();
    context.moveTo(top.left, horizon);
    context.lineTo(top.right, horizon);
    context.lineTo(bottom.right, ground);
    context.lineTo(bottom.left, ground);
    context.closePath();
    context.fillStyle = road;
    context.fill();

    context.save();
    context.beginPath();
    context.moveTo(top.left, horizon);
    context.lineTo(top.right, horizon);
    context.lineTo(bottom.right, ground);
    context.lineTo(bottom.left, ground);
    context.closePath();
    context.clip();

    if (state === "running" && !reducedMotion) {
      roadOffset = (roadOffset + dt * (0.34 + Math.min(distance / 5000, 0.22))) % 1;
    }
    for (let index = 0; index < 9; index += 1) {
      const depth = (index / 9 + roadOffset) % 1;
      const y = horizon + (ground - horizon) * depth;
      const edges = trackEdges(y);
      context.strokeStyle = `rgba(93, 204, 255, ${0.08 + depth * 0.2})`;
      context.lineWidth = 0.6 + depth * 1.4;
      context.beginPath();
      context.moveTo(edges.left, y);
      context.lineTo(edges.right, y);
      context.stroke();
    }

    for (let lane = 1; lane < 3; lane += 1) {
      const topX = top.left + ((top.right - top.left) * lane) / 3;
      const bottomX = bottom.left + ((bottom.right - bottom.left) * lane) / 3;
      context.beginPath();
      context.setLineDash([height * 0.045, height * 0.035]);
      context.lineDashOffset = -roadOffset * height * 0.16;
      context.moveTo(topX, horizon);
      context.lineTo(bottomX, ground);
      context.strokeStyle = "rgba(134, 219, 255, 0.35)";
      context.lineWidth = 1.3;
      context.stroke();
    }
    context.setLineDash([]);
    context.restore();

    context.strokeStyle = "rgba(104, 221, 255, 0.8)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(top.left, horizon);
    context.lineTo(bottom.left, ground);
    context.moveTo(top.right, horizon);
    context.lineTo(bottom.right, ground);
    context.stroke();
  }

  function createBurst(x, y, color, count) {
    if (reducedMotion) return;
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count + Math.random() * 0.35;
      const speed = 26 + Math.random() * 70;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.34 + Math.random() * 0.3,
        maxLife: 0.64,
        color,
        radius: 1.5 + Math.random() * 2.8
      });
    }
  }

  function spawnObstacleWave() {
    const nearLanes = new Set(obstacles.filter((item) => item.depth < 0.48).map((item) => item.lane));
    const availableLanes = [0, 1, 2].filter((lane) => !nearLanes.has(lane));
    const openLaneSlots = Math.max(0, 2 - nearLanes.size);
    if (!availableLanes.length || openLaneSlots === 0) return;

    const desiredCount = Math.random() < 0.28 ? 2 : 1;
    const count = Math.min(desiredCount, availableLanes.length, openLaneSlots);
    const types = ["barrier", "gate", "block"];
    for (let index = 0; index < count; index += 1) {
      const laneIndex = Math.floor(Math.random() * availableLanes.length);
      const lane = availableLanes.splice(laneIndex, 1)[0];
      obstacles.push({
        lane,
        depth: 0,
        type: types[Math.floor(Math.random() * types.length)],
        glitchSeed: Math.random() * Math.PI * 2,
        resolved: false
      });
    }
  }

  function spawnNodeLine() {
    const nearLanes = new Set(obstacles.filter((item) => item.depth < 0.22).map((item) => item.lane));
    const availableLanes = [0, 1, 2].filter((lane) => !nearLanes.has(lane));
    if (!availableLanes.length) return;

    const lane = availableLanes[Math.floor(Math.random() * availableLanes.length)];
    const count = Math.random() < 0.55 ? 3 : 1;
    for (let index = 0; index < count; index += 1) {
      nodes.push({
        lane,
        depth: -index * 0.075,
        lift: count === 3 && index === 1 ? 0.12 : 0,
        collected: false
      });
    }
  }

  function collectNode(node, x, y) {
    node.collected = true;
    careerPoints += 1;
    comboCount = comboTimer > 0 ? comboCount + 1 : 1;
    comboTimer = 2.4;
    const multiplier = Math.min(comboCount, 5);
    bonusScore += 10 * multiplier;
    scorePopups.push({
      x,
      y: y - height * 0.045,
      life: reducedMotion ? 0.55 : 0.9,
      maxLife: reducedMotion ? 0.55 : 0.9,
      multiplier
    });
    createBurst(x, y, "#ffd166", 12);
    playSound("pickup", multiplier);
    checkCardUnlocks();
  }

  function resolveObstacle(item, x, y) {
    if (item.resolved || item.depth < 0.91 || item.depth > 1.025) return;
    if (Math.abs(player.lane - item.lane) > 0.34) return;

    let hit = true;
    if (item.type === "barrier") hit = player.jumpHeight < height * 0.115;
    else if (item.type === "gate") hit = !player.ducking || player.jumpHeight > height * 0.055;
    if (!hit) {
      item.resolved = true;
      return;
    }

    item.resolved = true;
    if (player.invulnerable > 0) return;
    lives = Math.max(0, lives - 1);
    player.invulnerable = 1.15;
    createBurst(x, y, "#ffb8cb", 9);
    playSound("hit", 1);
    updateHud();
    animateLostHeart();
    showDamageAlert(item.type);
    triggerDamageFeedback();
    if (lives === 0) finishRun();
  }

  function update(dt) {
    const metersPerSecond = (17.5 + Math.min(distance * 0.0065, 11)) * (1 + stageSpeedBonus);
    distance += metersPerSecond * dt;
    careerDistance += metersPerSecond * dt;
    if (!reducedMotion) elapsedTime += dt;
    if (comboTimer > 0) {
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer === 0) comboCount = 0;
    }
    player.lane += (player.targetLane - player.lane) * (reducedMotion ? 1 : 1 - Math.exp(-17 * dt));
    player.tilt *= Math.exp(-8 * dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (!reducedMotion) player.runCycle += dt * (7 + Math.min(distance / 1200, 3));

    if (player.jumpHeight > 0 || player.jumpVelocity > 0) {
      player.jumpHeight += player.jumpVelocity * dt;
      player.jumpVelocity -= height * 4.9 * dt;
      if (player.jumpHeight <= 0) {
        player.jumpHeight = 0;
        player.jumpVelocity = 0;
        const x = laneCenter(player.lane, height * 0.88);
        landingWave = { x, life: reducedMotion ? 0.12 : 0.42, maxLife: reducedMotion ? 0.12 : 0.42 };
        createBurst(x, height * 0.88, "#a9edff", 6);
      }
    }

    const switchingLane = Math.abs(player.targetLane - player.lane) > 0.025;
    const airborne = player.jumpHeight > height * 0.015;
    if (!reducedMotion && (switchingLane || airborne)) {
      player.trailTimer -= dt;
      if (player.trailTimer <= 0) {
        const groundY = height * 0.88;
        const x = laneCenter(player.lane, groundY);
        const direction = Math.sign(player.targetLane - player.lane);
        afterimages.push({
          x: x - direction * height * 0.025,
          y: groundY - player.jumpHeight + height * 0.015,
          cycle: player.runCycle,
          ducking: player.ducking,
          jumping: airborne,
          tilt: player.tilt,
          life: 0.22,
          maxLife: 0.22
        });
        player.trailTimer = 0.065;
      }
    } else {
      player.trailTimer = 0;
    }

    const worldSpeed = (0.39 + Math.min(distance / 1500, 1) * 0.15) * (1 + stageSpeedBonus);
    obstacleTimer -= dt;
    nodeTimer -= dt;
    if (obstacleTimer <= 0) {
      spawnObstacleWave();
      obstacleTimer = Math.max(1.45, 1.9 - distance / 8000) + Math.random() * 0.28;
    }
    if (nodeTimer <= 0) {
      spawnNodeLine();
      nodeTimer = 1.25 + Math.random() * 0.4;
    }

    obstacles.forEach((item) => {
      item.depth += worldSpeed * dt;
      const y = depthY(item.depth);
      resolveObstacle(item, laneCenter(item.lane, y), y);
    });
    if (state !== "running") return;
    nodes.forEach((node) => {
      node.depth += worldSpeed * dt;
      if (node.collected || node.depth < 0.9 || node.depth > 1.025) return;
      if (Math.abs(player.lane - node.lane) > 0.34) return;
      if (node.lift > 0 && player.jumpHeight < height * 0.055) return;
      collectNode(node, laneCenter(node.lane, depthY(node.depth)), depthY(node.depth) - node.lift * height);
    });

    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 90 * dt;
      if (particle.life <= 0) particles.splice(index, 1);
    }
    for (let index = afterimages.length - 1; index >= 0; index -= 1) {
      afterimages[index].life -= dt;
      if (afterimages[index].life <= 0) afterimages.splice(index, 1);
    }
    for (let index = scorePopups.length - 1; index >= 0; index -= 1) {
      scorePopups[index].life -= dt;
      if (scorePopups[index].life <= 0) scorePopups.splice(index, 1);
    }
    obstacles.splice(0, obstacles.length, ...obstacles.filter((item) => item.depth < 1.1));
    nodes.splice(0, nodes.length, ...nodes.filter((node) => !node.collected && node.depth < 1.1));
    if (landingWave) {
      landingWave.life -= dt;
      if (landingWave.life <= 0) landingWave = null;
    }
    checkCardUnlocks();
    updateHud();
  }

  function drawNode(node) {
    if (node.depth < 0) return;
    const y = depthY(node.depth) - node.lift * height;
    const x = laneCenter(node.lane, depthY(node.depth));
    const scale = 0.45 + node.depth * 0.85;
    const radius = Math.max(3, height * 0.018 * scale);
    context.save();
    context.shadowColor = "#ffd166";
    context.shadowBlur = 18 * scale;
    const orb = context.createRadialGradient(x - radius * 0.35, y - radius * 0.4, 1, x, y, radius);
    orb.addColorStop(0, "#fff5d5");
    orb.addColorStop(0.55, "#ffd166");
    orb.addColorStop(1, "#f5b700");
    context.fillStyle = orb;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#f5b700";
    context.lineWidth = Math.max(1, 2 * scale);
    context.beginPath();
    context.arc(x, y, radius * 1.7, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "rgba(255, 255, 255, 0.92)";
    context.beginPath();
    context.arc(x - radius * 0.28, y - radius * 0.3, Math.max(1, radius * 0.22), 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawObstacle(item) {
    if (item.depth < 0) return;
    const y = depthY(item.depth);
    const x = laneCenter(item.lane, y);
    const scale = 0.38 + item.depth * 0.85;
    const laneWidth = (trackEdges(y).right - trackEdges(y).left) / 3;
    const obstacleWidth = laneWidth * 0.62;
    const baseY = y - height * 0.015;
    const color = item.type === "gate" ? "#73d9fa" : item.type === "block" ? "#ffb1c7" : "#ffd58a";
    context.save();
    context.globalAlpha = 0.52;
    context.fillStyle = "rgba(2, 10, 25, 0.82)";
    context.shadowColor = "#020a19";
    context.shadowBlur = 9 * scale;
    context.beginPath();
    context.ellipse(x, baseY + height * 0.006, obstacleWidth * 0.56, Math.max(2, height * 0.012 * scale), 0, 0, Math.PI * 2);
    context.fill();
    context.restore();

    context.save();
    context.shadowColor = color;
    context.shadowBlur = 10 * scale;
    context.fillStyle = color;

    if (item.type === "gate") {
      const frameHeight = height * 0.2 * scale;
      const gapHeight = height * 0.075 * scale;
      const beamHeight = height * 0.022 * scale;
      const postWidth = obstacleWidth * 0.13;
      const left = x - obstacleWidth / 2;
      const topY = baseY - frameHeight;
      const postBottom = baseY - gapHeight;
      const beam = context.createLinearGradient(0, topY, 0, topY + beamHeight);
      beam.addColorStop(0, "#e1fbff");
      beam.addColorStop(0.45, "#70dafa");
      beam.addColorStop(1, "#1c628e");
      context.shadowColor = "#63dcff";
      context.shadowBlur = 13 * scale;
      context.fillStyle = "#12304c";
      context.fillRect(left, topY, obstacleWidth, beamHeight);
      context.fillStyle = beam;
      context.fillRect(left, topY, obstacleWidth, beamHeight);
      context.fillStyle = "#3784a8";
      context.fillRect(left + 2 * scale, topY + beamHeight, postWidth, postBottom - topY - beamHeight);
      context.fillRect(left + obstacleWidth - postWidth - 2 * scale, topY + beamHeight, postWidth, postBottom - topY - beamHeight);
      context.fillStyle = "#143652";
      context.fillRect(left + postWidth * 0.38, topY + beamHeight, postWidth * 0.45, postBottom - topY - beamHeight);
      context.fillRect(left + obstacleWidth - postWidth * 0.83, topY + beamHeight, postWidth * 0.45, postBottom - topY - beamHeight);
      context.strokeStyle = "#a9f0ff";
      context.lineWidth = Math.max(1, 1.4 * scale);
      context.beginPath();
      context.moveTo(left + 2 * scale, topY + beamHeight);
      context.lineTo(left + 2 * scale, postBottom);
      context.moveTo(left + obstacleWidth - 2 * scale, topY + beamHeight);
      context.lineTo(left + obstacleWidth - 2 * scale, postBottom);
      context.stroke();

      context.shadowColor = "#ffd166";
      context.shadowBlur = 7 * scale;
      context.strokeStyle = "#ffd166";
      context.lineWidth = Math.max(1.3, 2 * scale);
      context.beginPath();
      context.moveTo(x, topY + beamHeight * 1.18);
      context.lineTo(x, topY + beamHeight * 1.7);
      context.lineTo(x - obstacleWidth * 0.09, topY + beamHeight * 1.43);
      context.moveTo(x, topY + beamHeight * 1.7);
      context.lineTo(x + obstacleWidth * 0.09, topY + beamHeight * 1.43);
      context.stroke();

      const pulse = reducedMotion ? 0.58 : 0.38 + (Math.sin(elapsedTime * 7 + item.glitchSeed) + 1) * 0.27;
      context.shadowColor = "#ffd166";
      context.shadowBlur = (5 + pulse * 8) * scale;
      context.fillStyle = `rgba(255, 209, 102, ${pulse})`;
      [-0.28, 0, 0.28].forEach((ratio) => {
        context.beginPath();
        context.arc(x + obstacleWidth * ratio, postBottom - height * 0.009 * scale, Math.max(1.5, 2.6 * scale), 0, Math.PI * 2);
        context.fill();
      });

      context.shadowColor = "#8eeeff";
      context.shadowBlur = 6 * scale;
      context.fillStyle = "#eafcff";
      context.font = `900 ${Math.max(9, 15 * scale)}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.fillText("↓", x, postBottom - height * 0.016 * scale);
    } else if (item.type === "barrier") {
      const barrierHeight = height * 0.105 * scale;
      const left = x - obstacleWidth / 2;
      const topY = baseY - barrierHeight;
      const footWidth = obstacleWidth * 0.14;
      const footHeight = height * 0.032 * scale;
      const baseHeight = height * 0.018 * scale;
      const metal = context.createLinearGradient(0, topY, 0, baseY);
      metal.addColorStop(0, "#f9d98e");
      metal.addColorStop(0.24, "#a9712d");
      metal.addColorStop(1, "#293c53");
      context.shadowColor = "#ffca62";
      context.shadowBlur = 12 * scale;
      context.fillStyle = metal;
      context.fillRect(left, topY, obstacleWidth, barrierHeight);
      context.save();
      context.beginPath();
      context.rect(left, topY, obstacleWidth, barrierHeight);
      context.clip();
      context.strokeStyle = "rgba(255, 240, 189, 0.88)";
      context.lineWidth = Math.max(1, 2 * scale);
      for (let offset = -barrierHeight; offset < obstacleWidth + barrierHeight; offset += 12 * scale) {
        context.beginPath();
        context.moveTo(left + offset, topY);
        context.lineTo(left + offset + barrierHeight * 0.62, baseY);
        context.stroke();
      }
      context.restore();
      context.shadowBlur = 12 * scale;
      context.fillStyle = "#26384d";
      context.fillRect(left, baseY - baseHeight, obstacleWidth, baseHeight);
      context.fillStyle = "#111f34";
      context.fillRect(left + obstacleWidth * 0.1, baseY - footHeight, footWidth, footHeight);
      context.fillRect(left + obstacleWidth * 0.76, baseY - footHeight, footWidth, footHeight);
      context.strokeStyle = "#8299ad";
      context.lineWidth = Math.max(1, scale);
      context.strokeRect(left + obstacleWidth * 0.1, baseY - footHeight, footWidth, footHeight);
      context.strokeRect(left + obstacleWidth * 0.76, baseY - footHeight, footWidth, footHeight);
      context.shadowColor = "#ffd166";
      context.shadowBlur = 15 * scale;
      context.fillStyle = "#fff0b1";
      context.fillRect(left, topY, obstacleWidth, height * 0.014 * scale);
      context.fillStyle = "#f5b700";
      context.fillRect(left, topY + height * 0.018 * scale, obstacleWidth, height * 0.006 * scale);
      context.fillStyle = "#fff3c9";
      [0.08, 0.88].forEach((ratio) => {
        context.beginPath();
        context.arc(left + obstacleWidth * ratio, topY + barrierHeight * 0.48, Math.max(1.3, 2.3 * scale), 0, Math.PI * 2);
        context.fill();
      });
    } else {
      const blockSize = obstacleWidth * 0.72;
      const left = x - blockSize / 2;
      const topY = baseY - blockSize;
      const extrusion = blockSize * 0.19;
      const glitchOffset = reducedMotion ? 0 : Math.sin(elapsedTime * 11 + item.glitchSeed) * 2.5 * scale;
      context.beginPath();
      context.moveTo(left, topY + extrusion);
      context.lineTo(left + extrusion, topY);
      context.lineTo(left + blockSize + extrusion, topY);
      context.lineTo(left + blockSize, topY + extrusion);
      context.closePath();
      context.fillStyle = "#ffd1df";
      context.fill();
      context.beginPath();
      context.moveTo(left + blockSize, topY + extrusion);
      context.lineTo(left + blockSize + extrusion, topY);
      context.lineTo(left + blockSize + extrusion, baseY - extrusion * 0.2);
      context.lineTo(left + blockSize, baseY);
      context.closePath();
      context.fillStyle = "#a93d66";
      context.fill();
      const front = context.createLinearGradient(left, topY, left + blockSize, baseY);
      front.addColorStop(0, "#ffbdcf");
      front.addColorStop(0.5, "#d94e7e");
      front.addColorStop(1, "#8f315b");
      context.fillStyle = front;
      context.fillRect(left, topY + extrusion, blockSize, baseY - topY - extrusion);
      context.shadowColor = "#ff7fa7";
      context.shadowBlur = 11 * scale;
      context.strokeStyle = "#ffb9cf";
      context.lineWidth = Math.max(1, 1.5 * scale);
      context.strokeRect(left + 2 * scale, topY + extrusion + 2 * scale, blockSize - 4 * scale, baseY - topY - extrusion - 4 * scale);

      const coreX = left + extrusion + blockSize * 0.16;
      const coreY = topY + extrusion + blockSize * 0.13;
      const coreWidth = blockSize * 0.62;
      const coreHeight = (baseY - topY - extrusion) * 0.68;
      const core = context.createLinearGradient(coreX, coreY, coreX + coreWidth, coreY + coreHeight);
      core.addColorStop(0, "#672544");
      core.addColorStop(1, "#271b36");
      context.fillStyle = core;
      context.fillRect(coreX, coreY, coreWidth, coreHeight);
      context.strokeStyle = "#ffc2d6";
      context.lineWidth = Math.max(1, scale);
      context.strokeRect(coreX, coreY, coreWidth, coreHeight);

      context.save();
      context.globalAlpha = reducedMotion ? 0.48 : 0.5 + Math.abs(Math.sin(elapsedTime * 9 + item.glitchSeed)) * 0.45;
      context.fillStyle = "#73e8ff";
      context.fillRect(left + blockSize * 0.12 + glitchOffset, coreY + coreHeight * 0.23, blockSize * 0.3, Math.max(1.4, 2.2 * scale));
      context.fillStyle = "#ffcfdf";
      context.fillRect(left + blockSize * 0.57 - glitchOffset, coreY + coreHeight * 0.69, blockSize * 0.26, Math.max(1.3, 1.8 * scale));
      context.restore();

      context.shadowColor = "#fff0f5";
      context.shadowBlur = 7 * scale;
      context.fillStyle = "#fff4f7";
      context.font = `900 ${Math.max(7, 10 * scale)}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("ERR", coreX + coreWidth / 2, coreY + coreHeight / 2);
    }

    context.shadowBlur = 0;
    context.fillStyle = "rgba(240, 248, 255, 0.92)";
    context.font = `700 ${Math.max(7, 9 * scale)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.fillText(item.type === "gate" ? "DUCK" : item.type === "barrier" ? "JUMP" : "DODGE", x, baseY + 12 * scale);
    context.restore();
  }

  function drawRunnerFigure(x, y, cycle, ducking, jumping, tilt, alpha) {
    const scale = height / 520;
    context.save();
    context.globalAlpha = alpha;
    context.translate(x, y);
    context.rotate(tilt + (ducking ? -0.24 : jumping ? -0.06 : 0));
    context.scale(ducking ? 1.2 : 1, ducking ? 0.54 : 1);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.shadowColor = "#77e8ff";
    context.shadowBlur = 16 * scale;
    context.strokeStyle = "#8eeeff";
    context.fillStyle = "#effcff";
    context.lineWidth = 5 * scale;

    context.beginPath();
    context.ellipse(0, -47 * scale, 8 * scale, 9 * scale, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.shadowBlur = 7 * scale;
    context.fillStyle = "#0b2545";
    context.beginPath();
    context.ellipse(0, -48 * scale, 7 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#8eeeff";
    context.lineWidth = 1.3 * scale;
    context.stroke();
    context.strokeStyle = "#eaffff";
    context.lineWidth = 1.1 * scale;
    context.beginPath();
    context.moveTo(-4.5 * scale, -48.5 * scale);
    context.lineTo(4.5 * scale, -48.5 * scale);
    context.stroke();

    const armSwing = Math.sin(cycle) * 6 * scale;
    const legSwing = Math.sin(cycle + Math.PI) * 7 * scale;
    context.shadowBlur = 14 * scale;
    context.lineWidth = 4 * scale;
    context.beginPath();
    if (ducking) {
      context.moveTo(-4 * scale, -34 * scale);
      context.lineTo(-16 * scale, -29 * scale);
      context.moveTo(4 * scale, -34 * scale);
      context.lineTo(16 * scale, -28 * scale);
      context.moveTo(-1 * scale, -18 * scale);
      context.lineTo(-16 * scale, -8 * scale);
      context.lineTo(-20 * scale, -1 * scale);
      context.moveTo(1 * scale, -18 * scale);
      context.lineTo(12 * scale, -7 * scale);
      context.lineTo(19 * scale, -1 * scale);
    } else if (jumping) {
      context.moveTo(-4 * scale, -34 * scale);
      context.lineTo(-13 * scale, -42 * scale);
      context.lineTo(-18 * scale, -46 * scale);
      context.moveTo(4 * scale, -34 * scale);
      context.lineTo(13 * scale, -42 * scale);
      context.lineTo(18 * scale, -46 * scale);
      context.moveTo(-1 * scale, -18 * scale);
      context.lineTo(-11 * scale, -10 * scale);
      context.lineTo(-16 * scale, -2 * scale);
      context.moveTo(1 * scale, -18 * scale);
      context.lineTo(11 * scale, -8 * scale);
      context.lineTo(17 * scale, -1 * scale);
    } else {
      context.moveTo(-4 * scale, -34 * scale);
      context.lineTo((-10 * scale) - armSwing, (-25 * scale) + Math.max(0, armSwing * 0.25));
      context.moveTo(4 * scale, -34 * scale);
      context.lineTo((10 * scale) + armSwing, (-25 * scale) - Math.min(0, armSwing * 0.25));
      context.moveTo(-1 * scale, -18 * scale);
      context.lineTo((-6 * scale) + legSwing, -9 * scale);
      context.lineTo((-8 * scale) + legSwing, -1 * scale);
      context.moveTo(1 * scale, -18 * scale);
      context.lineTo((6 * scale) - legSwing, -9 * scale);
      context.lineTo((8 * scale) - legSwing, -1 * scale);
    }
    context.stroke();

    context.shadowBlur = 9 * scale;
    context.fillStyle = "#8eeeff";
    context.strokeStyle = "#c8f7ff";
    context.lineWidth = 1.5 * scale;
    context.beginPath();
    context.moveTo(-10 * scale, -36 * scale);
    context.lineTo(-6 * scale, -40 * scale);
    context.lineTo(0, -37 * scale);
    context.lineTo(6 * scale, -40 * scale);
    context.lineTo(10 * scale, -36 * scale);
    context.lineTo(8 * scale, -31 * scale);
    context.lineTo(-8 * scale, -31 * scale);
    context.closePath();
    context.fill();
    context.stroke();

    context.beginPath();
    context.moveTo(-5 * scale, -38 * scale);
    context.lineTo(5 * scale, -38 * scale);
    context.lineTo(7 * scale, -20 * scale);
    context.lineTo(-7 * scale, -20 * scale);
    context.closePath();
    context.fillStyle = "#c9f7ff";
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#0b2545";
    context.font = `900 ${Math.max(10, 14 * scale)}px Georgia, serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("∑", 0, -26 * scale);
    context.restore();
  }

  function drawAfterimages() {
    afterimages.forEach((image) => {
      drawRunnerFigure(
        image.x,
        image.y,
        image.cycle,
        image.ducking,
        image.jumping,
        image.tilt,
        0.22 * (image.life / image.maxLife)
      );
    });
  }

  function drawPlayer() {
    const groundY = height * 0.88;
    const x = laneCenter(player.lane, groundY);
    const y = groundY - player.jumpHeight;
    const scale = height / 520;
    const blink = player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0;
    context.fillStyle = "rgba(113, 224, 255, 0.22)";
    context.beginPath();
    context.ellipse(x, groundY + 5 * scale, 18 * scale, 5 * scale, 0, 0, Math.PI * 2);
    context.fill();
    drawRunnerFigure(x, y, player.runCycle, player.ducking, player.jumpHeight > 0, player.tilt, blink ? 0.45 : 1);
  }

  function drawEffects() {
    if (landingWave) {
      const progress = 1 - landingWave.life / landingWave.maxLife;
      context.save();
      context.globalAlpha = 1 - progress;
      context.strokeStyle = "#a9edff";
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(landingWave.x, height * 0.885, 12 + progress * 55, 3 + progress * 8, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    particles.forEach((particle) => {
      context.save();
      context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      context.fillStyle = particle.color;
      context.shadowColor = particle.color;
      context.shadowBlur = 9;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      context.fill();
      context.restore();
    });
    scorePopups.forEach((popup) => {
      const progress = 1 - popup.life / popup.maxLife;
      const rise = reducedMotion ? 0 : progress * height * 0.045;
      const fontSize = Math.max(10, height * 0.025);
      context.save();
      context.globalAlpha = Math.min(1, popup.life / (popup.maxLife * 0.35));
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.shadowColor = "#ffd166";
      context.shadowBlur = 10;
      context.fillStyle = "#fff2c9";
      context.font = `900 ${fontSize}px system-ui, sans-serif`;
      context.fillText("+10", popup.x, popup.y - rise);
      if (popup.multiplier > 1) {
        context.fillStyle = "#ffd166";
        context.font = `800 ${Math.max(9, fontSize * 0.72)}px system-ui, sans-serif`;
        context.fillText(`x${popup.multiplier}`, popup.x, popup.y + fontSize * 0.92 - rise);
      }
      context.restore();
    });
  }

  function draw(dt) {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);
    drawBackground(dt);
    drawTrack(dt);
    const drawables = [
      ...nodes.filter((node) => !node.collected).map((item) => ({ kind: "node", item })),
      ...obstacles.map((item) => ({ kind: "obstacle", item }))
    ].sort((a, b) => a.item.depth - b.item.depth);
    drawables.forEach(({ kind, item }) => {
      if (kind === "node") drawNode(item);
      else drawObstacle(item);
    });
    drawAfterimages();
    drawPlayer();
    drawEffects();
  }

  function animate(timestamp) {
    frameHandle = 0;
    const dt = lastFrameTime ? Math.min((timestamp - lastFrameTime) / 1000, 0.05) : 0;
    lastFrameTime = timestamp;
    if (state === "running" && dt > 0) update(dt);
    draw(dt);
    if (state === "running") frameHandle = window.requestAnimationFrame(animate);
  }

  function ensureAnimation() {
    if (!frameHandle) frameHandle = window.requestAnimationFrame(animate);
  }

  elements.start.addEventListener("click", startRun);
  elements.restart.addEventListener("click", restartRun);
  elements.pause.addEventListener("click", pauseRun);
  elements.sound.addEventListener("click", toggleSound);
  game.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => setDucking(false));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseRun();
  });
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("pagehide", () => {
    window.cancelAnimationFrame(frameHandle);
    frameHandle = 0;
    clearUnlockBanner();
    clearDamageFeedback();
    if (currentScore() > bestScore) {
      bestScore = currentScore();
    }
    saveBestScore();
  });
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(resizeCanvas).observe(canvas);
  }
  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", (event) => {
      reducedMotion = event.matches;
    });
  } else if (typeof reducedMotionQuery.addListener === "function") {
    reducedMotionQuery.addListener((event) => {
      reducedMotion = event.matches;
    });
  }

  addActionButtons();
  resizeCanvas();
  clearUnlockBanner();
  lockCards();
  updateSoundButton();
  updateHud();
  setOverlay(
    "Ready to run?",
    "← → or A / D to change lanes · Space / ↑ / W to jump · ↓ / S to duck",
    "Start run",
    ""
  );
})();