(() => {
  "use strict";

  const STORAGE_KEY = "sprout-hollow-save-v2";
  const LEGACY_STORAGE_KEY = "sprout-hollow-save-v1";
  const levelThresholds = [0, 3, 7, 12, 18];
  const buildCatalog = [
    { id: "garden", name: "New Soil Patch", icon: "🌱", effect: "+ one crop", cost: 4, unlock: 1, repeat: true, max: 3 },
    { id: "fountain", name: "Rainbell Fountain", icon: "⛲", effect: "⚡ faster", cost: 8, unlock: 2 },
    { id: "bakery", name: "Sunny Oven", icon: "🥧", effect: "+2 ☀ each", cost: 14, unlock: 3 },
    { id: "bridge", name: "Cloud Bridge", icon: "🌈", effect: "☁ → 🌙", cost: 22, unlock: 4 },
    { id: "treehouse", name: "Grand Treehouse", icon: "🌳", effect: "★ big party", cost: 30, unlock: 5 }
  ];

  const initialState = () => ({
    version: 2,
    suns: 3,
    leaves: 0,
    plots: [{ id: "berry-1", type: "berry", status: "empty", readyAt: 0 }],
    built: [],
    sound: true,
    welcomed: false,
    harvests: 0,
    moonHarvests: 0,
    fountainUses: 0,
    bakeryUses: 0,
    partyCount: 0
  });

  let state = loadState();
  let audioContext;
  let tickTimer;
  let layoutFrame;
  let sessionToken = 0;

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
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      return normalizeState(raw ? JSON.parse(raw) : null);
    } catch { return initialState(); }
  }

  function normalizeState(saved) {
    const clean = initialState();
    if (!saved || typeof saved !== "object") return clean;
    const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : fallback;
    clean.suns = number(saved.suns, 3);
    clean.leaves = number(saved.leaves);
    clean.harvests = number(saved.harvests);
    clean.moonHarvests = number(saved.moonHarvests);
    clean.fountainUses = number(saved.fountainUses);
    clean.bakeryUses = number(saved.bakeryUses);
    clean.partyCount = number(saved.partyCount);
    clean.sound = saved.sound !== false;
    clean.welcomed = saved.welcomed === true;
    const validBuilds = new Set(buildCatalog.filter((item) => !item.repeat).map((item) => item.id));
    clean.built = [...new Set(Array.isArray(saved.built) ? saved.built.filter((id) => validBuilds.has(id)) : [])];
    const buildOrder = ["fountain", "bakery", "bridge", "treehouse"];
    const furthestBuild = Math.max(-1, ...clean.built.map((id) => buildOrder.indexOf(id)));
    clean.built = buildOrder.slice(0, furthestBuild + 1);
    if (furthestBuild >= 0) clean.leaves = Math.max(clean.leaves, 3);
    if (furthestBuild >= 1) { clean.leaves = Math.max(clean.leaves, 7); clean.fountainUses = Math.max(clean.fountainUses, 1); }
    if (furthestBuild >= 2) { clean.leaves = Math.max(clean.leaves, 12); clean.bakeryUses = Math.max(clean.bakeryUses, 1); }
    if (furthestBuild >= 3) { clean.leaves = Math.max(clean.leaves, 18); clean.moonHarvests = Math.max(clean.moonHarvests, 1); }
    const statuses = new Set(["empty", "growing", "ready"]);
    const sourcePlots = Array.isArray(saved.plots) ? saved.plots.filter((plot) => plot && typeof plot === "object") : [];
    const berryPlots = sourcePlots.filter((plot) => plot.type === "berry").slice(0, 3);
    clean.plots = berryPlots.map((plot, index) => ({
      id: `berry-${index + 1}`,
      type: "berry",
      status: statuses.has(plot.status) ? plot.status : "empty",
      readyAt: number(plot.readyAt)
    }));
    if (!clean.plots.length) clean.plots.push({ id: "berry-1", type: "berry", status: "empty", readyAt: 0 });
    clean.plots.forEach((plot) => { if (plot.status === "growing" && !plot.readyAt) plot.status = "empty"; });
    if (clean.built.includes("bridge")) {
      const moon = sourcePlots.find((plot) => plot.type === "moon");
      clean.plots.push({ id: "moon-1", type: "moon", status: moon && statuses.has(moon.status) ? moon.status : "empty", readyAt: number(moon?.readyAt) });
      const cleanMoon = clean.plots.at(-1);
      if (cleanMoon.status === "growing" && !cleanMoon.readyAt) cleanMoon.status = "empty";
    }
    return clean;
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { /* The current session remains playable when storage is unavailable. */ }
  }
  function level() {
    if (state.leaves < levelThresholds[1]) return 1;
    if (!state.built.includes("fountain") || state.fountainUses < 1 || state.leaves < levelThresholds[2]) return 2;
    if (!state.built.includes("bakery") || state.bakeryUses < 1 || state.leaves < levelThresholds[3]) return 3;
    if (!state.built.includes("bridge") || state.moonHarvests < 1 || state.leaves < levelThresholds[4]) return 4;
    return 5;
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
    els.sunCount.closest(".resource-pill").setAttribute("aria-label", `Sun drops: ${state.suns}`);
    els.leafCount.closest(".resource-pill").setAttribute("aria-label", `Hollow joy: ${state.leaves}`);
    if (oldSun !== state.suns) bump(els.sunCount.closest(".resource-pill"));

    const currentLevel = level();
    els.levelNumber.textContent = currentLevel;
    const floor = levelThresholds[currentLevel - 1] ?? levelThresholds.at(-1);
    const ceiling = levelThresholds[currentLevel] ?? floor;
    const percent = ceiling === floor ? 100 : ((state.leaves - floor) / (ceiling - floor)) * 100;
    els.levelFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    const progress = $(".level-track");
    progress.setAttribute("aria-valuemin", currentLevel === 5 ? 0 : floor);
    progress.setAttribute("aria-valuemax", currentLevel === 5 ? floor : ceiling);
    progress.setAttribute("aria-valuenow", currentLevel === 5 ? floor : Math.min(state.leaves, ceiling));
    progress.setAttribute("aria-valuetext", currentLevel === 5 ? "Hollow 5 complete" : `${state.leaves - floor} of ${ceiling - floor} joy toward Hollow ${currentLevel + 1}`);
    const currentMilestone = buildCatalog.find((item) => !item.repeat && item.unlock === currentLevel && !state.built.includes(item.id));
    const future = buildCatalog.find((item) => item.unlock > currentLevel && !state.built.includes(item.id));
    const availableGoal = buildCatalog.find((item) => {
      if (item.repeat) return state.plots.filter((plot) => plot.type === "berry").length < item.max;
      return !state.built.includes(item.id);
    });
    const complete = state.built.includes("treehouse");
    const next = complete ? null : currentMilestone || future || availableGoal;
    els.nextUnlock.innerHTML = next ? `<span>${next.icon}</span><small>${currentMilestone ? "goal" : future ? "next" : "goal"}</small>` : `<span>★</span><small>hero</small>`;
    els.world.classList.toggle("complete", complete);
    els.world.classList.toggle("has-fountain", state.built.includes("fountain"));
    els.world.classList.toggle("has-bakery", state.built.includes("bakery"));

    renderPlots();
    renderBuildings();
    renderBuildCards();
    updateGuide();
    $("#sound-button").textContent = state.sound ? "♪" : "×";
    $("#sound-button").setAttribute("aria-label", state.sound ? "Turn sound off" : "Turn sound on");
    els.welcome.classList.toggle("closed", state.welcomed);
    $("#hollow-party").classList.toggle("hidden", !state.built.includes("treehouse"));
    $("#game").inert = !state.welcomed;
    saveState();
  }

  function renderPlots() {
    const berryPlots = state.plots.filter((plot) => plot.type === "berry");
    const berryIds = new Set(berryPlots.map((plot) => plot.id));
    els.plots.querySelectorAll(".berry-plot[data-plot-id]").forEach((button) => {
      if (!berryIds.has(button.dataset.plotId)) button.remove();
    });
    berryPlots.forEach((plot) => {
      let button = els.plots.querySelector(`[data-plot-id="${plot.id}"]`);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "plot berry-plot empty";
        button.dataset.plotId = plot.id;
        button.innerHTML = `<span class="soil-lines"></span><span class="plant"></span><span class="water-drops">◆ ◆</span><span class="plot-sparkles">✦</span>`;
        els.plots.append(button);
      }
      paintPlot(button, plot);
    });

    const moon = state.plots.find((plot) => plot.type === "moon");
    if (moon) {
      els.moonPlot.classList.remove("hidden");
      els.moonPlot.dataset.plotId = moon.id;
      if (!els.moonPlot.querySelector(".soil-lines")) els.moonPlot.innerHTML = `<span class="soil-lines"></span><span class="plant"></span><span class="water-drops">◆ ◆</span><span class="plot-sparkles">✦</span>`;
      paintPlot(els.moonPlot, moon);
    } else {
      els.moonPlot.className = "plot moon-plot hidden";
      els.moonPlot.removeAttribute("data-plot-id");
      els.moonPlot.removeAttribute("aria-label");
      els.moonPlot.innerHTML = "";
    }
  }

  function paintPlot(button, plot) {
    if (plot.status === "growing" && Date.now() >= plot.readyAt) plot.status = "ready";
    button.className = `plot ${plot.type === "moon" ? "moon-plot" : "berry-plot"} ${plot.status}`;
    button.setAttribute("aria-label", `${plot.status === "empty" ? "Empty" : plot.status === "ready" ? "Ready to harvest" : "Growing"} ${plot.type === "moon" ? "moonberry" : "sunberry"} soil patch`);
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
    $("#far-island").classList.toggle("teasing", !bridgeBuilt && level() >= 3);
    $("#far-island").setAttribute("aria-hidden", String(!bridgeBuilt));
  }

  function renderBuildCards() {
    const currentLevel = level();
    els.buildCards.innerHTML = "";
    const gardenCount = state.plots.filter((plot) => plot.type === "berry").length;
    if (state.built.includes("treehouse")) {
      const party = document.createElement("button");
      party.type = "button";
      party.className = "build-card party-card affordable";
      party.dataset.action = "party";
      party.setAttribute("aria-label", "Throw another garden party");
      party.innerHTML = `<span class="build-card-icon">★</span><span><b>Garden Party</b><small class="effect">Celebrate together</small><span class="cost free-cost">FREE</span></span>`;
      els.buildCards.append(party);
      return;
    }
    const firstLocked = buildCatalog.find((item) => item.unlock > currentLevel);
    const visible = buildCatalog.filter((item) => item.unlock <= currentLevel || item.id === firstLocked?.id);
    visible.sort((a, b) => {
      const aNew = !a.repeat && a.unlock === currentLevel && !state.built.includes(a.id) ? 0 : a.repeat ? 1 : a.unlock > currentLevel ? 3 : 2;
      const bNew = !b.repeat && b.unlock === currentLevel && !state.built.includes(b.id) ? 0 : b.repeat ? 1 : b.unlock > currentLevel ? 3 : 2;
      return aNew - bNew;
    });
    visible.forEach((item) => {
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
      card.setAttribute("aria-label", locked ? `${item.name}, unlocks at Hollow ${item.unlock}` : `Build ${item.name} for ${cost} sun drops`);
      const isNew = !locked && !item.repeat && item.unlock === currentLevel;
      card.innerHTML = `<span class="build-card-icon">${locked ? "?" : item.icon}</span><span><b>${locked ? "Next surprise" : item.name}</b>${locked ? "" : `<small class="effect">${item.effect}</small>`}<span class="cost">${locked ? `<span>♥</span>${Math.min(state.leaves, levelThresholds[item.unlock - 1])}/${levelThresholds[item.unlock - 1]}` : `<span>☀</span>${cost}`}</span></span>${locked ? `<em class="lock-label">HOLLOW ${item.unlock}</em>` : isNew ? `<em class="new-label">NEW</em>` : ""}`;
      els.buildCards.append(card);
    });
  }

  function updateGuide() {
    document.querySelectorAll(".guided, .guided-card").forEach((node) => node.classList.remove("guided", "guided-card"));
    const ready = state.plots.find((plot) => plot.status === "ready");
    const freshMoon = state.plots.find((plot) => plot.type === "moon" && plot.status === "empty" && state.moonHarvests === 0);
    const growingMoon = state.plots.find((plot) => plot.type === "moon" && plot.status === "growing" && state.moonHarvests === 0);
    const empty = freshMoon || state.plots.find((plot) => plot.status === "empty");
    const available = buildCatalog.filter((item) => {
      const count = state.plots.filter((plot) => plot.type === "berry").length;
      const sold = item.repeat ? count >= item.max : state.built.includes(item.id);
      const cost = item.id === "garden" ? item.cost + Math.max(0, count - 1) * 3 : item.cost;
      return !sold && level() >= item.unlock && state.suns >= cost;
    });
    available.sort((a, b) => Number(a.repeat) - Number(b.repeat) || b.unlock - a.unlock);
    const affordable = available[0];
    const newest = buildCatalog.find((item) => !item.repeat && item.unlock === level() && !state.built.includes(item.id));
    const newestAffordable = newest && state.suns >= newest.cost;
    const futureGoal = buildCatalog.find((item) => item.unlock > level());
    const learningFountain = state.built.includes("fountain") && state.fountainUses < 1;
    const learningBakery = state.built.includes("bakery") && state.bakeryUses < 1;
    const complete = state.built.includes("treehouse");
    if (ready) setGuide(ready.type === "moon" ? "🌙" : "☀", "Pick the sparkly berries!", ready);
    else if (complete) setGuide("★", "Let's have a garden party!", null, "party");
    else if (freshMoon) setGuide("🌙", "Try the new moonberry!", freshMoon);
    else if (growingMoon) setGuide("✨", "Your moonberry is growing...", growingMoon);
    else if (state.harvests === 0 && empty) setGuide("🌱", "Tap the soil patch!", empty);
    else if (learningFountain && empty) setGuide("◆", "Watch the fountain water this!", empty);
    else if (learningBakery && empty) setGuide("●", "Grow a berry for the oven!", empty);
    else if (newestAffordable) setGuide(newest.icon, `Build the new ${newest.name}!`, null, newest.id);
    else if (newest && empty) setGuide("☀", `Grow suns for ${newest.name}!`, empty);
    else if (futureGoal && empty) setGuide("♥", `Grow joy for the next surprise!`, empty);
    else if (affordable) setGuide(affordable.icon, `You can build ${affordable.name}!`, null, affordable.id);
    else if (empty) setGuide("🌱", "Plant a berry here!", empty);
    else setGuide("✨", "Watch it grow...");

    if (ready) els.dockMessage.textContent = "A soil patch is sparkling!";
    else if (complete) els.dockMessage.textContent = "Your hollow is blooming — celebrate!";
    else if (state.harvests === 0) els.dockMessage.textContent = "Plant → pick → earn suns";
    else if (freshMoon) els.dockMessage.textContent = "Try the new moonberry across the bridge";
    else if (growingMoon) els.dockMessage.textContent = "Watch your new moonberry grow";
    else if (learningFountain) els.dockMessage.textContent = "Try your new fountain on a crop";
    else if (learningBakery) els.dockMessage.textContent = "Pick a berry for your new oven";
    else if (newestAffordable) els.dockMessage.textContent = `${newest.name} is ready to build`;
    else if (newest) {
      const needed = Math.max(0, newest.cost - state.suns);
      els.dockMessage.textContent = `${needed} more sun${needed === 1 ? "" : "s"} for new ${newest.name}`;
    }
    else if (futureGoal) {
      const joyNeeded = Math.max(0, levelThresholds[futureGoal.unlock - 1] - state.leaves);
      els.dockMessage.textContent = `${joyNeeded} more joy${joyNeeded === 1 ? "" : "s"} to discover something`;
    }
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

  function setGuide(icon, text, targetPlot, buildId) {
    els.pipBubble.querySelector("span").textContent = icon;
    els.pipBubble.querySelector("b").textContent = text;
    if (targetPlot) {
      const target = document.querySelector(`[data-plot-id="${targetPlot.id}"]`);
      if (targetPlot.status !== "growing") target?.classList.add("guided");
      els.world.classList.remove("guides-dock");
      placePipNear(target, targetPlot.type === "moon");
    } else {
      const card = buildId === "party" ? document.querySelector('[data-action="party"]') : buildId ? document.querySelector(`[data-build-id="${buildId}"]`) : null;
      card?.classList.add("guided-card");
      els.world.classList.toggle("guides-dock", Boolean(card));
      placePipNear(null);
    }
  }

  function placePipNear(target, moonTarget = false) {
    const island = els.pip.parentElement;
    const islandRect = island.getBoundingClientRect();
    const bubbleStyle = getComputedStyle(els.pipBubble);
    const bubbleSafeLeft = els.pipBubble.offsetWidth - (els.pip.offsetWidth - parseFloat(bubbleStyle.right)) + 10;
    if (!target || moonTarget) {
      const desiredLeft = islandRect.width * (moonTarget ? .58 : .28);
      els.pip.style.left = `${Math.max(22, Math.min(islandRect.width - 78, Math.max(desiredLeft, bubbleSafeLeft)))}px`;
      els.pip.style.top = moonTarget ? "60%" : "62%";
      return;
    }
    const targetRect = target.getBoundingClientRect();
    const left = targetRect.left + targetRect.width / 2 - islandRect.left - 82;
    const top = targetRect.bottom - islandRect.top + 8;
    els.pip.style.left = `${Math.max(22, Math.min(islandRect.width - 78, Math.max(left, bubbleSafeLeft)))}px`;
    els.pip.style.top = `${Math.max(80, Math.min(islandRect.height - 76, top))}px`;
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
    if (state.built.includes("fountain")) { state.fountainUses += 1; sendBetween($("#fountain"), button, "◆", "water-trail"); }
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
    pop(button, `+${reward} ☀  +1 ♥`, "#d48831");
    if (state.built.includes("bakery")) { state.bakeryUses += 1; sendBetween(button, $("#bakery"), "●", "berry-trail"); }
    burst(button);
    tone(520, .08); setTimeout(() => tone(690, .1), 85);
    render();
    requestAnimationFrame(() => document.querySelector(".guided-card, .guided")?.focus({ preventScroll: true }));
    if (level() > oldLevel) {
      const unlocked = buildCatalog.find((item) => item.unlock === level());
      const token = sessionToken;
      setTimeout(() => { if (token === sessionToken) celebrate(`Hollow ${level()}!<br><small>${unlocked ? `${unlocked.icon} ${unlocked.name} discovered` : "A brighter hollow"}</small>`); }, 260);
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
    state.leaves += 1;
    tone(392, .08); setTimeout(() => tone(523, .08), 90); setTimeout(() => tone(659, .13), 180);
    render();
    requestAnimationFrame(() => document.querySelector(".guided-card, .guided")?.focus({ preventScroll: true }));
    const unlocked = level() > oldLevel ? buildCatalog.find((entry) => entry.unlock === level()) : null;
    if (buildId === "treehouse") celebrate("★ HOLLOW HERO! ★<br><small>Your world is blooming!</small>");
    else celebrate(`${item.icon} ${item.name}<br><small>${unlocked ? `Built! &nbsp; ${unlocked.icon} New discovery!` : "Built!"}</small>`);
  }

  function throwParty() {
    state.partyCount += 1;
    saveState();
    $("#hollow-party").classList.remove("hidden");
    tone(523, .08); setTimeout(() => tone(659, .08), 90); setTimeout(() => tone(784, .15), 180);
    celebrate(`★ GARDEN PARTY! ★<br><small>Pip's friends came to play</small>`);
    document.querySelectorAll(".party-pal").forEach((pal, index) => {
      setTimeout(() => bump(pal), index * 110);
    });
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
    placePipNear(element);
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

  function sendBetween(source, target, symbol, className) {
    if (!source || !target) return;
    const worldRect = els.world.getBoundingClientRect();
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const node = document.createElement("span");
    node.className = `world-trail ${className}`;
    node.textContent = symbol;
    node.style.left = `${from.left - worldRect.left + from.width / 2}px`;
    node.style.top = `${from.top - worldRect.top + from.height / 2}px`;
    node.style.setProperty("--trail-x", `${to.left + to.width / 2 - from.left - from.width / 2}px`);
    node.style.setProperty("--trail-y", `${to.top + to.height / 2 - from.top - from.height / 2}px`);
    els.floaters.append(node);
    setTimeout(() => { node.remove(); if (className === "berry-trail") bump($("#bakery")); }, 720);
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
    const token = sessionToken;
    bump(els.pipBubble); setTimeout(() => { if (token === sessionToken) updateGuide(); }, 1500);
  }
  function bump(node) { if (node && !matchMedia("(prefers-reduced-motion: reduce)").matches) node.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 280 }); }
  function shake(node) { if (!matchMedia("(prefers-reduced-motion: reduce)").matches) node.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(7px)" }, { transform: "translateX(0)" }], { duration: 280 }); tone(160, .12); }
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
    if (card?.dataset.action === "party") throwParty();
    else if (card && !card.disabled) buy(card.dataset.buildId, card);
  });
  $("#play-button").addEventListener("click", () => {
    state.welcomed = true; tone(440, .08); setTimeout(() => tone(660, .12), 90); render();
    requestAnimationFrame(() => $("[data-plot-id='berry-1']")?.focus({ preventScroll: true }));
  });
  $("#sound-button").addEventListener("click", () => { state.sound = !state.sound; render(); if (state.sound) tone(550, .1); });
  $("#reset-button").addEventListener("click", () => { els.resetDialog.classList.remove("hidden"); $("#game").inert = true; $("#cancel-reset").focus(); });
  $("#cancel-reset").addEventListener("click", () => { els.resetDialog.classList.add("hidden"); $("#game").inert = false; $("#reset-button").focus(); });
  $("#confirm-reset").addEventListener("click", () => {
    sessionToken += 1; clearTimeout(tickTimer); state = initialState();
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* Continue with an in-memory fresh game. */ }
    els.resetDialog.classList.add("hidden");
    els.celebration.classList.remove("show"); els.celebration.innerHTML = ""; render();
    requestAnimationFrame(() => $("#play-button").focus());
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && !els.resetDialog.classList.contains("hidden")) {
      const controls = [$("#cancel-reset"), $("#confirm-reset")];
      const current = controls.indexOf(document.activeElement);
      const next = event.shiftKey ? (current <= 0 ? controls.length - 1 : current - 1) : (current + 1) % controls.length;
      event.preventDefault(); controls[next].focus();
    }
    if (event.key === "Escape" && !els.resetDialog.classList.contains("hidden")) {
      event.preventDefault(); $("#cancel-reset").click();
    }
  });
  window.addEventListener("resize", () => {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(updateGuide);
  });

  render();
  scheduleTick();
  if (!state.welcomed) requestAnimationFrame(() => $("#play-button").focus());
})();
