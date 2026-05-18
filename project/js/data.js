/** Игровые константы и определения контента */

const SAVE_KEY = 'energy-station-save-v1';
const SAVE_VERSION = 1;
const TICK_MS = 100;
const OFFLINE_CAP_HOURS = 8;

const MODULES = {
  collector: {
    id: 'collector',
    name: 'Автосборщик',
    icon: '⚡',
    desc: 'Пассивно собирает энергию',
    baseCost: 15,
    costMult: 1.15,
    baseEffect: 0.5,
    effectMult: 1.1,
    effectLabel: (n, eff) => `+${formatNum(eff)}/сек`,
  },
  accelerator: {
    id: 'accelerator',
    name: 'Ускоритель',
    icon: '🚀',
    desc: 'Повышает множитель клика (энергия = 1 × множитель)',
    baseCost: 50,
    costMult: 1.18,
    baseEffect: 1,
    effectMult: 1.12,
    effectLabel: (n, eff) => `+${formatNum(eff)} к ×клика`,
  },
  storage: {
    id: 'storage',
    name: 'Хранилище',
    icon: '🔋',
    desc: 'Увеличивает ёмкость энергии',
    baseCost: 30,
    costMult: 1.14,
    baseEffect: 100,
    effectMult: 1.15,
    effectLabel: (n, eff) => `+${formatNum(eff)} ёмкости`,
  },
};

const SECTORS = [
  {
    id: 'solar',
    name: 'Солнечная система',
    icon: '☀️',
    desc: 'Стартовый сектор. Базовая добыча.',
    unlockCost: 0,
    multiplier: 1,
    color: '#fbbf24',
  },
  {
    id: 'orion',
    name: 'Туманность Ориона',
    icon: '🌌',
    desc: '×1.5 к всей добыче энергии',
    unlockCost: 5000,
    multiplier: 1.5,
    color: '#a78bfa',
  },
  {
    id: 'andromeda',
    name: 'Андромеда',
    icon: '🌀',
    desc: '×2.5 к всей добыче энергии',
    unlockCost: 50000,
    multiplier: 2.5,
    color: '#60a5fa',
  },
  {
    id: 'quasar',
    name: 'Квазар Z-7',
    icon: '💫',
    desc: '×5 к всей добыче энергии',
    unlockCost: 500000,
    multiplier: 5,
    color: '#f472b6',
  },
  {
    id: 'void',
    name: 'Тёмная пустота',
    icon: '🕳️',
    desc: '×10 к всей добыче энергии',
    unlockCost: 5000000,
    multiplier: 10,
    color: '#34d399',
  },
];

/** Награды ежедневного бонуса по дню серии (1–7, затем цикл) */
const DAILY_REWARDS = [
  { energy: 100, label: '100 энергии' },
  { energy: 250, label: '250 энергии' },
  { energy: 500, label: '500 энергии' },
  { energy: 1000, label: '1000 энергии' },
  { energy: 2500, label: '2500 энергии + ×2 кликов на 5 мин', clickBoost: 2, boostSec: 300 },
  { energy: 5000, label: '5000 энергии + ×1.5 пассив на 10 мин', passiveBoost: 1.5, boostSec: 600 },
  { energy: 10000, label: '10000 энергии + ×3 всё на 15 мин', allBoost: 3, boostSec: 900 },
];

function formatNum(n) {
  if (n < 1000) return Math.floor(n).toLocaleString('ru-RU');
  if (n < 1e6) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  if (n < 1e9) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n < 1e12) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
  return (n / 1e12).toFixed(1).replace(/\.0$/, '') + 'T';
}

function moduleCost(moduleId, level) {
  const m = MODULES[moduleId];
  return Math.floor(m.baseCost * Math.pow(m.costMult, level));
}

function moduleEffect(moduleId, level) {
  const m = MODULES[moduleId];
  if (level <= 0) return 0;
  return m.baseEffect * Math.pow(m.effectMult, level - 1) * level;
}

window.ES_DATA = {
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
};
