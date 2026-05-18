if (!window.ES_DATA) {
  document.addEventListener('DOMContentLoaded', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<p style="position:fixed;bottom:1rem;left:1rem;right:1rem;padding:1rem;background:#7f1d1d;color:#fff;border-radius:8px;z-index:9999">Не загружен js/data.js — откройте игру из папки project.</p>'
    );
  });
  throw new Error('ES_DATA not loaded');
}

const {
  SAVE_KEY,
  SAVE_VERSION,
  TICK_MS,
  OFFLINE_CAP_HOURS,
  MODULES,
  SECTORS,
  DAILY_REWARDS,
  formatNum,
  moduleCost,
  moduleEffect,
} = window.ES_DATA;

const BASE_STORAGE = 100;
const BASE_CLICK = 1;

function defaultState() {
  return {
    version: SAVE_VERSION,
    energy: 0,
    totalEnergy: 0,
    modules: { collector: 0, accelerator: 0, storage: 0 },
    currentSector: 'solar',
    unlockedSectors: ['solar'],
    lastSave: Date.now(),
    lastDaily: null,
    dailyStreak: 0,
    boosts: [],
    stats: { clicks: 0, playTime: 0 },
  };
}

class Game {
  constructor() {
    this.state = defaultState();
    this.listeners = new Set();
    this.tickHandle = null;
    this.saveHandle = null;
    this.clickBoostUntil = 0;
    this.passiveBoostUntil = 0;
    this.allBoostUntil = 0;
    this.clickBoostMult = 1;
    this.passiveBoostMult = 1;
    this.allBoostMult = 1;
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.version !== SAVE_VERSION) return;
      this.state = { ...defaultState(), ...data };
      this.applyOfflineProgress();
      this.restoreBoosts();
    } catch {
      /* ignore corrupt save */
    }
  }

  save() {
    this.state.lastSave = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.listeners.forEach((fn) => fn(this));
  }

  get sectorMultiplier() {
    const s = SECTORS.find((x) => x.id === this.state.currentSector);
    return s ? s.multiplier : 1;
  }

  get globalMult() {
    const now = Date.now();
    let m = this.sectorMultiplier;
    if (now < this.allBoostUntil) m *= this.allBoostMult;
    return m;
  }

  get maxStorage() {
    const bonus = moduleEffect('storage', this.state.modules.storage);
    return BASE_STORAGE + bonus;
  }

  /** Бонус ускорителя к множителю (слагаемое: итог = 1 + бонус) */
  get acceleratorMultBonus() {
    return moduleEffect('accelerator', this.state.modules.accelerator);
  }

  /** Множитель клика: ускоритель, сектор, бусты */
  get clickMultiplier() {
    let mult = 1 + this.acceleratorMultBonus;
    mult *= this.sectorMultiplier;
    const now = Date.now();
    if (now < this.clickBoostUntil) mult *= this.clickBoostMult;
    if (now < this.allBoostUntil) mult *= this.allBoostMult;
    return mult;
  }

  /** Энергия за клик = 1 × множитель */
  get clickPower() {
    return BASE_CLICK * this.clickMultiplier;
  }

  get passiveRate() {
    const base = moduleEffect('collector', this.state.modules.collector);
    const now = Date.now();
    let m = this.globalMult;
    if (now < this.passiveBoostUntil) m *= this.passiveBoostMult;
    if (now < this.allBoostUntil) m *= this.allBoostMult;
    return base * m;
  }

  addEnergy(amount) {
    this.state.energy = Math.min(this.state.energy + amount, this.maxStorage);
    this.state.totalEnergy += amount;
  }

  click() {
    const gained = Math.min(this.clickPower, this.maxStorage - this.state.energy);
    if (gained > 0) {
      this.addEnergy(gained);
      this.state.stats.clicks++;
    }
    this.notify();
    return gained;
  }

  canAfford(cost) {
    return this.state.energy >= cost;
  }

  buyModule(moduleId) {
    const level = this.state.modules[moduleId];
    const cost = moduleCost(moduleId, level);
    if (!this.canAfford(cost)) return false;
    this.state.energy -= cost;
    this.state.modules[moduleId]++;
    this.save();
    this.notify();
    return true;
  }

  unlockSector(sectorId) {
    const sector = SECTORS.find((s) => s.id === sectorId);
    if (!sector || this.state.unlockedSectors.includes(sectorId)) return false;
    if (!this.canAfford(sector.unlockCost)) return false;
    this.state.energy -= sector.unlockCost;
    this.state.unlockedSectors.push(sectorId);
    this.save();
    this.notify();
    return true;
  }

  travelTo(sectorId) {
    if (!this.state.unlockedSectors.includes(sectorId)) return false;
    this.state.currentSector = sectorId;
    this.save();
    this.notify();
    return true;
  }

  applyOfflineProgress() {
    const elapsed = Date.now() - this.state.lastSave;
    if (elapsed < 1000) return;
    const cap = OFFLINE_CAP_HOURS * 3600 * 1000;
    const dt = Math.min(elapsed, cap) / 1000;
    const offlineGain = this.passiveRate * dt * 0.5;
    if (offlineGain > 0) {
      this.addEnergy(offlineGain);
      this._offlineMessage = { gain: offlineGain, seconds: Math.floor(dt) };
    }
  }

  consumeOfflineMessage() {
    const m = this._offlineMessage;
    this._offlineMessage = null;
    return m;
  }

  restoreBoosts() {
    const now = Date.now();
    for (const b of this.state.boosts || []) {
      if (b.until <= now) continue;
      if (b.type === 'click') {
        this.clickBoostMult = b.mult;
        this.clickBoostUntil = b.until;
      } else if (b.type === 'passive') {
        this.passiveBoostMult = b.mult;
        this.passiveBoostUntil = b.until;
      } else if (b.type === 'all') {
        this.allBoostMult = b.mult;
        this.allBoostUntil = b.until;
      }
    }
    this.state.boosts = (this.state.boosts || []).filter((b) => b.until > now);
  }

  addBoost(type, mult, durationSec) {
    const until = Date.now() + durationSec * 1000;
    if (type === 'click') {
      this.clickBoostMult = mult;
      this.clickBoostUntil = until;
    } else if (type === 'passive') {
      this.passiveBoostMult = mult;
      this.passiveBoostUntil = until;
    } else if (type === 'all') {
      this.allBoostMult = mult;
      this.allBoostUntil = until;
    }
    this.state.boosts = (this.state.boosts || []).filter((b) => b.type !== type);
    this.state.boosts.push({ type, mult, until });
  }

  getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  canClaimDaily() {
    return this.state.lastDaily !== this.getTodayKey();
  }

  getDailyRewardIndex() {
    const streak = this.canClaimDaily()
      ? this.state.dailyStreak
      : Math.max(0, this.state.dailyStreak - 1);
    return streak % DAILY_REWARDS.length;
  }

  claimDaily() {
    if (!this.canClaimDaily()) return null;

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;

    if (this.state.lastDaily === yKey) {
      this.state.dailyStreak = Math.min(this.state.dailyStreak + 1, 365);
    } else if (this.state.lastDaily === null) {
      this.state.dailyStreak = 1;
    } else {
      this.state.dailyStreak = 1;
    }

    const idx = (this.state.dailyStreak - 1) % DAILY_REWARDS.length;
    const reward = DAILY_REWARDS[idx];

    this.addEnergy(reward.energy);
    if (reward.clickBoost) this.addBoost('click', reward.clickBoost, reward.boostSec);
    if (reward.passiveBoost) this.addBoost('passive', reward.passiveBoost, reward.boostSec);
    if (reward.allBoost) this.addBoost('all', reward.allBoost, reward.boostSec);

    this.state.lastDaily = this.getTodayKey();
    this.save();
    this.notify();
    return { reward, streak: this.state.dailyStreak };
  }

  tick(dt) {
    const rate = this.passiveRate;
    if (rate > 0 && this.state.energy < this.maxStorage) {
      this.addEnergy(rate * dt);
    }
    this.state.stats.playTime += dt;
    this.notify();
  }

  start() {
    this.load();
    this.tickHandle = setInterval(() => this.tick(TICK_MS / 1000), TICK_MS);
    this.saveHandle = setInterval(() => this.save(), 5000);
    window.addEventListener('beforeunload', () => this.save());
    this.notify();
  }

  reset() {
    if (!confirm('РЎР±СЂРѕСЃРёС‚СЊ РІРµСЃСЊ РїСЂРѕРіСЂРµСЃСЃ? Р­С‚Рѕ РЅРµР»СЊР·СЏ РѕС‚РјРµРЅРёС‚СЊ.')) return;
    localStorage.removeItem(SAVE_KEY);
    this.state = defaultState();
    this.clickBoostUntil = 0;
    this.passiveBoostUntil = 0;
    this.allBoostUntil = 0;
    this.save();
    this.notify();
  }
}

const game = new Game();

/** UI */
function $(sel) {
  return document.querySelector(sel);
}

function renderModules(g) {
  const list = $('#module-list');
  list.innerHTML = '';
  for (const id of Object.keys(MODULES)) {
    const m = MODULES[id];
    const level = g.state.modules[id];
    const cost = moduleCost(id, level);
    const effect = moduleEffect(id, level);
    const nextEffect = moduleEffect(id, level + 1) - effect;
    const affordable = g.canAfford(cost);

    const el = document.createElement('button');
    el.className = `module-card${affordable ? ' affordable' : ''}`;
    el.innerHTML = `
      <div class="module-icon">${m.icon}</div>
      <div class="module-info">
        <span class="module-name">${m.name}</span>
        <span class="module-level">РЈСЂ. ${level}</span>
        <span class="module-desc">${m.desc}</span>
        <span class="module-effect">${m.effectLabel(level, effect || m.baseEffect)}</span>
        ${level > 0 ? `<span class="module-next">РЎР»РµРґ.: +${formatNum(nextEffect || m.baseEffect)}</span>` : ''}
      </div>
      <span class="module-cost">${formatNum(cost)} вљЎ</span>
    `;
    el.disabled = !affordable;
    el.addEventListener('click', () => {
      if (g.buyModule(id)) spawnFloat(el, `+${m.icon}`);
    });
    list.appendChild(el);
  }
}

function renderSectors(g) {
  const list = $('#sector-list');
  list.innerHTML = '';
  for (const s of SECTORS) {
    const unlocked = g.state.unlockedSectors.includes(s.id);
    const active = g.state.currentSector === s.id;
    const canUnlock = !unlocked && g.canAfford(s.unlockCost);

    const el = document.createElement('div');
    el.className = `sector-card${unlocked ? ' unlocked' : ''}${active ? ' active' : ''}${canUnlock ? ' can-unlock' : ''}`;
    el.style.setProperty('--sector-color', s.color);
    el.innerHTML = `
      <span class="sector-icon">${s.icon}</span>
      <div class="sector-info">
        <span class="sector-name">${s.name}</span>
        <span class="sector-desc">${s.desc}</span>
        ${!unlocked ? `<span class="sector-cost">${s.unlockCost > 0 ? formatNum(s.unlockCost) + ' вљЎ' : 'РЎС‚Р°СЂС‚'}</span>` : ''}
        ${active ? '<span class="sector-badge">РўРµРєСѓС‰РёР№</span>' : ''}
      </div>
    `;

    if (!unlocked && s.unlockCost > 0) {
      if (canUnlock) {
        el.addEventListener('click', () => g.unlockSector(s.id));
      }
    } else if (unlocked && !active) {
      el.addEventListener('click', () => g.travelTo(s.id));
    }
    list.appendChild(el);
  }
}

function renderStats(g) {
  $('#stat-eps').textContent = formatNum(g.passiveRate);
  $('#stat-click').textContent = formatClickGain(g.clickPower);
  const multEl = $('#stat-click-mult');
  if (multEl) multEl.textContent = '×' + formatClickGain(g.clickMultiplier);
  $('#stat-cap').textContent = formatNum(g.maxStorage);
  $('#stat-total').textContent = formatNum(g.state.totalEnergy);
  $('#stat-sector-mult').textContent = 'Г—' + g.sectorMultiplier;
}

function formatEnergy(n) {
  if (n >= 1000) return formatNum(n);
  if (n > 0 && n < 10 && !Number.isInteger(n)) {
    return (Math.round(n * 10) / 10).toLocaleString('ru-RU');
  }
  return Math.floor(n).toLocaleString('ru-RU');
}

function renderEnergy(g) {
  const max = g.maxStorage;
  const cur = g.state.energy;
  const ratio = max > 0 ? Math.min(1, Math.max(0, cur / max)) : 0;
  const pct = ratio * 100;

  const valueEl = $('#energy-value');
  if (valueEl) valueEl.textContent = formatEnergy(cur);

  const wrap = $('#energy-bar-wrap');
  if (wrap) {
    wrap.style.backgroundSize = pct + '% 100%';
    wrap.classList.toggle('is-full', ratio >= 1);
    wrap.setAttribute('aria-valuenow', String(Math.round(pct)));
    wrap.setAttribute('aria-valuetext', `${formatEnergy(cur)} из ${formatNum(max)}`);
  }

  const capEl = $('#energy-cap');
  if (capEl) capEl.textContent = '/ ' + formatNum(max);
}

function renderBoosts(g) {
  const el = $('#boost-bar');
  const now = Date.now();
  const items = [];
  if (now < g.clickBoostUntil) items.push(`рџљЂ Г—${g.clickBoostMult} РєР»РёРєРё`);
  if (now < g.passiveBoostUntil) items.push(`вљЎ Г—${g.passiveBoostMult} РїР°СЃСЃРёРІ`);
  if (now < g.allBoostUntil) items.push(`рџ’« Г—${g.allBoostMult} РІСЃС‘`);
  el.textContent = items.join(' В· ');
  el.hidden = items.length === 0;
}

function renderDaily(g) {
  const btn = $('#daily-btn');
  const idx = g.getDailyRewardIndex();
  const reward = DAILY_REWARDS[idx];
  btn.classList.toggle('ready', g.canClaimDaily());
  $('#daily-preview').textContent = g.canClaimDaily()
    ? `Р”РµРЅСЊ ${g.state.dailyStreak + 1}: ${reward.label}`
    : `РЎРµСЂРёСЏ: ${g.state.dailyStreak} РґРЅ. В· Р·Р°РІС‚СЂР° СЃРЅРѕРІР°`;
}

function spawnFloat(anchor, text) {
  const rect = anchor.getBoundingClientRect();
  const floater = document.createElement('span');
  floater.className = 'floater';
  floater.textContent = text;
  floater.style.left = rect.left + rect.width / 2 + 'px';
  floater.style.top = rect.top + 'px';
  document.body.appendChild(floater);
  requestAnimationFrame(() => floater.classList.add('rise'));
  setTimeout(() => floater.remove(), 800);
}

function formatClickGain(n) {
  if (n >= 1000) return formatNum(n);
  if (Number.isInteger(n)) return String(Math.floor(n));
  return (Math.round(n * 10) / 10).toString();
}

function flashCore(core) {
  core.classList.remove('flash');
  void core.offsetWidth;
  core.classList.add('flash');
  clearTimeout(flashCore._t);
  flashCore._t = setTimeout(() => core.classList.remove('flash'), 400);
}

function joltEnergyBar() {
  const wrap = $('#energy-bar-wrap');
  if (!wrap) return;
  wrap.classList.remove('jolt');
  void wrap.offsetWidth;
  wrap.classList.add('jolt');
  clearTimeout(joltEnergyBar._t);
  joltEnergyBar._t = setTimeout(() => wrap.classList.remove('jolt'), 400);
}

function spawnClickParticleFromCore(core, amount) {
  const rect = core.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const p = document.createElement('span');
  p.className = 'click-particle';
  p.textContent = '+' + formatClickGain(amount);
  p.style.left = x + 'px';
  p.style.top = y + 'px';
  const angle = (Math.random() - 0.5) * 80;
  const dist = 50 + Math.random() * 30;
  p.style.setProperty('--dx', Math.sin((angle * Math.PI) / 180) * dist + 'px');
  p.style.setProperty('--dy', -70 - Math.random() * 50 + 'px');
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 750);
}

function handleCoreClick(g, core) {
  const gained = g.click();
  renderEnergy(g);
  core.classList.remove('pulse');
  void core.offsetWidth;
  core.classList.add('pulse');
  flashCore(core);
  if (gained > 0) {
    spawnClickParticleFromCore(core, gained);
    joltEnergyBar();
  }
}

function showToast(msg, duration = 4000) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove('show'), duration);
}

function openDailyModal(g) {
  const modal = $('#daily-modal');
  const idx = g.getDailyRewardIndex();
  const reward = DAILY_REWARDS[idx];
  $('#daily-modal-title').textContent = g.canClaimDaily()
    ? 'Р•Р¶РµРґРЅРµРІРЅС‹Р№ Р±РѕРЅСѓСЃ!'
    : 'Р‘РѕРЅСѓСЃ СѓР¶Рµ РїРѕР»СѓС‡РµРЅ';
  $('#daily-modal-body').innerHTML = `
    <p class="daily-streak">РЎРµСЂРёСЏ РІС…РѕРґРѕРІ: <strong>${g.state.dailyStreak}</strong> РґРЅРµР№</p>
    <div class="daily-reward-box">
      <span class="daily-big">${reward.label}</span>
    </div>
    <div class="daily-calendar">${DAILY_REWARDS.map((r, i) =>
      `<span class="day${i === idx ? ' today' : ''}${i < idx ? ' done' : ''}">${i + 1}</span>`
    ).join('')}</div>
  `;
  $('#daily-claim').hidden = !g.canClaimDaily();
  modal.classList.add('open');
}

function initUI() {
  const g = game;
  const core = $('#core');

  core.addEventListener('click', () => handleCoreClick(g, core));
  core.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      handleCoreClick(g, core);
    }
  });

  $('#daily-btn').addEventListener('click', () => openDailyModal(g));
  $('#daily-claim').addEventListener('click', () => {
    const result = g.claimDaily();
    if (result) {
      showToast(`РџРѕР»СѓС‡РµРЅРѕ: ${result.reward.label} (РґРµРЅСЊ ${result.streak})`);
      $('#daily-modal').classList.remove('open');
    }
  });
  $('#daily-close').addEventListener('click', () => $('#daily-modal').classList.remove('open'));
  $('#reset-btn').addEventListener('click', () => g.reset());

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      $(`#panel-${tab.dataset.panel}`).classList.add('active');
    });
  });

  g.subscribe(() => {
    renderEnergy(g);
    renderStats(g);
    renderModules(g);
    renderSectors(g);
    renderBoosts(g);
    renderDaily(g);
  });

  g.start();

  const offline = g.consumeOfflineMessage();
  if (offline) {
    showToast(
      `РџРѕРєР° РІР°СЃ РЅРµ Р±С‹Р»Рѕ: +${formatNum(offline.gain)} вљЎ Р·Р° ${offline.seconds} СЃРµРє (50% РїР°СЃСЃРёРІР°)`
    );
  }

  if (g.canClaimDaily()) {
    setTimeout(() => openDailyModal(g), 600);
  }

  createStars();
}

function createStars() {
  const canvas = $('#stars');
  const ctx = canvas.getContext('2d');
  const stars = Array.from({ length: 120 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.5 + 0.3,
    a: Math.random(),
    speed: Math.random() * 0.0003 + 0.0001,
  }));

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of stars) {
      s.a += s.speed;
      const blink = 0.4 + Math.sin(s.a * Math.PI * 2) * 0.3;
      ctx.beginPath();
      ctx.arc(s.x * canvas.width, s.y * canvas.height, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200, 220, 255, ${blink})`;
      ctx.fill();
    }
    requestAnimationFrame(draw);
  }
  draw();
}

document.addEventListener('DOMContentLoaded', initUI);
