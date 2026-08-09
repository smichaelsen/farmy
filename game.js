(() => {
  "use strict";

  const STORAGE_KEY = "sprout-hollow-save-v1";
  const levelThresholds = [0, 2, 5, 9, 14, 20];
  const buildCatalog = [
    { id: "garden", name: "Garden Bed", icon: "🌱", effect: "+ 🌱", cost: 4, unlock: 1, repeat: true, max: 3 },
    { id: "fountain", name: "Rainbell Fountain", icon: "⛲", effect: "⚡ faster", cost: 8, unlock: 2 },
    { id: "bakery", name: "Sunny Oven", icon: "🥧", effect: "+2 ☀ each", cost: 14, unlock: 3 },
    { id: "bridge", name: "Cloud Bridge", icon: "🌈", effect: "☁ → 🌙", cost: 22, unlock: 4 },
    { id: "treehouse", name: "Grand Treehouse", icon: "🌳", effect: "★ big party", cost: 30, unlock: 5 }
  ];

  const initialState = () => ({
    suns: 3,
    leaves: 0,
    plots: [{ id: "berry-1", type: "berry", status: "empty", readyAt: 0 }],
    built: [],
    sound: true,
    welcomed: false,
    harvests: 0,
    moonHarvests: 0
  });

  let state = loadState();
  let audioContext;
  let tickTimer;

  const $ = (selector) => document.querySelector(selector);
  const els = {
    sunCount: $("#sun-count"), leafCount: $("#leaf-count"), levelNumber: $("#level-number"),
    levelFill: $("#level-fill"), nextUnlock: $("#next-unlock"), buildCards: $("#build-cards"),
    dockMessage: $("#dock-message"), plots: $("#plots"), moonPlot: $("#moon-plot"), pip: $("#pip"),
    pipBubble: $("#pip-bubble"), floaters: $("#floaters"), celebration: $("#celebration"),
    welcome: $("#welcome"), world: $("#world"), resetDialog: $("#reset-dialog")
  };

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Array.isArray(saved.plots) || !Array.isArray(saved.built)) return initialState();
      return { ...initialState(), ...saved };
    } catch { return initialState(); }
  }

  function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  function level() {
    let current = 1;
    for (let i = 1; i < levelThresholds.length; i += 1) if (state.leaves >= levelThresholds[i]) current = i + 1;
    return Math.min(current, 6);
  }
  function growTime(type) {
    const base = type === "moon" ? 5600 : 3400;
    return state.built.includes("fountain") ? Math.round(base * .68) : base;
  }
  function harvestValue(type) {
    const base = type === "moon" ? 7 : 4;
    return base + (state.built.includes("bakery") ? 2 : 0);
  }

  function render() {
    const oldSun = Number(els.sunCount.textContent);
    els.sunCount.textContent = state.suns;
    els.leafCount.textContent = state.leaves;
    if (oldSun !== state.suns) bump(els.sunCount.closest(".resource-pill"));

    const currentLevel = level();
    els.levelNumber.textContent = currentLevel;
    const floor = levelThresholds[currentLevel - 1] ?? levelThresholds.at(-1);
    const ceiling = levelThresholds[currentLevel] ?? floor;
    const percent = ceiling === floor ? 100 : ((state.leaves - floor) / (ceiling - floor)) * 100;
    els.levelFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    const future = buildCatalog.find((item) => item.unlock > currentLevel && !state.built.includes(item.id));
    const availableGoal = buildCatalog.find((item) => {
      if (item.repeat) return state.plots.filter((plot) => plot.type === "berry").length < item.max;
      return !state.built.includes(item.id);
    });
    const next = future || availableGoal;
    els.nextUnlock.innerHTML = next ? `<span>${next.icon}</span><small>${future ? "next" : "goal"}</small>` : `<span>★</span><small>hero</small>`;
    els.world.classList.toggle("complete", state.built.includes("treehouse"));

    renderPlots();
    renderBuildings();
    renderBuildCards();
    updateGuide();
    $("#sound-button").textContent = state.sound ? "♪" : "×";
    $("#sound-button").setAttribute("aria-label", state.sound ? "Turn sound off" : "Turn sound on");
    els.welcome.classList.toggle("closed", state.welcomed);
    $("#game").inert = !state.welcomed;
    saveState();
  }

  function renderPlots() {
    const berryPlots = state.plots.filter((plot) => plot.type === "berry");
    const berryIds = new Set(berryPlots.map((plot) => plot.id));
    els.plots.querySelectorAll(".berry-plot[data-plot-id]").forEach((button) => {
      if (!berryIds.has(button.dataset.plotId)) button.remove();
    });
    berryPlots.forEach((plot, index) => {
      let button = els.plots.querySelector(`[data-plot-id="${plot.id}"]`);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "plot berry-plot empty";
        button.dataset.plotId = plot.id;
        button.innerHTML = `<span class="soil-lines"></span><span class="plant"></span><span class="plot-sparkles">✦</span>`;
        els.plots.append(button);
      }
      paintPlot(button, plot, index === 0 && state.harvests === 0);
    });

    const moon = state.plots.find((plot) => plot.type === "moon");
    if (moon) {
      els.moonPlot.classList.remove("hidden");
      els.moonPlot.dataset.plotId = moon.id;
      els.moonPlot.innerHTML = `<span class="soil-lines"></span><span class="plant"></span><span class="plot-sparkles">✦</span>`;
      paintPlot(els.moonPlot, moon, state.moonHarvests === 0);
    } else {
      els.moonPlot.className = "plot moon-plot hidden";
      els.moonPlot.removeAttribute("data-plot-id");
      els.moonPlot.removeAttribute("aria-label");
      els.moonPlot.innerHTML = "";
    }
  }

  function paintPlot(button, plot, first) {
    if (plot.status === "growing" && Date.now() >= plot.readyAt) plot.status = "ready";
    button.className = `plot ${plot.type === "moon" ? "moon-plot" : "berry-plot"} ${plot.status}${first ? " first-plot" : ""}`;
    button.setAttribute("aria-label", `${plot.status === "empty" ? "Empty" : plot.status === "ready" ? "Ready to harvest" : "Growing"} ${plot.type === "moon" ? "moonberry" : "sunberry"} garden bed`);
    const oldProgress = button.querySelector(".progress-ring");
    if (oldProgress) oldProgress.remove();
    if (plot.status === "growing") {
      const progress = document.createElement("span");
      progress.className = "progress-ring";
      const remaining = Math.max(100, plot.readyAt - Date.now());
      progress.style.setProperty("--grow-time", `${remaining}ms`);
      progress.innerHTML = "<i></i>";
      button.append(progress);
    }
  }

  function renderBuildings() {
    $("#fountain").classList.toggle("hidden", !state.built.includes("fountain"));
    $("#bakery").classList.toggle("hidden", !state.built.includes("bakery"));
    $("#treehouse").classList.toggle("hidden", !state.built.includes("treehouse"));
    $("#home").classList.toggle("hidden", state.built.includes("treehouse"));
    const bridgeBuilt = state.built.includes("bridge");
    $("#bridge").classList.toggle("hidden", !bridgeBuilt);
    $("#far-island").classList.toggle("unlocked", bridgeBuilt);
    $("#far-island").classList.toggle("locked", !bridgeBuilt);
    $("#far-island").setAttribute("aria-hidden", String(!bridgeBuilt));
  }

  function renderBuildCards() {
    const currentLevel = level();
    els.buildCards.innerHTML = "";
    buildCatalog.forEach((item) => {
      const gardenCount = state.plots.filter((plot) => plot.type === "berry").length;
      const sold = item.repeat ? gardenCount >= item.max : state.built.includes(item.id);
      if (sold) return;
      const locked = currentLevel < item.unlock;
      const cost = item.id === "garden" ? item.cost + Math.max(0, gardenCount - 1) * 3 : item.cost;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `build-card${!locked && state.suns >= cost ? " affordable" : ""}`;
      card.dataset.buildId = item.id;
      card.dataset.cost = cost;
      card.disabled = locked;
      card.setAttribute("aria-label", locked ? `${item.name}, unlocks at garden ${item.unlock}` : `Build ${item.name} for ${cost} sun drops`);
      card.innerHTML = `<span class="build-card-icon">${locked ? "?" : item.icon}</span><span><b>${locked ? "Mystery" : item.name}</b>${locked ? "" : `<small class="effect">${item.effect}</small>`}<span class="cost">${locked ? `<span>♥</span>${levelThresholds[item.unlock - 1]}` : `<span>☀</span>${cost}`}</span></span>${locked ? `<em class="lock-label">GARDEN ${item.unlock}</em>` : ""}`;
      els.buildCards.append(card);
    });
  }

  function updateGuide() {
    const ready = state.plots.find((plot) => plot.status === "ready");
    const freshMoon = state.plots.find((plot) => plot.type === "moon" && plot.status === "empty" && state.moonHarvests === 0);
    const empty = freshMoon || state.plots.find((plot) => plot.status === "empty");
    const affordable = buildCatalog.find((item) => {
      const count = state.plots.filter((plot) => plot.type === "berry").length;
      const sold = item.repeat ? count >= item.max : state.built.includes(item.id);
      const cost = item.id === "garden" ? item.cost + Math.max(0, count - 1) * 3 : item.cost;
      return !sold && level() >= item.unlock && state.suns >= cost;
    });
    if (ready) setGuide(ready.type === "moon" ? "🌙" : "☀", "Pick the sparkly berries!", ready);
    else if (empty) setGuide("🌱", empty.type === "moon" ? "Plant a moonberry!" : "Tap a garden bed!", empty);
    else if (affordable) setGuide(affordable.icon, `You can build ${affordable.name}!`);
    else setGuide("✨", "Watch it grow...");

    if (ready) els.dockMessage.textContent = "A garden is sparkling!";
    else if (affordable) els.dockMessage.textContent = `${affordable.name} is ready to build`;
    else {
      const gardenCount = state.plots.filter((plot) => plot.type === "berry").length;
      const pending = buildCatalog.find((item) => {
        const sold = item.repeat ? gardenCount >= item.max : state.built.includes(item.id);
        return !sold && level() >= item.unlock;
      });
      const pendingCost = pending?.id === "garden" ? pending.cost + Math.max(0, gardenCount - 1) * 3 : pending?.cost;
      if (pending) {
        const needed = Math.max(0, pendingCost - state.suns);
        els.dockMessage.textContent = `${needed} more sun${needed === 1 ? "" : "s"} for ${pending.name}`;
      }
      else if (level() < 6) els.dockMessage.textContent = "Grow berries to find new things";
      else els.dockMessage.textContent = "Your hollow is blooming!";
    }
  }

  function setGuide(icon, text, targetPlot) {
    els.pipBubble.querySelector("span").textContent = icon;
    els.pipBubble.querySelector("b").textContent = text;
    if (targetPlot) {
      const index = state.plots.findIndex((plot) => plot.id === targetPlot.id);
      if (targetPlot.type === "moon") { els.pip.style.left = "67%"; els.pip.style.top = "23%"; }
      else { els.pip.style.left = `${31 + (index % 2) * 16}%`; els.pip.style.top = `${59 + Math.floor(index / 2) * 8}%`; }
    } else { els.pip.style.left = "28%"; els.pip.style.top = "62%"; }
  }

  function handlePlot(plotId, button) {
    const plot = state.plots.find((item) => item.id === plotId);
    if (!plot || plot.status === "growing") return;
    if (plot.status === "empty") plant(plot, button);
    else harvest(plot, button);
  }

  function plant(plot, button) {
    plot.status = "growing";
    plot.readyAt = Date.now() + growTime(plot.type);
    movePipTo(button);
    pop(button, "🌱", "#4f9c50");
    tone(330, .07); setTimeout(() => tone(440, .08), 90);
    render();
    scheduleTick();
  }

  function harvest(plot, button) {
    const oldLevel = level();
    const reward = harvestValue(plot.type);
    state.suns += reward;
    state.leaves += 1;
    state.harvests += 1;
    if (plot.type === "moon") state.moonHarvests += 1;
    plot.status = "empty";
    plot.readyAt = 0;
    movePipTo(button);
    pop(button, `+${reward} ☀`, "#d48831");
    burst(button);
    tone(520, .08); setTimeout(() => tone(690, .1), 85);
    render();
    if (level() > oldLevel) {
      const unlocked = buildCatalog.find((item) => item.unlock === level());
      setTimeout(() => celebrate(`Garden ${level()}!<br><small>${unlocked ? `${unlocked.icon} ${unlocked.name} discovered` : "A brighter hollow"}</small>`), 260);
    }
  }

  function buy(buildId, card) {
    const item = buildCatalog.find((entry) => entry.id === buildId);
    if (!item) return;
    const oldLevel = level();
    const cost = Number(card.dataset.cost);
    if (state.suns < cost) { shake(card); speak(`Just ${cost - state.suns} more suns!`); return; }
    state.suns -= cost;
    if (buildId === "garden") {
      const number = state.plots.filter((plot) => plot.type === "berry").length + 1;
      state.plots.push({ id: `berry-${number}`, type: "berry", status: "empty", readyAt: 0 });
    } else {
      state.built.push(buildId);
      if (buildId === "bridge") state.plots.push({ id: "moon-1", type: "moon", status: "empty", readyAt: 0 });
    }
    state.leaves += 2;
    tone(392, .08); setTimeout(() => tone(523, .08), 90); setTimeout(() => tone(659, .13), 180);
    render();
    const unlocked = level() > oldLevel ? buildCatalog.find((entry) => entry.unlock === level()) : null;
    if (buildId === "treehouse") celebrate("★ HOLLOW HERO! ★<br><small>Your world is blooming!</small>");
    else celebrate(`${item.icon} ${item.name}<br><small>${unlocked ? `Built! &nbsp; ${unlocked.icon} New discovery!` : "Built!"}</small>`);
  }

  function scheduleTick() {
    clearTimeout(tickTimer);
    const growing = state.plots.filter((plot) => plot.status === "growing");
    if (!growing.length) return;
    const next = Math.max(50, Math.min(...growing.map((plot) => plot.readyAt - Date.now())));
    tickTimer = setTimeout(() => {
      let becameReady = false;
      state.plots.forEach((plot) => { if (plot.status === "growing" && Date.now() >= plot.readyAt) { plot.status = "ready"; becameReady = true; } });
      if (becameReady) { tone(660, .06); setTimeout(() => tone(880, .1), 70); }
      render(); scheduleTick();
    }, next);
  }

  function movePipTo(element) {
    if (!element) return;
    const worldRect = els.world.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    els.pip.style.left = `${((rect.left - worldRect.left) / worldRect.width) * 100 - 2}%`;
    els.pip.style.top = `${((rect.bottom - worldRect.top) / worldRect.height) * 100 - 4}%`;
  }

  function pop(anchor, text, color) {
    const worldRect = els.world.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    const node = document.createElement("span");
    node.className = "floater"; node.textContent = text; node.style.color = color;
    node.style.left = `${rect.left - worldRect.left + rect.width / 2}px`; node.style.top = `${rect.top - worldRect.top}px`;
    els.floaters.append(node); setTimeout(() => node.remove(), 1100);
  }

  function burst(anchor) {
    const rect = anchor.getBoundingClientRect();
    const worldRect = els.world.getBoundingClientRect();
    ["✦", "●", "✿", "✦", "●"].forEach((shape, i) => {
      const node = document.createElement("span"); node.className = "floater"; node.textContent = shape;
      node.style.color = ["#ffe374", "#f08072", "#fff", "#79d077", "#9b82dc"][i];
      node.style.left = `${rect.left - worldRect.left + 15 + i * 13}px`; node.style.top = `${rect.top - worldRect.top + (i % 2) * 12}px`;
      node.style.animationDelay = `${i * 35}ms`; els.floaters.append(node); setTimeout(() => node.remove(), 1200);
    });
  }

  function celebrate(html) {
    els.celebration.innerHTML = html;
    els.celebration.classList.remove("show"); void els.celebration.offsetWidth; els.celebration.classList.add("show");
    const colors = ["#ffd45c", "#f07d72", "#70c66c", "#80cdd1", "#a98bde"];
    for (let i = 0; i < 24; i += 1) {
      const piece = document.createElement("i"); piece.className = "confetti"; piece.style.left = `${5 + Math.random() * 90}%`;
      piece.style.background = colors[i % colors.length]; piece.style.setProperty("--drift", `${-80 + Math.random() * 160}px`);
      piece.style.animationDelay = `${Math.random() * .35}s`; els.world.append(piece); setTimeout(() => piece.remove(), 2200);
    }
    setTimeout(() => {
      if (els.celebration.innerHTML === html) { els.celebration.classList.remove("show"); els.celebration.innerHTML = ""; }
    }, 2400);
  }

  function speak(text) {
    els.pipBubble.querySelector("span").textContent = "💡"; els.pipBubble.querySelector("b").textContent = text;
    bump(els.pipBubble); setTimeout(updateGuide, 1500);
  }
  function bump(node) { node.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 280 }); }
  function shake(node) { node.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(7px)" }, { transform: "translateX(0)" }], { duration: 280 }); tone(160, .12); }
  function tone(frequency, duration) {
    if (!state.sound) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioContext.createOscillator(); const gain = audioContext.createGain();
      osc.type = "sine"; osc.frequency.value = frequency; gain.gain.setValueAtTime(.055, audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
      osc.connect(gain).connect(audioContext.destination); osc.start(); osc.stop(audioContext.currentTime + duration);
    } catch { /* Sound is optional. */ }
  }

  document.addEventListener("click", (event) => {
    const plot = event.target.closest(".plot");
    if (plot?.dataset.plotId) handlePlot(plot.dataset.plotId, plot);
    const card = event.target.closest(".build-card");
    if (card && !card.disabled) buy(card.dataset.buildId, card);
  });
  $("#play-button").addEventListener("click", () => {
    state.welcomed = true; tone(440, .08); setTimeout(() => tone(660, .12), 90); render();
    requestAnimationFrame(() => $("[data-plot-id='berry-1']")?.focus());
  });
  $("#sound-button").addEventListener("click", () => { state.sound = !state.sound; render(); if (state.sound) tone(550, .1); });
  $("#reset-button").addEventListener("click", () => { els.resetDialog.classList.remove("hidden"); $("#game").inert = true; $("#cancel-reset").focus(); });
  $("#cancel-reset").addEventListener("click", () => { els.resetDialog.classList.add("hidden"); $("#game").inert = false; $("#reset-button").focus(); });
  $("#confirm-reset").addEventListener("click", () => {
    state = initialState(); localStorage.removeItem(STORAGE_KEY); els.resetDialog.classList.add("hidden");
    els.celebration.classList.remove("show"); els.celebration.innerHTML = ""; render();
    requestAnimationFrame(() => $("#play-button").focus());
  });

  render();
  scheduleTick();
  if (!state.welcomed) requestAnimationFrame(() => $("#play-button").focus());
})();
