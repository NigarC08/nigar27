(() => {
  "use strict";

  const game = document.querySelector("[data-mystery-game]");
  if (!game) return;

  const canvas = game.querySelector("[data-mystery-canvas]");
  const intro = game.querySelector("[data-mystery-intro]");
  const progress = game.querySelector("[data-mystery-progress]");
  const soundButton = game.querySelector("[data-mystery-sound]");
  const restartButton = game.querySelector("[data-mystery-restart]");
  const roomOverlay = game.querySelector("[data-room-overlay]");
  const roomPanel = game.querySelector("[data-room-panel]");
  const clueModal = game.querySelector("[data-mystery-clue]");
  const clueCopy = game.querySelector("[data-mystery-clue-copy]");
  const fallback = game.querySelector("[data-mystery-fallback]");
  const signpostNav = game.querySelector("[data-room-signposts]");
  const guideCompanion = game.querySelector("[data-guide]");
  const guideMessage = game.querySelector("[data-guide-message]");
  const nextStopButton = game.querySelector("[data-next-stop]");
  const proximityPrompt = game.querySelector("[data-proximity-prompt]");
  const proximityMessage = game.querySelector("[data-proximity-message]");
  const enterNearbyButton = game.querySelector("[data-enter-nearby]");
  const entryHint = game.querySelector("[data-entry-hint]");
  const keybar = game.querySelector("[data-game-keybar]");
  const clueJournal = game.querySelector("[data-clue-journal]");
  const journalList = game.querySelector("[data-journal-list]");
  const journalSummary = game.querySelector("[data-journal-summary]");
  const pills = Array.from(game.querySelectorAll("[data-open-room]"));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const completed = new Set();
  const collectedClues = new Map();
  const movementKeys = new Set();
  let selectedLogicAnswer = "";
  let followUpAnswer = "";
  let completedLabs = new Set();
  let soundEnabled = false;
  let audioContext = null;
  let currentScreen = "intro";
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let cameraLookAtTarget = null;
  let landmarks = [];
  let raycaster = null;
  let pointer = null;
  let globe = null;
  let questionMark = null;
  let particles = null;
  let cameraTarget = null;
  let frameId = 0;
  let clock = null;
  let mouseX = 0;
  let mouseY = 0;
  let player = null;
  let playerRig = null;
  let playerBody = null;
  let leftArm = null;
  let rightArm = null;
  let leftLeg = null;
  let rightLeg = null;
  let playerRing = null;
  let directionMarker = null;
  let walkingTarget = null;
  let isDashing = false;
  let nearbyRoom = "";
  let journalPreviousScreen = "map";
  let walkingAnimationTime = 0;
  let entryHintTimeout = 0;

  const roomNames = {
    education: "Education",
    logic: "Logic",
    lab: "Project Lab",
    creative: "Creative",
    final: "Final Investigation"
  };
  const roomGuideMessages = {
    education: "Let’s start with my school years. Put School Years before my time at ADA University.",
    logic: "I like patterns. Double each number, then take one more step.",
    lab: "These are two of my hands-on projects. Try each bench check to uncover my lab clue.",
    creative: "I enjoy drawing, anime, and music. Pick the interests that fit me, then submit.",
    final: "You’ve gathered my four clues. Open my profile to see the rest of my story.",
    profile: "That’s my story so far. I’m still learning, and you can restart the investigation whenever you like."
  };
  const mapRoomOrder = ["education", "logic", "lab", "creative"];

  function getMapGuideMessage() {
    const nextRoom = mapRoomOrder.find((room) => !completed.has(room));
    if (nextRoom) return `Let’s visit my ${roomNames[nextRoom]} Room next. Follow its signpost and the glowing path.`;
    return "You’ve found all four clues. Let’s follow the Final signpost and finish my story.";
  }

  function updateGuideMessage(screen) {
    if (guideMessage) {
      if (screen === "map") guideMessage.textContent = getMapGuideMessage();
      else if (screen === "intro") guideMessage.textContent = "I’m Nigar, and this is my story. Start exploring; I’ll meet you on the island.";
    }
    if (nextStopButton) nextStopButton.hidden = screen !== "map";
  }

  function roomGuideMarkup(name) {
    const message = roomGuideMessages[name];
    if (!message) return "";
    return `<aside class="room-guide-tip" aria-label="Guide hint">
      <figure class="guide-portrait guide-portrait-compact">
        <img data-guide-image src="images/image8.jpeg" alt="Illustrated portrait of a smiling guide holding a card">
        <span class="guide-image-fallback" hidden aria-hidden="true">✦</span>
      </figure>
      <div class="guide-speech"><strong>MY NOTEBOOK</strong><p>${message}</p></div>
    </aside>`;
  }

  function setupGuideImages(root) {
    root.querySelectorAll("[data-guide-image]").forEach((image) => {
      const showFallback = () => {
        image.hidden = true;
        const fallbackImage = image.parentElement.querySelector(".guide-image-fallback");
        if (fallbackImage) fallbackImage.hidden = false;
      };
      image.addEventListener("error", showFallback, { once: true });
      if (image.complete && image.naturalWidth === 0) showFallback();
    });
  }

  function updateJournal() {
    if (!journalList || !journalSummary) return;
    journalSummary.textContent = `I’ve collected ${collectedClues.size} of 5 clues.`;
    journalList.replaceChildren();
    [...mapRoomOrder, "final"].forEach((room, index) => {
      const item = document.createElement("li");
      item.classList.toggle("is-found", collectedClues.has(room));
      const title = document.createElement("strong");
      title.textContent = `${String(index + 1).padStart(2, "0")} · ${roomNames[room]}`;
      const clue = document.createElement("p");
      clue.textContent = collectedClues.get(room) || "I haven’t uncovered this clue yet.";
      item.append(title, clue);
      journalList.append(item);
    });
  }

  function playTone(kind) {
    if (!soundEnabled) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      audioContext = audioContext || new Context();
      const now = audioContext.currentTime;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(kind === "success" ? 660 : 220, now);
      if (kind === "success") oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.2);
    } catch (_) {
      soundEnabled = false;
      updateSound();
    }
  }

  function updateSound() {
    soundButton.setAttribute("aria-pressed", String(soundEnabled));
    soundButton.textContent = soundEnabled ? "Sound on" : "Sound off";
  }

  function updateProgress() {
    progress.textContent = `Investigation Progress: ${completed.size} / 5`;
    const unlockedFinal = completed.size >= 4;
    pills.forEach((pill) => {
      const room = pill.dataset.openRoom;
      const isCompleted = completed.has(room);
      const isLocked = room === "final" && !unlockedFinal;
      const status = isCompleted ? "COMPLETED" : isLocked ? "LOCKED" : "AVAILABLE";
      const statusLabel = pill.querySelector("[data-room-status]");
      if (statusLabel) statusLabel.textContent = status;
      pill.classList.toggle("is-completed", isCompleted);
      pill.classList.toggle("is-locked", isLocked);
      pill.disabled = isLocked;
      const number = pill.querySelector(".signpost-number")?.textContent || "";
      const label = pill.querySelector(".signpost-name")?.textContent || roomNames[room] || room;
      pill.setAttribute("aria-label", `${number} ${label}, ${status.toLowerCase()}`);
    });
    if (landmarks.length) {
      landmarks.forEach((item) => {
        if (item.userData.room === "final") item.userData.locked = !unlockedFinal;
        item.traverse((child) => {
          if (child.material && child.material.emissive) {
            child.material.emissiveIntensity = completed.has(item.userData.room) ? 0.9 : item.userData.locked ? 0.08 : 0.45;
          }
        });
      });
    }
    updateJournal();
  }

  function resetCase() {
    completed.clear();
    collectedClues.clear();
    selectedLogicAnswer = "";
    followUpAnswer = "";
    completedLabs = new Set();
    movementKeys.clear();
    walkingTarget = null;
    isDashing = false;
    nearbyRoom = "";
    walkingAnimationTime = 0;
    clearEntryHint();
    game.dataset.moving = "false";
    clueModal.hidden = true;
    clueJournal.hidden = true;
    roomOverlay.hidden = true;
    proximityPrompt.hidden = true;
    keybar.hidden = true;
    if (signpostNav) signpostNav.hidden = true;
    if (guideCompanion) guideCompanion.hidden = true;
    updateGuideMessage("intro");
    currentScreen = "intro";
    intro.hidden = false;
    game.dataset.state = "intro";
    resizeScene();
    restartButton.hidden = true;
    if (player) {
      player.position.set(-0.5, -0.5, 0.8);
      player.rotation.set(0, 0, 0);
      player.visible = false;
    }
    if (camera) {
      cameraTarget = new THREE.Vector3(0, 7, 19);
      cameraLookAtTarget = THREE ? new THREE.Vector3(0, 1.2, 0) : null;
    }
    updateProgress();
  }

  function showClue(clue) {
    clueCopy.textContent = clue;
    clueModal.hidden = false;
    playTone("success");
  }

  function completeRoom(room, clue) {
    completed.add(room);
    collectedClues.set(room, clue);
    updateProgress();
    showClue(clue);
  }

  function setRoomView(name) {
    if (currentScreen !== "map") return;
    if (!roomTemplates[name]) return;
    if (name === "final" && completed.size < 4) return;
    if (!isNearEntrance(name)) {
      showEntryHint();
      return;
    }
    clearEntryHint();
    movementKeys.clear();
    walkingTarget = null;
    isDashing = false;
    nearbyRoom = "";
    game.dataset.moving = "false";
    proximityPrompt.hidden = true;
    currentScreen = name;
    game.dataset.state = name;
    if (player) player.visible = true;
    intro.hidden = true;
    restartButton.hidden = false;
    if (keybar) keybar.hidden = false;
    roomOverlay.hidden = false;
    if (signpostNav) signpostNav.hidden = true;
    if (guideCompanion) guideCompanion.hidden = true;
    updateGuideMessage(name);
    roomPanel.innerHTML = roomTemplates[name];
    roomPanel.insertAdjacentHTML("afterbegin", roomGuideMarkup(name));
    roomPanel.scrollTop = 0;
    setupGuideImages(roomPanel);
    bindRoomPanel(name);
    resizeScene();
    zoomToLandmark(name);
    roomPanel.focus({ preventScroll: true });
  }

  function showMap() {
    clueJournal.hidden = true;
    clearEntryHint();
    currentScreen = "map";
    game.dataset.state = "map";
    game.dataset.moving = "false";
    resizeScene();
    if (player) player.visible = true;
    intro.hidden = true;
    roomOverlay.hidden = true;
    if (keybar) keybar.hidden = false;
    if (signpostNav) signpostNav.hidden = false;
    if (guideCompanion) guideCompanion.hidden = false;
    updateGuideMessage("map");
    restartButton.hidden = false;
    cameraTarget = null;
    game.focus({ preventScroll: true });
  }

  function isNearEntrance(room) {
    if (!player || !player.visible) return false;
    const target = landmarks.find((item) => item.userData.room === room);
    if (!target || !target.userData.entrance) return false;
    const entrance = target.userData.entrance;
    const distance = Math.hypot(player.position.x - entrance.x, player.position.z - entrance.z);
    return distance <= target.userData.entryRadius;
  }

  function showEntryHint() {
    if (!entryHint) return;
    window.clearTimeout(entryHintTimeout);
    entryHint.textContent = "I need to walk up to a room entrance before I can go inside.";
    entryHint.hidden = false;
    entryHintTimeout = window.setTimeout(() => {
      entryHint.hidden = true;
    }, 2600);
  }

  function clearEntryHint() {
    window.clearTimeout(entryHintTimeout);
    if (entryHint) entryHint.hidden = true;
  }

  function roomTemplateEducation() {
    return `<span class="room-overlay-kicker">ROOM 01 / EDUCATION</span>
      <h2>The Education Room</h2>
      <figure class="education-room-photo"><img src="images/image7.jpeg" alt="The academic campus landmark"><figcaption>Campus reference — warm stone, academic tower, and green plaza</figcaption></figure>
      <p>Help me put my school years before university.</p>
      <div class="timeline-puzzle" data-timeline>
        <button type="button" data-timeline-item="ada"><b>02</b><span><strong>University Life</strong><small>ADA University — Mathematics</small></span></button>
        <button type="button" data-timeline-item="school"><b>01</b><span><strong>School Years</strong><small>Ilgar Gasimov Secondary School No. 1, Sabirabad</small></span></button>
      </div><p class="room-feedback" data-room-feedback aria-live="polite"></p>
      <button type="button" class="mystery-primary" data-check-education>Check</button>`;
  }

  function roomTemplateLogic() {
    return `<span class="room-overlay-kicker">ROOM 02 / LOGIC</span>
      <h2>The Logic Room</h2><p>I double each number. What comes next?</p>
      <div class="logic-puzzle"><span>2</span><i>–</i><span>4</span><i>–</i><span>8</span><i>–</i><span>16</span><i>–</i><b>?</b></div>
      <div class="logic-options" data-logic-options><button type="button" data-logic-answer="24">24</button><button type="button" data-logic-answer="32">32</button><button type="button" data-logic-answer="30">30</button><button type="button" data-logic-answer="20">20</button></div>
      <p class="logic-followup" data-followup hidden>Quick follow-up: what comes after 32?<br><button type="button" data-follow-answer="48">48</button><button type="button" data-follow-answer="64">64</button><button type="button" data-follow-answer="56">56</button></p>
      <p class="room-feedback" data-room-feedback aria-live="polite"></p><button type="button" class="mystery-primary" data-check-logic>Check Answer</button>`;
  }

  function roomTemplateLab() {
    return `<span class="room-overlay-kicker">ROOM 03 / ENGINEERING & ROBOTICS</span><h2>The Project Lab</h2><p>I learn by making things. Explore both workstations and try their bench checks.</p>
      <div class="lab-workstations">
        <article class="lab-station" data-station="logic">
          <div class="lab-bench-art logic-bench-art" aria-hidden="true">
            <div class="bench-back-shelf"><i></i><i></i><i></i></div>
            <div class="mini-breadboard"><span></span><i></i><i></i><i></i><b></b><em></em></div>
            <div class="bench-resistors"><i></i><i></i><i></i><i></i></div>
            <div class="bench-leds"><i></i><i></i><i></i></div>
            <div class="bench-cable"></div>
          </div>
          <small>WORKSTATION 1</small><h3>Logic Gates &amp; Breadboard</h3>
          <p>Transistors, resistors, push buttons, and indicator LEDs wired into NOT, AND, and XOR gates.</p>
          <button type="button" data-lab-open="logic">Explore workstation</button>
          <div class="station-challenge" data-station-challenge="logic" hidden>
            <p class="station-question">With A = 1 and B = 0, set each gate output:</p>
            <label>NOT A <select data-gate-output="not"><option value="">Choose</option><option value="0">0 / off</option><option value="1">1 / on</option></select></label>
            <label>AND <select data-gate-output="and"><option value="">Choose</option><option value="0">0 / off</option><option value="1">1 / on</option></select></label>
            <label>XOR <select data-gate-output="xor"><option value="">Choose</option><option value="0">0 / off</option><option value="1">1 / on</option></select></label>
            <button type="button" data-lab-check="logic">Check gate outputs</button>
            <p class="station-feedback" data-station-feedback="logic" aria-live="polite"></p>
          </div>
          <span class="station-state" data-station-state="logic">NOT INSPECTED</span>
        </article>
        <article class="lab-station" data-station="robot">
          <div class="lab-bench-art robot-bench-art" aria-hidden="true">
            <div class="robot-canvas"><i></i><span></span><b></b></div>
            <div class="ev3-brick"><strong>EV3</strong><i></i><i></i><i></i></div>
            <div class="robot-wheel wheel-left"></div><div class="robot-wheel wheel-right"></div>
            <div class="robot-arm"><i></i><b></b></div>
            <div class="robot-marker"></div>
          </div>
          <small>WORKSTATION 2</small><h3>EV3 Artist Robot</h3>
          <p>A yellow-and-black LEGO robot combines a gyro sensor and drawing marker to trace geometric paths.</p>
          <button type="button" data-lab-open="robot">Explore workstation</button>
          <div class="station-challenge" data-station-challenge="robot" hidden>
            <p class="station-question">The robot is tracing a square. What turn angle should it use at each corner?</p>
            <div class="robot-angle-options"><button type="button" data-robot-angle="45">45°</button><button type="button" data-robot-angle="90">90°</button><button type="button" data-robot-angle="180">180°</button></div>
            <button type="button" data-lab-check="robot">Check robot program</button>
            <p class="station-feedback" data-station-feedback="robot" aria-live="polite"></p>
          </div>
          <span class="station-state" data-station-state="robot">NOT INSPECTED</span>
        </article>
      </div><p class="room-feedback" data-room-feedback aria-live="polite"></p>`;
  }

  function roomTemplateCreative() {
    return `<span class="room-overlay-kicker">ROOM 04 / CREATIVE</span><h2>The Creative Room</h2><p>Select the items that match my interests.</p>
      <div class="creative-studio-layout">
        <div class="creative-studio-vignette" aria-hidden="true">
          <div class="studio-window"><i></i><b></b></div>
          <div class="studio-shelf"><i></i><i></i><i></i><i></i><i></i></div>
          <div class="studio-easel"><div class="anime-sketch"><i></i><b></b><em></em><span></span></div></div>
          <div class="brush-jar"><i></i><i></i><i></i><i></i><b></b></div>
          <div class="studio-side-table"><div class="retro-player"><i></i><b></b><span></span></div><div class="headphones"><i></i><b></b></div></div>
          <div class="paint-palette"><i></i><i></i><i></i><i></i><i></i></div>
          <div class="sketchbooks"><i></i><i></i><i></i></div>
        </div>
        <div class="creative-board">
          <div class="creative-grid" data-creative-options>
            <button type="button" data-interest="drawing" aria-pressed="false"><span>✎</span>Pencil / Drawing</button>
            <button type="button" data-interest="headphones" aria-pressed="false"><span>♫</span>Headphones</button>
            <button type="button" data-interest="retro" aria-pressed="false"><span>♪</span>Retro Music / Notes</button>
            <button type="button" data-interest="anime" aria-pressed="false"><span>◉</span>Anime Illustration</button>
            <button type="button" data-interest="controller" aria-pressed="false"><span>▣</span>Game Controller</button>
            <button type="button" data-interest="palette" aria-pressed="false"><span>◆</span>Paint Palette</button>
            <button type="button" data-interest="sketchbook" aria-pressed="false"><span>▤</span>Sketchbook / Literature</button>
            <button type="button" data-interest="instrument" aria-pressed="false"><span>♬</span>Musical Instrument</button>
          </div>
          <p class="room-feedback" data-room-feedback aria-live="polite"></p>
          <button type="button" class="mystery-primary" data-check-creative>Submit</button>
        </div>
      </div>`;
  }

  function roomTemplateFinal() {
    return `<span class="room-overlay-kicker">CASE COMPLETED</span><div class="case-complete-mark" aria-hidden="true">✓</div><h2>CASE COMPLETED!</h2>
      <p>You found the clues that make up my story. Take a look at my profile.</p>
      <button type="button" class="mystery-primary" data-view-profile>View My Profile</button>`;
  }

  function roomTemplateProfile() {
    return `<span class="room-overlay-kicker">PERSONAL PROFILE / CLEARED</span><h2>My Personal Profile</h2>
      <div class="profile-grid">
        <article><h3>Education</h3><p>Ilgar Gasimov Secondary School No. 1, Sabirabad; ADA University — Mathematics.</p></article>
        <article><h3>Skills</h3><p>Basic Python, JavaScript, mathematics, logical problem-solving, Excel.</p></article>
        <article><h3>Languages</h3><p>Azerbaijani (Native)<br>English (B2)</p></article>
        <article><h3>Interests</h3><p>Anime and animated movies, mugham and retro music, drawing, and creativity.</p></article>
        <article><h3>Personal Qualities</h3><p>Curious, logical, creative, open to learning, and interested in useful challenges.</p></article>
        <article><h3>Future Goals</h3><p>Improve programming skills and learn Java and JavaScript while exploring new ideas.</p></article>
      </div><button type="button" class="mystery-primary" data-play-again>Play Again</button>`;
  }

  const roomTemplates = {
    education: roomTemplateEducation(), logic: roomTemplateLogic(), lab: roomTemplateLab(),
    creative: roomTemplateCreative(), final: roomTemplateFinal(), profile: roomTemplateProfile()
  };

  function bindRoomPanel(name) {
    roomPanel.classList.toggle("is-lab-panel", name === "lab");
    roomPanel.classList.toggle("is-profile-panel", name === "profile");
    const timeline = roomPanel.querySelector("[data-timeline]");
    if (timeline) {
      timeline.querySelectorAll("[data-timeline-item]").forEach((item) => item.addEventListener("click", () => {
        const first = timeline.firstElementChild;
        if (item !== first) timeline.insertBefore(item, first);
        else timeline.appendChild(item);
      }));
      roomPanel.querySelector("[data-check-education]").addEventListener("click", () => {
        const order = Array.from(timeline.children).map((item) => item.dataset.timelineItem).join(",");
        if (order === "school,ada") completeRoom("education", "My journey begins at Ilgar Gasimov Secondary School No. 1 in Sabirabad, then continues at ADA University through Mathematics.");
        else roomPanel.querySelector("[data-room-feedback]").textContent = "The timeline should begin with School Years.";
      });
    }
    roomPanel.querySelectorAll("[data-logic-answer]").forEach((button) => button.addEventListener("click", () => {
      selectedLogicAnswer = button.dataset.logicAnswer;
      roomPanel.querySelectorAll("[data-logic-answer]").forEach((option) => option.classList.toggle("is-selected", option === button));
      roomPanel.querySelector("[data-followup]").hidden = selectedLogicAnswer !== "32";
    }));
    roomPanel.querySelectorAll("[data-follow-answer]").forEach((button) => button.addEventListener("click", () => {
      followUpAnswer = button.dataset.followAnswer;
      roomPanel.querySelectorAll("[data-follow-answer]").forEach((option) => option.classList.toggle("is-selected", option === button));
    }));
    if (roomPanel.querySelector("[data-check-logic]")) roomPanel.querySelector("[data-check-logic]").addEventListener("click", () => {
      if (selectedLogicAnswer === "32" && followUpAnswer === "64") completeRoom("logic", "The pattern doubles each number: 2, 4, 8, 16, 32, 64.");
      else roomPanel.querySelector("[data-room-feedback]").textContent = selectedLogicAnswer ? "Complete both logic steps: 32, then 64." : "Choose an answer first.";
    });
    roomPanel.querySelectorAll("[data-lab-open]").forEach((button) => button.addEventListener("click", () => {
      const station = button.dataset.labOpen;
      const challenge = roomPanel.querySelector(`[data-station-challenge="${station}"]`);
      const stationCard = roomPanel.querySelector(`[data-station="${station}"]`);
      if (!challenge || !stationCard) return;
      challenge.hidden = !challenge.hidden;
      button.textContent = challenge.hidden ? "Explore workstation" : "Close workstation";
      stationCard.classList.toggle("is-open", !challenge.hidden);
    }));
    roomPanel.querySelectorAll("[data-robot-angle]").forEach((button) => button.addEventListener("click", () => {
      roomPanel.querySelectorAll("[data-robot-angle]").forEach((option) => option.classList.toggle("is-selected", option === button));
    }));
    if (name === "lab") {
      ["logic", "robot"].forEach((station) => {
        if (!completedLabs.has(station)) return;
        const stationCard = roomPanel.querySelector(`[data-station="${station}"]`);
        const stationState = roomPanel.querySelector(`[data-station-state="${station}"]`);
        const checkButton = roomPanel.querySelector(`[data-lab-check="${station}"]`);
        if (!stationCard || !stationState || !checkButton) return;
        stationCard.classList.add("is-complete");
        stationState.textContent = "CHECK COMPLETE";
        checkButton.disabled = true;
      });
    }
    roomPanel.querySelectorAll("[data-lab-check]").forEach((button) => button.addEventListener("click", () => {
      const station = button.dataset.labCheck;
      const feedback = roomPanel.querySelector(`[data-station-feedback="${station}"]`);
      let correct = false;
      if (station === "logic") {
        correct = roomPanel.querySelector('[data-gate-output="not"]').value === "0"
          && roomPanel.querySelector('[data-gate-output="and"]').value === "0"
          && roomPanel.querySelector('[data-gate-output="xor"]').value === "1";
        feedback.textContent = correct
          ? "Correct: NOT A = 0, A AND B = 0, and A XOR B = 1. The breadboard LEDs show each output."
          : "Check the truth table: NOT flips A, AND needs both inputs on, and XOR is on when inputs differ.";
      } else {
        correct = Boolean(roomPanel.querySelector('[data-robot-angle].is-selected[data-robot-angle="90"]'));
        feedback.textContent = correct
          ? "Correct: four 90° turns make the robot trace a square."
          : "A square has four equal corners. Select the correct turn angle for each one.";
      }

      if (!correct) {
        playTone("error");
        return;
      }

      const stationCard = roomPanel.querySelector(`[data-station="${station}"]`);
      const stationState = roomPanel.querySelector(`[data-station-state="${station}"]`);
      if (!stationCard || !stationState) return;
      completedLabs.add(station);
      stationCard.classList.add("is-complete");
      stationState.textContent = "CHECK COMPLETE";
      button.disabled = true;
      playTone("success");
      if (completedLabs.has("logic") && completedLabs.has("robot") && !completed.has("lab")) {
        completeRoom("lab", "I enjoy learning through practical projects, experimenting with technology, and turning ideas into working solutions.");
      }
    }));
    roomPanel.classList.toggle("is-creative-panel", name === "creative");
    roomPanel.querySelectorAll("[data-interest]").forEach((button) => button.addEventListener("click", () => {
      const selected = button.classList.toggle("is-selected");
      button.setAttribute("aria-pressed", String(selected));
      roomPanel.querySelector("[data-room-feedback]").textContent = "";
    }));
    if (roomPanel.querySelector("[data-check-creative]")) roomPanel.querySelector("[data-check-creative]").addEventListener("click", () => {
      const selected = new Set(Array.from(roomPanel.querySelectorAll("[data-interest].is-selected"), (button) => button.dataset.interest));
      const required = ["drawing", "anime", "retro", "palette"];
      if (required.every((item) => selected.has(item)) && selected.size === required.length) {
        if (!completed.has("creative")) {
          completeRoom("creative", "Drawing lets me turn ideas into images. Anime and animated movies spark my imagination. Classical, mugham, and retro music inspire my creative time. Trying different colors and materials keeps my creative work curious and playful.");
        }
      } else {
        roomPanel.querySelector("[data-room-feedback]").textContent = "Select Pencil / Drawing, Retro Music / Notes, Anime Illustration, and Paint Palette.";
        playTone("error");
      }
    });
    if (roomPanel.querySelector("[data-view-profile]")) roomPanel.querySelector("[data-view-profile]").addEventListener("click", () => {
      completed.add("final");
      collectedClues.set("final", "I am curious, creative, and working toward stronger programming skills and new challenges.");
      updateProgress();
      roomPanel.innerHTML = roomTemplates.profile;
      roomPanel.insertAdjacentHTML("afterbegin", roomGuideMarkup("profile"));
      roomPanel.scrollTop = 0;
      setupGuideImages(roomPanel);
      bindRoomPanel("profile");
      game.dataset.state = "profile";
      resizeScene();
      roomPanel.focus({ preventScroll: true });
    });
    if (roomPanel.querySelector("[data-play-again]")) roomPanel.querySelector("[data-play-again]").addEventListener("click", resetCase);
  }

  function makeTextSprite(text) {
    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 256;
    labelCanvas.height = 128;
    const labelContext = labelCanvas.getContext("2d");
    labelContext.fillStyle = "#d7efff";
    labelContext.font = "700 42px Arial";
    labelContext.textAlign = "center";
    labelContext.fillText(text, 128, 82);
    const texture = new THREE.CanvasTexture(labelCanvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(2.4, 1.2, 1);
    return sprite;
  }

  function buildScene() {
    if (!THREE) return;
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x051626, 0.022);
    camera = new THREE.PerspectiveCamera(42, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
    camera.position.set(0, 7, 19);
    cameraTarget = new THREE.Vector3(0, 7, 19);
    cameraLookAtTarget = new THREE.Vector3(0, 1.2, 0);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene.add(new THREE.HemisphereLight(0xbbeaff, 0x051626, 2.2));
    const keyLight = new THREE.DirectionalLight(0x9edcff, 3.2);
    keyLight.position.set(5, 10, 8);
    scene.add(keyLight);

    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 13.6, 1.2, 64),
      new THREE.MeshStandardMaterial({ color: 0x5a7540, roughness: 0.86, metalness: 0.02 })
    );
    island.position.y = -1.1;
    scene.add(island);
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(18, 72),
      new THREE.MeshStandardMaterial({ color: 0x2d7890, roughness: 0.18, metalness: 0.18, transparent: true, opacity: 0.88 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -1.75;
    scene.add(ocean);

    const entrySpecs = {
      education: { offsetZ: 2.95, entryRadius: 0.92, footprint: { halfWidth: 2.0, minZ: -1.9, maxZ: 2.5 } },
      logic: { offsetZ: 2.4, entryRadius: 0.92, footprint: { halfWidth: 1.85, minZ: -1.85, maxZ: 1.85 } },
      lab: { offsetZ: 2.15, entryRadius: 0.92, footprint: { halfWidth: 1.95, minZ: -1.85, maxZ: 1.65 } },
      creative: { offsetZ: 2.55, entryRadius: 0.92, footprint: { halfWidth: 2.05, minZ: -1.65, maxZ: 2.0 } },
      final: { offsetZ: 2.55, entryRadius: 1.05, footprint: { halfWidth: 1.9, minZ: -1.9, maxZ: 1.9 } }
    };
    const positions = [
      { room: "education", x: -8.0, z: 3.2 },
      { room: "logic", x: -4.0, z: -7.2 },
      { room: "lab", x: 2.3, z: -8.2 },
      { room: "creative", x: 8.0, z: -3.8 },
      { room: "final", x: 8.0, z: 5.1 }
    ];
    positions.forEach((position, index) => {
      const group = new THREE.Group();
      const entrySpec = entrySpecs[position.room];
      group.userData = {
        room: position.room,
        locked: position.room === "final",
        entrance: new THREE.Vector3(position.x, -0.5, position.z + entrySpec.offsetZ),
        entryRadius: entrySpec.entryRadius,
        footprint: entrySpec.footprint
      };
      group.position.set(position.x, 0, position.z);
      buildLandmark(group, position.room, index);
      const doorMarker = new THREE.Group();
      doorMarker.position.set(0, 0, entrySpec.offsetZ);
      const markerPad = new THREE.Mesh(
        new THREE.CircleGeometry(0.7, 28),
        new THREE.MeshBasicMaterial({ color: 0x577c4b, transparent: true, opacity: 0.32, depthWrite: false })
      );
      markerPad.rotation.x = -Math.PI / 2;
      markerPad.position.y = -0.49;
      doorMarker.add(markerPad);
      const markerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.66, 0.035, 8, 32),
        new THREE.MeshStandardMaterial({ color: 0xf0cf70, emissive: 0x967c31, emissiveIntensity: 0.32, roughness: 0.48 })
      );
      markerRing.rotation.x = -Math.PI / 2;
      markerRing.position.y = -0.44;
      doorMarker.add(markerRing);
      group.add(doorMarker);
      scene.add(group);
      landmarks.push(group);
    });

    const treePositions = [
      [-10.6, 0.5], [-8.0, -7.2], [-1.0, 9.3], [6.5, 8.5],
      [10.5, 2.4], [10.0, -6.4], [0.0, -10.0], [-5.0, 9.0]
    ];
    treePositions.forEach(([x, z], index) => buildTree(x, z, 0.75 + (index % 3) * 0.08));

    const walkway = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.08, 0.72),
      new THREE.MeshStandardMaterial({ color: 0xaaa69b, roughness: 0.9 })
    );
    walkway.position.set(0, -0.48, 1.15);
    walkway.rotation.y = -0.18;
    scene.add(walkway);

    const pathMaterial = new THREE.LineBasicMaterial({ color: 0x72caf1, transparent: true, opacity: 0.75 });
    const stoneMaterials = [
      new THREE.MeshStandardMaterial({ color: 0xaaa69b, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: 0x96988d, roughness: 0.94 }),
      new THREE.MeshStandardMaterial({ color: 0xb8b3a5, roughness: 0.9 })
    ];
    for (let index = 0; index < positions.length - 1; index += 1) {
      const start = positions[index];
      const end = positions[index + 1];
      const startDoorZ = start.z + entrySpecs[start.room].offsetZ;
      const endDoorZ = end.z + entrySpecs[end.room].offsetZ;
      const points = [new THREE.Vector3(start.x, -0.25, startDoorZ), new THREE.Vector3((start.x + end.x) / 2, -0.15, (startDoorZ + endDoorZ) / 2), new THREE.Vector3(end.x, -0.25, endDoorZ)];
      const curve = new THREE.QuadraticBezierCurve3(points[0], points[1], points[2]);
      const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
      scene.add(new THREE.Line(geometry, pathMaterial));
      for (let step = 2; step < 19; step += 2) {
        const progress = step / 20;
        const stone = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.07, 0.68),
          stoneMaterials[(index + step) % stoneMaterials.length]
        );
        stone.position.copy(curve.getPoint(progress));
        stone.position.y = -0.465;
        stone.rotation.y = -Math.atan2(curve.getTangent(progress).x, curve.getTangent(progress).z);
        scene.add(stone);
      }
    }

    buildPlayer();
    questionMark = makeTextSprite("?");
    questionMark.position.set(0, 4.7, -1);
    scene.add(questionMark);

    const particleCount = reducedMotion.matches ? 80 : 180;
    const positionsArray = new Float32Array(particleCount * 3);
    for (let index = 0; index < particleCount * 3; index += 3) {
      positionsArray[index] = (Math.random() - 0.5) * 34;
      positionsArray[index + 1] = Math.random() * 10;
      positionsArray[index + 2] = (Math.random() - 0.5) * 30;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positionsArray, 3));
    particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({ color: 0xb5eaff, size: 0.04, transparent: true, opacity: 0.75 }));
    scene.add(particles);

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    clock = new THREE.Clock();
    animate();
  }

  function buildPlayer() {
    player = new THREE.Group();
    player.position.set(-0.5, -0.5, 0.8);
    player.visible = false;

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.52, 28),
      new THREE.MeshBasicMaterial({ color: 0x17221c, transparent: true, opacity: 0.36, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.scale.set(1.2, 0.68, 1);
    player.add(shadow);

    playerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.53, 0.028, 8, 36),
      new THREE.MeshStandardMaterial({ color: 0xf2d477, emissive: 0x8c6e21, emissiveIntensity: 0.48, roughness: 0.42 })
    );
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.035;
    player.add(playerRing);

    playerRig = new THREE.Group();
    playerBody = new THREE.Group();
    playerRig.add(playerBody);

    const skin = new THREE.MeshStandardMaterial({ color: 0xe9bd91, roughness: 0.72 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x35231f, roughness: 0.88 });
    const greenTop = new THREE.MeshStandardMaterial({ color: 0x3f9258, roughness: 0.68 });
    const greenTrim = new THREE.MeshStandardMaterial({ color: 0x8bc578, roughness: 0.62 });
    const trousers = new THREE.MeshStandardMaterial({ color: 0x193d70, roughness: 0.74 });
    const shoeMaterial = new THREE.MeshStandardMaterial({ color: 0x303a3e, roughness: 0.72 });
    const darkDetail = new THREE.MeshStandardMaterial({ color: 0x282927, roughness: 0.76 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.55, 0.38), greenTop);
    torso.position.y = 1.08;
    playerBody.add(torso);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.075, 0.4), greenTrim);
    collar.position.set(0, 1.32, 0.015);
    playerBody.add(collar);
    const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.025), greenTrim);
    chestPocket.position.set(0.17, 1.11, 0.205);
    playerBody.add(chestPocket);
    [-0.08, 0.08].forEach((x) => {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf0cd69, metalness: 0.12, roughness: 0.42 }));
      stud.position.set(x, 1.08, 0.211);
      playerBody.add(stud);
    });

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.11, 14), skin);
    neck.position.y = 1.39;
    playerBody.add(neck);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.39, 18), skin);
    head.position.y = 1.63;
    playerBody.add(head);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hair);
    hairCap.position.set(0, 1.79, -0.005);
    playerBody.add(hairCap);
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.34), hair);
    fringe.scale.set(1.05, 0.72, 0.72);
    fringe.position.set(0, 1.76, 0.145);
    playerBody.add(fringe);
    const ponytailBun = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), hair);
    ponytailBun.position.set(0, 1.69, -0.235);
    playerBody.add(ponytailBun);
    const ponytail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.105, 0.46, 12), hair);
    ponytail.position.set(0, 1.43, -0.34);
    ponytail.rotation.x = -0.42;
    ponytail.rotation.z = -0.12;
    playerBody.add(ponytail);
    const hairTie = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.026, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf0c85e, roughness: 0.46 }));
    hairTie.position.set(0, 1.61, -0.27);
    playerBody.add(hairTie);

    [-0.078, 0.078].forEach((x) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), darkDetail);
      eye.position.set(x, 1.63, 0.229);
      playerBody.add(eye);
    });
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: 0x9a4f45, roughness: 0.8 }));
    smile.position.set(0, 1.55, 0.23);
    smile.rotation.z = Math.PI;
    playerBody.add(smile);

    leftArm = new THREE.Group();
    rightArm = new THREE.Group();
    [[leftArm, -1], [rightArm, 1]].forEach(([arm, side]) => {
      arm.position.set(side * 0.38, 1.26, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.4, 0.22), greenTop);
      sleeve.position.y = -0.2;
      arm.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.075, 0.225), greenTrim);
      cuff.position.y = -0.39;
      arm.add(cuff);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), skin);
      hand.position.y = -0.48;
      arm.add(hand);
      playerBody.add(arm);
    });

    leftLeg = new THREE.Group();
    rightLeg = new THREE.Group();
    [[leftLeg, -1], [rightLeg, 1]].forEach(([leg, side]) => {
      leg.position.set(side * 0.16, 0.62, 0);
      const trouserLeg = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.6, 0.31), trousers);
      trouserLeg.position.y = -0.16;
      leg.add(trouserLeg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.14, 0.39), shoeMaterial);
      foot.position.set(0, -0.54, 0.035);
      leg.add(foot);
      playerRig.add(leg);
    });

    directionMarker = new THREE.Group();
    directionMarker.position.y = 2.12;
    const markerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.018, 6, 24),
      new THREE.MeshStandardMaterial({ color: 0xd7e9a1, emissive: 0x799c4a, emissiveIntensity: 0.42, roughness: 0.46 })
    );
    markerHalo.rotation.x = -Math.PI / 2;
    directionMarker.add(markerHalo);
    const directionArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.28, 3),
      new THREE.MeshStandardMaterial({ color: 0xf4d06e, emissive: 0x987322, emissiveIntensity: 0.36, roughness: 0.42 })
    );
    directionArrow.rotation.x = Math.PI / 2;
    directionArrow.position.z = 0.19;
    directionMarker.add(directionArrow);
    player.add(directionMarker);
    player.add(playerRig);

    scene.add(player);
  }

  function buildTree(x, z, size) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09 * size, 0.14 * size, 0.9 * size, 10),
      new THREE.MeshStandardMaterial({ color: 0x69452d, roughness: 1 })
    );
    trunk.position.set(x, -0.05, z);
    const foliageMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x2f6b3b, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: 0x3f7d48, roughness: 0.92 })
    ];
    scene.add(trunk);
    [-0.22, 0.18].forEach((offset, index) => {
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.48 * size, 1),
        foliageMaterials[index]
      );
      crown.position.set(x + offset, 0.72 * size, z);
      crown.scale.y = 1.25;
      scene.add(crown);
    });
  }

  function buildLandmark(group, room, index) {
    const limestone = new THREE.MeshStandardMaterial({ color: 0xcbbd9d, roughness: 0.78, metalness: 0.02 });
    const sandstone = new THREE.MeshStandardMaterial({ color: 0xb5a48a, roughness: 0.72 });
    const charcoal = new THREE.MeshStandardMaterial({ color: 0x31383c, roughness: 0.38, metalness: 0.48 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x9b6944, roughness: 0.82 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x79aeb0, roughness: 0.22, metalness: 0.28, transparent: true, opacity: 0.82 });
    const baseMaterial = room === "education" ? limestone : room === "logic" ? sandstone : room === "lab" ? charcoal : room === "creative" ? wood : sandstone;
    const glowMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c45a, emissive: 0xd89f32, emissiveIntensity: 1.1 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.8, 0.28, 32), baseMaterial);
    base.position.y = 0.18;
    group.add(base);

    if (room === "education") {
      const building = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 1.7), baseMaterial);
      building.position.y = 1.05;
      group.add(building);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 0.8, 4), limestone);
      roof.position.y = 2.18;
      roof.rotation.y = Math.PI / 4;
      group.add(roof);
      [-0.78, -0.39, 0, 0.39, 0.78].forEach((x) => {
        const windowPanel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.03), glowMaterial);
        windowPanel.position.set(x, 1.18, 0.87);
        group.add(windowPanel);
      });
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.54, 2.2, 18), limestone);
      tower.position.set(1.18, 1.25, -0.18);
      group.add(tower);
      const fountain = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0x92a1a0, roughness: 0.75 }));
      fountain.position.set(0.05, 0.42, 1.72);
      group.add(fountain);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.04, 24), new THREE.MeshStandardMaterial({ color: 0x70b8c8, emissive: 0x39788a, emissiveIntensity: 0.35, roughness: 0.16 }));
      water.position.set(0.05, 0.54, 1.72);
      group.add(water);
      for (let column = -0.8; column <= 0.8; column += 0.8) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.4, 10), glowMaterial);
        post.position.set(column, 1.1, 0.95);
        group.add(post);
      }
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.18, 4), glowMaterial);
      cap.position.set(0, 3.15, 0);
      cap.rotation.y = Math.PI / 4;
      group.add(cap);
    } else if (room === "logic") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.35, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), sandstone);
      dome.position.y = 1.1;
      group.add(dome);
      const brain = new THREE.Group();
      brain.position.set(0, 2.65, 0.42);
      const brainMaterial = new THREE.MeshStandardMaterial({
        color: 0xd4a69a,
        roughness: 0.72,
        metalness: 0.04,
        emissive: 0x57383d,
        emissiveIntensity: 0.18
      });
      [-1, 1].forEach((side) => {
        const hemisphere = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 18), brainMaterial);
        hemisphere.position.x = side * 0.34;
        hemisphere.scale.set(0.78, 1, 0.82);
        brain.add(hemisphere);
        [-0.28, 0.04, 0.31].forEach((lobeOffset, index) => {
          const lobe = new THREE.Mesh(
            new THREE.SphereGeometry(index === 1 ? 0.29 : 0.25, 16, 12),
            brainMaterial
          );
          lobe.position.set(side * (0.34 + (index - 1) * 0.08), lobeOffset, 0.12 + (index % 2) * 0.08);
          lobe.scale.set(0.86, 0.9, 0.74);
          brain.add(lobe);
        });
      });
      const brainSeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.88, 8),
        new THREE.MeshStandardMaterial({ color: 0x754f50, roughness: 0.8 })
      );
      brainSeam.position.set(0, 0, 0.49);
      brain.add(brainSeam);
      group.add(brain);

      const coreGroup = new THREE.Group();
      coreGroup.position.set(0, 2.65, 1.1);
      const coreMaterial = new THREE.MeshStandardMaterial({
        color: 0x8f80b4,
        emissive: 0x594d9b,
        emissiveIntensity: 0.9,
        metalness: 0.36,
        roughness: 0.24,
        flatShading: true
      });
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), coreMaterial);
      core.userData.rotate = true;
      core.userData.rotateX = 0.011;
      coreGroup.add(core);
      const coreHighlight = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({
          color: 0x91e2e4,
          emissive: 0x4abfc8,
          emissiveIntensity: 1.1,
          metalness: 0.22,
          roughness: 0.2
        })
      );
      coreHighlight.userData.rotate = true;
      coreHighlight.userData.rotateX = -0.015;
      coreGroup.add(coreHighlight);
      group.add(coreGroup);

      [
        { radius: 0.92, color: 0xe2bd69, rotation: 0.18, speed: 0.006 },
        { radius: 1.08, color: 0x73cbd0, rotation: 1.08, speed: -0.004 },
        { radius: 1.22, color: 0xb8a2cc, rotation: -0.72, speed: 0.003 }
      ].forEach(({ radius, color, rotation, speed }) => {
        const energyMaterial = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.58,
          metalness: 0.38,
          roughness: 0.26
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 8, 64), energyMaterial);
        ring.position.copy(coreGroup.position);
        ring.rotation.x = rotation;
        ring.rotation.z = rotation * 0.45;
        ring.userData.rotate = true;
        ring.userData.rotateX = speed;
        group.add(ring);
      });
    } else if (room === "lab") {
      const brushedSteel = new THREE.MeshStandardMaterial({ color: 0x858b8a, roughness: 0.34, metalness: 0.68 });
      const darkSteel = new THREE.MeshStandardMaterial({ color: 0x292f32, roughness: 0.48, metalness: 0.52 });
      const benchTop = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.18, 2.15), new THREE.MeshStandardMaterial({ color: 0x454947, roughness: 0.68, metalness: 0.24 }));
      benchTop.position.set(0, 0.78, 0.18);
      group.add(benchTop);
      [-1.4, 1.4].forEach((x) => {
        [-0.62, 0.78].forEach((z) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 0.14), brushedSteel);
          leg.position.set(x, 0.34, z);
          group.add(leg);
        });
      });
      const frontRail = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 0.12), darkSteel);
      frontRail.position.set(0, 0.36, 0.8);
      group.add(frontRail);

      const shelfMaterial = new THREE.MeshStandardMaterial({ color: 0x515657, roughness: 0.55, metalness: 0.5 });
      [-1.45, 1.45].forEach((x) => {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.05, 0.1), brushedSteel);
        upright.position.set(x, 1.72, -0.88);
        group.add(upright);
      });
      [1.05, 1.72, 2.35].forEach((y) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 0.42), shelfMaterial);
        shelf.position.set(0, y, -0.88);
        group.add(shelf);
      });
      [-1.0, -0.45, 0.25, 0.82].forEach((x, index) => {
        const equipment = new THREE.Mesh(
          new THREE.BoxGeometry(0.35, 0.35 + (index % 2) * 0.17, 0.3),
          index % 2 ? darkSteel : brushedSteel
        );
        equipment.position.set(x, 1.32 + (index % 2) * 0.07, -0.82);
        group.add(equipment);
        const indicator = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 8, 8),
          new THREE.MeshStandardMaterial({ color: index % 2 ? 0x5abf7b : 0xe9b84b, emissive: index % 2 ? 0x267d45 : 0xb5761e, emissiveIntensity: 1.2 })
        );
        indicator.position.set(x, 1.42, -0.63);
        group.add(indicator);
      });

      const scopeBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.78, 0.52), darkSteel);
      scopeBody.position.set(-0.88, 1.42, -0.32);
      group.add(scopeBody);
      const scopeScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.48),
        new THREE.MeshStandardMaterial({ color: 0x253d33, emissive: 0x183c29, emissiveIntensity: 0.7, roughness: 0.3 })
      );
      scopeScreen.position.set(-0.88, 1.47, -0.045);
      group.add(scopeScreen);
      const wavePoints = [];
      for (let point = 0; point <= 40; point += 1) {
        const x = -1.18 + (point / 40) * 0.6;
        const y = 1.46 + Math.sin(point * 0.58) * (point % 9 < 2 ? 0.11 : 0.025);
        wavePoints.push(new THREE.Vector3(x, y, -0.025));
      }
      const waveform = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(wavePoints),
        new THREE.LineBasicMaterial({ color: 0x8be29b })
      );
      group.add(waveform);
      const knobMaterial = new THREE.MeshStandardMaterial({ color: 0xc3c2b9, roughness: 0.28, metalness: 0.7 });
      [-1.16, -0.92, -0.68].forEach((x) => {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12), knobMaterial);
        knob.position.set(x, 1.0, 0.1);
        knob.rotation.x = Math.PI / 2;
        group.add(knob);
      });

      const pcbMaterial = new THREE.MeshStandardMaterial({ color: 0x246442, roughness: 0.55, metalness: 0.18 });
      const circuitBoard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.68), pcbMaterial);
      circuitBoard.position.set(0.3, 0.91, 0.48);
      group.add(circuitBoard);
      const copper = new THREE.MeshStandardMaterial({ color: 0xb87342, roughness: 0.35, metalness: 0.62 });
      [-0.22, 0, 0.22].forEach((offset) => {
        const trace = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, 0.48), copper);
        trace.position.set(0.3 + offset, 0.96, 0.48);
        group.add(trace);
      });
      const resistor = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0xd7b77b, roughness: 0.65 }));
      resistor.position.set(0.32, 1.08, 0.45);
      resistor.rotation.z = Math.PI / 2;
      group.add(resistor);

      const monitorMaterial = new THREE.MeshStandardMaterial({ color: 0x31383c, roughness: 0.36, metalness: 0.5 });
      [0.48, 1.12].forEach((x, index) => {
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.08), brushedSteel);
        stand.position.set(x, 1.16, -0.28);
        group.add(stand);
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.08), monitorMaterial);
        monitor.position.set(x, 1.48, -0.28);
        group.add(monitor);
        const screenColor = index ? 0x45b7bf : 0x83c96d;
        const display = new THREE.Mesh(
          new THREE.PlaneGeometry(0.52, 0.39),
          new THREE.MeshStandardMaterial({ color: screenColor, emissive: screenColor, emissiveIntensity: 0.72, roughness: 0.24 })
        );
        display.position.set(x, 1.49, -0.231);
        group.add(display);
      });

      const wireMaterial = new THREE.MeshStandardMaterial({ color: 0xd26a3d, roughness: 0.42, metalness: 0.14 });
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.45, 0.98, 0.76),
        new THREE.Vector3(-0.35, 1.18, 0.62),
        new THREE.Vector3(-0.08, 1.03, 0.4),
        new THREE.Vector3(0.02, 0.98, 0.2)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 24, 0.025, 6, false), wireMaterial));
      const yellow = new THREE.MeshStandardMaterial({ color: 0xe2b633, roughness: 0.42, metalness: 0.35 });
      const robotBase = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.25), darkSteel);
      robotBase.position.set(1.28, 0.98, 0.4);
      group.add(robotBase);
      const robotArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.74, 0.14), yellow);
      robotArm.position.set(1.26, 1.39, 0.38);
      robotArm.rotation.z = -0.3;
      group.add(robotArm);
      const robotJoint = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), darkSteel);
      robotJoint.position.set(1.39, 1.73, 0.38);
      group.add(robotJoint);
      const cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.3, 0.85, 0.82),
        new THREE.Vector3(-1.0, 0.55, 1.04),
        new THREE.Vector3(-0.4, 0.55, 1.05),
        new THREE.Vector3(0.18, 0.83, 0.8)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 24, 0.025, 6, false), new THREE.MeshStandardMaterial({ color: 0x343b3c, roughness: 0.7 })));
    } else if (room === "creative") {
      const terracotta = new THREE.MeshStandardMaterial({ color: 0xb55f42, roughness: 0.78 });
      const creamPlaster = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.86 });
      const pavilion = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.65, 1.8), creamPlaster);
      pavilion.position.set(-0.12, 1.03, -0.18);
      group.add(pavilion);
      const timberFrame = new THREE.MeshStandardMaterial({ color: 0x805436, roughness: 0.83 });
      [-1.22, 1.04].forEach((x) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.72, 0.13), timberFrame);
        post.position.set(x, 1.04, 0.78);
        group.add(post);
      });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 0.85, 4), terracotta);
      roof.position.set(-0.12, 2.26, -0.18);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 0.13), timberFrame);
      fascia.position.set(-0.12, 1.86, 0.78);
      group.add(fascia);
      const windowMaterial = new THREE.MeshStandardMaterial({
        color: 0xffd88a,
        emissive: 0xf2a947,
        emissiveIntensity: 1.15,
        roughness: 0.2
      });
      [-0.75, 0.08, 0.72].forEach((x) => {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.04), windowMaterial);
        window.position.set(x, 1.16, 0.75);
        group.add(window);
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.55, 0.06), timberFrame);
        mullion.position.set(x, 1.16, 0.79);
        group.add(mullion);
      });
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.98, 0.09), timberFrame);
      door.position.set(0.78, 0.72, 0.83);
      group.add(door);
      const studioLamp = new THREE.PointLight(0xffc66e, 1.35, 6);
      studioLamp.position.set(0, 2.1, 1.2);
      group.add(studioLamp);

      const easelWood = new THREE.MeshStandardMaterial({ color: 0x9a6842, roughness: 0.8 });
      const easelCanvas = new THREE.MeshStandardMaterial({ color: 0xf1e5c8, roughness: 0.93 });
      const easelFrame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.12, 0.09), easelWood);
      easelFrame.position.set(-1.22, 1.24, 1.42);
      easelFrame.rotation.z = -0.14;
      group.add(easelFrame);
      const canvas = new THREE.Mesh(new THREE.PlaneGeometry(0.73, 0.91), easelCanvas);
      canvas.position.set(-1.22, 1.25, 1.475);
      canvas.rotation.z = -0.14;
      group.add(canvas);
      const easelLeg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.55, 0.09), easelWood);
      easelLeg.position.set(-1.22, 0.83, 1.32);
      easelLeg.rotation.z = -0.12;
      group.add(easelLeg);
      const sketchStroke = new THREE.MeshStandardMaterial({ color: 0x544d4b, roughness: 0.9 });
      [[-1.39, 1.38, 0.26], [-1.17, 1.42, 0.32], [-1.27, 1.12, 0.23]].forEach(([x, y, width]) => {
        const stroke = new THREE.Mesh(new THREE.BoxGeometry(width, 0.025, 0.015), sketchStroke);
        stroke.position.set(x, y, 1.49);
        stroke.rotation.z = -0.18;
        group.add(stroke);
      });
      const paletteColors = [0xdc3d32, 0xf5c84b, 0x2f7eb4, 0x50a36a, 0xc36a9c];
      const palette = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12), new THREE.MeshStandardMaterial({ color: 0xd6b581, roughness: 0.82 }));
      palette.scale.set(1.35, 0.22, 1);
      palette.position.set(1.23, 1.31, 1.15);
      group.add(palette);
      paletteColors.forEach((color, paletteIndex) => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.36 }));
        orb.position.set(0.95 + (paletteIndex % 3) * 0.23, 1.39 + Math.floor(paletteIndex / 3) * 0.035, 1.16 + Math.floor(paletteIndex / 3) * 0.2);
        group.add(orb);
      });
      const brushJar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0x879a73, roughness: 0.38, metalness: 0.12, transparent: true, opacity: 0.9 }));
      brushJar.position.set(0.64, 1.08, 1.0);
      group.add(brushJar);
      for (let brush = 0; brush < 5; brush += 1) {
        const bristle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.65 + (brush % 2) * 0.14, 6), new THREE.MeshStandardMaterial({ color: brush % 2 ? 0x3e3027 : 0x6f4930, roughness: 0.86 }));
        bristle.position.set(0.5 + brush * 0.07, 1.53 + (brush % 2) * 0.07, 1.0);
        bristle.rotation.z = (brush - 2) * 0.08;
        group.add(bristle);
      }
      const sideTable = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.62), timberFrame);
      sideTable.position.set(1.16, 0.88, -0.82);
      group.add(sideTable);
      const musicPlayer = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.38), new THREE.MeshStandardMaterial({ color: 0x3b4140, roughness: 0.42, metalness: 0.42 }));
      musicPlayer.position.set(1.16, 1.05, -0.82);
      group.add(musicPlayer);
      const playerDial = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 20), new THREE.MeshStandardMaterial({ color: 0xcca34c, metalness: 0.55, roughness: 0.26 }));
      playerDial.position.set(1.16, 1.18, -0.82);
      group.add(playerDial);
      const bookColors = [0x6e8062, 0xb96d52, 0xd1b87b];
      bookColors.forEach((color, bookIndex) => {
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.24), new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
        book.position.set(-0.9 + bookIndex * 0.19, 2.47, -0.72);
        book.rotation.z = (bookIndex - 1) * 0.08;
        group.add(book);
      });
    } else {
      globe = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 32, 32),
        new THREE.MeshStandardMaterial({ color: 0x1d6fa3, roughness: 0.32, metalness: 0.12, emissive: 0x0a3f64, emissiveIntensity: 0.32 })
      );
      globe.add(sphere);
      const continentMaterial = new THREE.MeshStandardMaterial({
        color: 0x4f8647,
        roughness: 0.82,
        emissive: 0x1f4e28,
        emissiveIntensity: 0.12
      });
      [
        [-0.58, 0.42, 0.86, 0.42],
        [0.48, 0.18, 0.72, 0.34],
        [0.1, -0.48, 0.56, 0.28],
        [-0.7, -0.32, 0.58, 0.22]
      ].forEach(([x, y, z, size]) => {
        const continent = new THREE.Mesh(
          new THREE.SphereGeometry(size, 12, 8),
          continentMaterial
        );
        continent.scale.z = 0.12;
        continent.position.set(x, y, z);
        continent.rotation.z = x * 0.25;
        globe.add(continent);
      });
      const cloudMaterial = new THREE.MeshStandardMaterial({
        color: 0xf3f4ec,
        roughness: 0.9,
        transparent: true,
        opacity: 0.58
      });
      [[-0.72, 0.72, 0.75], [0.64, 0.48, 0.82], [0.05, -0.12, 1.12]].forEach(([x, y, z]) => {
        const cloud = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), cloudMaterial);
        cloud.scale.set(1.8, 0.28, 0.3);
        cloud.position.set(x, y, z);
        globe.add(cloud);
      });
      [0, Math.PI / 2].forEach((rotation) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.018, 8, 64), new THREE.MeshStandardMaterial({ color: 0xe1bd62, emissive: 0xc88d28, emissiveIntensity: 1 }));
        ring.rotation.x = rotation;
        globe.add(ring);
      });
      globe.position.y = 2.05;
      group.add(globe);
      const label = makeTextSprite("05");
      label.scale.set(1.1, 0.55, 1);
      label.position.set(0, 3.55, 0);
      group.add(label);
    }
    const label = makeTextSprite(String(index + 1).padStart(2, "0"));
    label.position.set(0, 3.8, 0);
    group.add(label);
  }

  function zoomToLandmark(name) {
    if (!THREE || !camera) return;
    const target = landmarks.find((item) => item.userData.room === name);
    if (!target) return;
    cameraTarget = new THREE.Vector3(target.position.x * 0.55, 4.8, target.position.z + 7.5);
    cameraLookAtTarget = new THREE.Vector3(target.position.x, 1.15, target.position.z);
  }

  function getNextRoom() {
    return mapRoomOrder.find((room) => !completed.has(room)) || (completed.size >= 4 ? "final" : "");
  }

  function isInsideLandmark(x, z) {
    return landmarks.some((landmark) => {
      const { footprint } = landmark.userData;
      if (!footprint) return false;
      const margin = 0.3;
      return x >= landmark.position.x - footprint.halfWidth - margin
        && x <= landmark.position.x + footprint.halfWidth + margin
        && z >= landmark.position.z + footprint.minZ - margin
        && z <= landmark.position.z + footprint.maxZ + margin;
    });
  }

  function isOnIsland(x, z) {
    return x * x + z * z <= 11.5 * 11.5;
  }

  function walkToRoom(room, dash) {
    if (!player || !room) return;
    const target = landmarks.find((item) => item.userData.room === room);
    if (!target || (room === "final" && completed.size < 4)) return;
    walkingTarget = target.userData.entrance.clone();
    isDashing = Boolean(dash);
  }

  function requestRoom(room) {
    if (!roomNames[room]) return;
    if (room === "final" && completed.size < 4) {
      if (guideMessage) guideMessage.textContent = "I need to find my four room clues before I can reach the final globe.";
      return;
    }
    if (isNearEntrance(room)) {
      setRoomView(room);
      return;
    }
    walkToRoom(room, false);
    if (guideMessage) guideMessage.textContent = `I’ll walk to the entrance of my ${roomNames[room]} Room first.`;
  }

  function updatePlayer(delta) {
    if (!player || !player.visible || currentScreen !== "map" || !clueJournal.hidden) return;
    const right = movementKeys.has("d") || movementKeys.has("arrowright") ? 1 : 0;
    const left = movementKeys.has("a") || movementKeys.has("arrowleft") ? 1 : 0;
    const down = movementKeys.has("s") || movementKeys.has("arrowdown") ? 1 : 0;
    const up = movementKeys.has("w") || movementKeys.has("arrowup") ? 1 : 0;
    let moveX = right - left;
    let moveZ = down - up;
    let moving = moveX !== 0 || moveZ !== 0;

    if (moving) {
      walkingTarget = null;
      isDashing = false;
    } else if (walkingTarget) {
      moveX = walkingTarget.x - player.position.x;
      moveZ = walkingTarget.z - player.position.z;
      const distance = Math.hypot(moveX, moveZ);
      if (distance < 0.12) {
        walkingTarget = null;
        isDashing = false;
        moveX = 0;
        moveZ = 0;
      } else {
        moveX /= distance;
        moveZ /= distance;
        moving = true;
      }
    }

    if (moving) {
      const length = Math.hypot(moveX, moveZ) || 1;
      moveX /= length;
      moveZ /= length;
      const speed = isDashing ? 6.1 : 3.65;
      const nextX = player.position.x + moveX * speed * delta;
      const nextZ = player.position.z + moveZ * speed * delta;
      const currentX = player.position.x;
      const currentZ = player.position.z;
      if (isOnIsland(nextX, nextZ) && !isInsideLandmark(nextX, nextZ)) {
        player.position.x = nextX;
        player.position.z = nextZ;
      } else {
        if (isOnIsland(nextX, currentZ) && !isInsideLandmark(nextX, currentZ)) player.position.x = nextX;
        if (isOnIsland(player.position.x, nextZ) && !isInsideLandmark(player.position.x, nextZ)) player.position.z = nextZ;
      }
      moveX = player.position.x - currentX;
      moveZ = player.position.z - currentZ;
      moving = Math.hypot(moveX, moveZ) > 0.0001;
      if (moving) player.rotation.y = Math.atan2(moveX, moveZ);
    }

    if (moving) walkingAnimationTime += delta * (isDashing ? 12 : 8);
    const swing = reducedMotion.matches || !moving ? 0 : Math.sin(walkingAnimationTime) * 0.58;
    const bob = reducedMotion.matches || !moving ? 0 : Math.abs(Math.sin(walkingAnimationTime * 2)) * 0.045;
    if (leftLeg) leftLeg.rotation.x = swing;
    if (rightLeg) rightLeg.rotation.x = -swing;
    if (leftArm) leftArm.rotation.x = -swing * 0.78;
    if (rightArm) rightArm.rotation.x = swing * 0.78;
    if (playerRig) playerRig.position.y = bob;
    if (playerBody) playerBody.rotation.z = reducedMotion.matches || !moving ? 0 : Math.cos(walkingAnimationTime) * 0.035;
    if (directionMarker) directionMarker.position.y = 2.12 + bob;
    if (playerRing && !reducedMotion.matches) {
      const pulse = moving ? 1 + Math.sin(performance.now() * 0.01) * 0.06 : 1;
      playerRing.scale.set(pulse, pulse, 1);
    }
    game.dataset.moving = String(moving);

    updateNearbyRoom();
  }

  function updateNearbyRoom() {
    if (!player || currentScreen !== "map" || !proximityPrompt) return;
    const nearest = landmarks
      .filter((item) => !completed.has(item.userData.room) && (item.userData.room !== "final" || completed.size >= 4))
      .map((item) => ({
        room: item.userData.room,
        distance: Math.hypot(player.position.x - item.userData.entrance.x, player.position.z - item.userData.entrance.z),
        radius: item.userData.entryRadius
      }))
      .filter((item) => item.distance <= item.radius)
      .sort((a, b) => a.distance - b.distance)[0];
    nearbyRoom = nearest ? nearest.room : "";
    proximityPrompt.hidden = !nearbyRoom;
    if (nearest && proximityMessage) proximityMessage.textContent = `I’m at the ${roomNames[nearest.room]} entrance. Press E or Enter to go inside.`;
    if (nearest) clearEntryHint();
  }

  function enterNearbyRoom() {
    if (nearbyRoom) setRoomView(nearbyRoom);
  }

  function walkToNextStop(dash) {
    const nextRoom = getNextRoom();
    if (!nextRoom) return;
    walkToRoom(nextRoom, dash);
    if (guideMessage) guideMessage.textContent = `I’m heading toward my ${roomNames[nextRoom]} Room. Follow along, or use WASD to walk yourself.`;
  }

  function toggleJournal() {
    if (!clueJournal) return;
    if (clueJournal.hidden) {
      journalPreviousScreen = currentScreen;
      movementKeys.clear();
      walkingTarget = null;
      proximityPrompt.hidden = true;
      updateJournal();
      clueJournal.hidden = false;
      const closeButton = clueJournal.querySelector("[data-journal-close]");
      if (closeButton) closeButton.focus();
    } else {
      clueJournal.hidden = true;
      if (journalPreviousScreen === "map") updateNearbyRoom();
      game.focus({ preventScroll: true });
    }
  }

  function handleGameKeys(event) {
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input,textarea,select,[contenteditable=true]"))) return;
    const bounds = game.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) return;
    const key = event.key.toLowerCase();
    if (key === "escape") {
      if (!clueJournal.hidden) {
        clueJournal.hidden = true;
        showMap();
      } else if (currentScreen !== "intro") {
        showMap();
      }
      return;
    }
    if (key === "m") {
      soundEnabled = !soundEnabled;
      updateSound();
      if (soundEnabled) playTone("success");
      event.preventDefault();
      return;
    }
    if (key === "j" && currentScreen !== "intro") {
      toggleJournal();
      event.preventDefault();
      return;
    }
    if (!clueModal.hidden && (key === "enter" || key === "e")) {
      const continueButton = game.querySelector("[data-mystery-clue-continue]");
      if (continueButton) continueButton.click();
      event.preventDefault();
      return;
    }
    if (key === "e" && currentScreen !== "map" && currentScreen !== "intro") {
      const actionSelectors = {
        education: "[data-check-education]",
        logic: "[data-check-logic]",
        creative: "[data-check-creative]",
        final: "[data-view-profile]"
      };
      const action = actionSelectors[currentScreen]
        ? roomPanel.querySelector(actionSelectors[currentScreen])
        : roomPanel.querySelector("[data-lab-check]:not(:disabled)");
      if (action) action.click();
      event.preventDefault();
      return;
    }
    if (key === "pageup" && currentScreen === "map") {
      walkToNextStop(true);
      event.preventDefault();
      return;
    }
    if (key === "pagedown" && currentScreen === "map") {
      walkingTarget = null;
      isDashing = false;
      movementKeys.clear();
      event.preventDefault();
      return;
    }
    if ((key === "e" || key === "enter") && currentScreen === "map") {
      if (nearbyRoom) enterNearbyRoom();
      else showEntryHint();
      event.preventDefault();
      return;
    }
    if (currentScreen === "map" && ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      movementKeys.add(key);
      event.preventDefault();
    }
  }

  function updateSignpostPositions() {
    if (!THREE || !camera || currentScreen !== "map" || !pills.length) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    camera.updateMatrixWorld();
    const offsets = {
      education: [-10, 18],
      logic: [-8, -20],
      lab: [0, 20],
      creative: [12, -18],
      final: [14, 18]
    };
    pills.forEach((button) => {
      const landmark = landmarks.find((item) => item.userData.room === button.dataset.openRoom);
      if (!landmark) return;
      const point = new THREE.Vector3(landmark.position.x, 4.65, landmark.position.z);
      point.project(camera);
      const [offsetX, offsetY] = offsets[button.dataset.openRoom] || [0, 0];
      const x = ((point.x + 1) / 2) * width + offsetX;
      const y = ((1 - point.y) / 2) * height + offsetY;
      button.style.left = `${Math.max(68, Math.min(width - 68, x))}px`;
      button.style.top = `${Math.max(110, Math.min(height - 10, y))}px`;
    });
  }

  function animate() {
    frameId = window.requestAnimationFrame(animate);
    if (!renderer || !camera || !scene) return;
    const delta = clock ? Math.min(clock.getDelta(), 0.05) : 0.016;
    updatePlayer(delta);
    if (currentScreen === "map" && player) {
      const desiredCamera = new THREE.Vector3(player.position.x + mouseX * 0.3, 12 + mouseY * 0.12, player.position.z + 14.5);
      const desiredLook = new THREE.Vector3(player.position.x, 0.15, player.position.z);
      camera.position.lerp(desiredCamera, reducedMotion.matches ? 1 : 0.045);
      if (!cameraLookAtTarget) cameraLookAtTarget = desiredLook.clone();
      cameraLookAtTarget.lerp(desiredLook, reducedMotion.matches ? 1 : 0.05);
    } else if (cameraTarget) {
      camera.position.lerp(cameraTarget, reducedMotion.matches ? 1 : 0.035);
    }
    if (cameraLookAtTarget) camera.lookAt(cameraLookAtTarget);
    if (!reducedMotion.matches) {
      if (particles) particles.rotation.y += 0.00045;
      if (questionMark) questionMark.position.y = 4.7 + Math.sin(performance.now() * 0.0012) * 0.18;
      landmarks.forEach((landmark) => {
        landmark.traverse((child) => {
          if (child.userData.rotate) {
            child.rotation.y += child.userData.rotateY || 0.008;
            child.rotation.x += child.userData.rotateX || 0;
          }
        });
      });
      if (globe) globe.rotation.y += 0.003;
    }
    updateSignpostPositions();
    renderer.render(scene, camera);
  }

  function resizeScene() {
    if (!renderer || !camera) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  async function initThree() {
    try {
      THREE = await import("https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js");
      buildScene();
    } catch (_) {
      canvas.hidden = true;
      fallback.hidden = false;
    }
  }

  soundButton.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    updateSound();
    if (soundEnabled) playTone("success");
  });
  restartButton.addEventListener("click", resetCase);
  game.querySelector("[data-mystery-start]").addEventListener("click", () => {
    currentScreen = "map";
    intro.hidden = true;
    if (player) {
      player.visible = true;
      player.position.set(-0.5, -0.5, 0.8);
      walkingAnimationTime = 0;
    }
    if (signpostNav) signpostNav.hidden = false;
    if (guideCompanion) guideCompanion.hidden = false;
    if (keybar) keybar.hidden = false;
    updateGuideMessage("map");
    restartButton.hidden = false;
    game.dataset.state = "map";
    cameraTarget = null;
    cameraLookAtTarget = new THREE.Vector3(0, 1.2, 0);
    game.focus({ preventScroll: true });
  });
  game.querySelector("[data-mystery-clue-continue]").addEventListener("click", () => {
    clueModal.hidden = true;
    showMap();
  });
  game.querySelector("[data-back-map]").addEventListener("click", showMap);
  pills.forEach((pill) => pill.addEventListener("click", () => requestRoom(pill.dataset.openRoom)));
  if (nextStopButton) nextStopButton.addEventListener("click", () => walkToNextStop(false));
  if (enterNearbyButton) enterNearbyButton.addEventListener("click", enterNearbyRoom);
  const journalClose = game.querySelector("[data-journal-close]");
  if (journalClose) journalClose.addEventListener("click", toggleJournal);
  window.addEventListener("keydown", handleGameKeys);
  window.addEventListener("keyup", (event) => movementKeys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => movementKeys.clear());

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    mouseY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  });
  canvas.addEventListener("click", (event) => {
    if (!renderer || !camera || !raycaster) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(landmarks, true);
    if (!hits.length) return;
    let target = hits[0].object;
    while (target.parent && !target.userData.room) target = target.parent;
    requestRoom(target.userData.room || target.parent?.userData?.room);
  });
  window.addEventListener("resize", resizeScene);

  setupGuideImages(game);
  updateSound();
  resetCase();
  initThree();
})();