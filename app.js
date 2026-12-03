'use strict';

const storageKey = 'tama90-local-v2';
const initialValues = [68, 64, 72, 100];
const sleepThreshold = 50;
const sleepGain = 20;
const sleepStepMs = 350;
const decayStepMs = 30000;
const cookieSatiety = 5;
const eatingMs = 1400;
const pettingMs = 1650;
const healingMs = 1850;
const sipMs = 1100;
const playingMs = 2100;
const joyRewardMs = 30000;
const rewardCoins = 2;
const firstFlyWaveMs = 18000;
const flyLandingMs = 350;
const flyDeadlineMs = 7000;
const flyBite = 5;
const wardrobe = {
  bandana: { name: 'Бандана', price: 4 },
  scarf: { name: 'Шарф', price: 8 },
  hat: { name: 'Панама', price: 12 }
};
const actions = {
  pet: { delta: [0, 0, 14, 0], message: 'Довольно зажмурился.' },
  play: { delta: [-6, -8, 20, 0], message: 'Поймал мячик и весело подпрыгнул.' },
  heal: { delta: [0, 0, 0, 22], message: 'Выпил ягодный сироп.' },
  trick: { delta: [0, 0, 0, 0], message: 'Станцевал медвежий танец!' }
};
const moods = {
  ok: { name: 'В ПОРЯДКЕ', line: 'Рад тебя видеть!', sprite: 'bear', icon: 'spark', alt: 'Стоит и улыбается' },
  hungry: { name: 'ГОЛОДНЫЙ', line: 'Живот урчит.', sprite: 'hungry', icon: 'berries', alt: 'Сгорбился и держится за живот', action: 'feed', care: 'кормить' },
  eating: { name: 'ЕСТ ПЕЧЕНЬЕ', sprite: 'cookie', icon: 'cookie', alt: 'Держит печеньку у рта и жуёт' },
  petting: { name: 'ЕГО ГЛАДЯТ', line: 'Довольно зажмурился.', sprite: 'petting', icon: 'heart', alt: 'Прикрыл глаза и наклонился к ладони' },
  healing: { name: 'ПЬЁТ СИРОП', line: 'Пьёт ягодный сироп с ложки.', sprite: 'syrup', icon: 'cross', alt: 'Наклонился к ложке и поморщился от сиропа' },
  playing: { name: 'ИГРАЕТ С МЯЧОМ', line: 'Ловит мячик обеими лапами.', sprite: 'playing', icon: 'ball', alt: 'Присел и вытянул лапы, чтобы поймать мячик' },
  sleepy: { name: 'СОННЫЙ', line: 'Зевает и трёт глаз лапой.', sprite: 'drowsy', icon: 'moon', alt: 'Стоит и трёт глаз лапой', action: 'sleep', care: 'спать' },
  sleeping: { name: 'СПИТ', sprite: 'sleep', icon: 'moon', alt: 'Спит на боку, положив голову на лапы' },
  bored: { name: 'СКУЧАЕТ', line: 'Хочет поиграть с тобой.', sprite: 'bored', icon: 'ball', alt: 'Сидит, подперев щёку лапой', action: 'play', care: 'играть' },
  sick: { name: 'НЕДОМОГАНИЕ', line: 'Ему нужно немного заботы.', sprite: 'sick', icon: 'cross', alt: 'Сидит, пригнувшись и держась за лоб', action: 'heal', care: 'лечить' },
  joy: { name: 'ОЧЕНЬ СЧАСТЛИВ', line: 'Подпрыгивает от радости!', sprite: 'joy', icon: 'heart', alt: 'Подпрыгивает с поднятыми лапами' }
};
const get = id => document.getElementById(id);
const clamp = n => Math.max(0, Math.min(100, n));
const sleepGoal = energy => clamp(energy + sleepGain);
const nameField = get('pet-name');
const actor = get('pet-sprite');
const actorFigure = get('pet-figure');
const meters = [...get('stats').querySelectorAll('progress')];
const careButtons = [...get('keys').querySelectorAll('button')];
const sleepButton = careButtons.find(button => button.dataset.action === 'sleep');
const wardrobeItems = [...get('wardrobe-items').querySelectorAll('button')];
const flyButtons = new Map([['left', get('fly-left')], ['right', get('fly-right')]]);
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const spriteSources = Object.fromEntries(
  Object.values(moods).map(m => [m.sprite, 'assets/' + m.sprite + '.png'])
);

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const validValues = Array.isArray(saved?.values) && saved.values.length === 4 && saved.values.every(Number.isFinite);
    if (!saved?.name || typeof saved.name !== 'string' || !validValues) return null;
    const values = saved.values.map(clamp);
    const sleepTarget = Number.isFinite(saved.sleepTarget) ? clamp(saved.sleepTarget) : sleepGoal(values[1]);
    const sleeping = Number.isFinite(saved.sleepUpdatedAt) && saved.sleepUpdatedAt > 0 && sleepTarget > values[1];
    const owned = Array.isArray(saved.owned) ? [...new Set(saved.owned.filter(item => Object.hasOwn(wardrobe,item)))] : [];
    return {
      name: saved.name, values,
      sleepUpdatedAt: sleeping ? saved.sleepUpdatedAt : null,
      sleepTarget: sleeping ? sleepTarget : null,
      games: Number.isSafeInteger(saved.games) && saved.games > 0 ? saved.games : 0,
      coins: Number.isSafeInteger(saved.coins) && saved.coins >= 0 ? saved.coins : 0,
      owned, outfit: owned.includes(saved.outfit) ? saved.outfit : null,
      lastCoinAt: Number.isFinite(saved.lastCoinAt) && saved.lastCoinAt > 0 ? saved.lastCoinAt : null,
      events: Array.isArray(saved.events) ? saved.events.filter(event =>
        typeof event?.text === 'string' && Number.isFinite(event.time) && Math.abs(event.time) <= 8.64e15
      ).slice(0, 15) : []
    };
  } catch { return null; }
}

let state = readState();
let nextDecayAt = Date.now() + decayStepMs;
let careEffect = null;
let careEffectTimer;
let healingRevealTimer;
let joyElapsed = 0;
let lastJoyTick = null;
let coinAnimationTimer;
let selectedOutfit = state?.outfit ?? 'bandana';
let previewing = true;
let nextFlyIn = firstFlyWaveMs;
let flyTimeLeft = 0;
let lastFlyTick = null;
let flyAlertTimer;
const activeFlies = new Set();

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
}

function updateName() {
  const name = nameField.value.trim();
  const length = [...name].length;
  const tooLong = length > 20;
  nameField.setAttribute('aria-invalid', String(tooLong));
  get('name-hint').textContent = tooLong ? 'Сократи имя до 20 символов.' : 'От 1 до 20 символов.';
  get('start').disabled = tooLong || length === 0;
  return get('start').disabled ? '' : name;
}

function record(message) {
  state.events = [{ text: message, time: Date.now() }, ...state.events].slice(0, 15);
}

function moodFor([food, energy, happiness, health]) {
  if (health < 50) return 'sick';
  if (food < 50) return 'hungry';
  if (energy < sleepThreshold) return 'sleepy';
  if (happiness < 50) return 'bored';
  return happiness >= 85 ? 'joy' : 'ok';
}

function renderWallet() {
  const count = String(state.coins);
  if (get('coin-count').textContent !== count) {
    get('coin-count').textContent = count;
    get('wallet').setAttribute('aria-label', 'Гардероб, монеты: ' + count);
  }
}

function flyNotice(message, result = '') {
  const alert = get('fly-alert');
  alert.hidden = false;
  alert.dataset.result = result;
  alert.textContent = message;
  clearTimeout(flyAlertTimer);
  if (result) flyAlertTimer = setTimeout(() => { alert.hidden = true; }, 3700);
}

function finishFlyWave() {
  activeFlies.clear();
  for (const button of flyButtons.values()) button.hidden = true;
  nextFlyIn = 45000 + Math.floor(Math.random() * 15001);
}

function tickFlies(now) {
  if (!state || document.hidden || get('home').hidden) {
    lastFlyTick = null;
    return;
  }
  const elapsed = lastFlyTick === null ? 0 : Math.max(0, now - lastFlyTick);
  lastFlyTick = now;
  if (!activeFlies.size) {
    nextFlyIn -= elapsed;
    if (nextFlyIn > 0) return;
    flyTimeLeft = flyDeadlineMs;
    get('home-scene').style.setProperty('--fly-progress', '0');
    for (const [id, button] of flyButtons) {
      activeFlies.add(id);
      button.hidden = false;
    }
    flyNotice('Мухи летят к Мишке! Прихлопни их.');
    return;
  }
  flyTimeLeft -= elapsed;
  const progress = (flyDeadlineMs - flyTimeLeft) / (flyDeadlineMs - flyLandingMs);
  get('home-scene').style.setProperty('--fly-progress', String(Math.min(1, progress)));
  if (flyTimeLeft > 0) return;
  const missed = activeFlies.size;
  const lost = missed * flyBite;
  finishFlyWave();
  const energyBefore = state.values[1];
  state.values = state.values.map(value => clamp(value - lost));
  if (state.sleepUpdatedAt !== null) state.sleepTarget -= energyBefore - state.values[1];
  const message = (missed === 1 ? 'Муха укусила Мишку.' : 'Мухи укусили Мишку.') + ' −' + lost + ' ко всем шкалам.';
  record(message);
  save();
  flyNotice(message, 'bite');
  renderHome();
}

function swatFly(id) {
  if (!state || document.hidden || get('home').hidden || !flyButtons.has(id)) return;
  tickFlies(Date.now());
  if (!activeFlies.delete(id)) return;
  flyButtons.get(id).hidden = true;
  if (activeFlies.size) {
    flyNotice('Осталась одна муха!');
    return;
  }
  finishFlyWave();
  record('Все мухи прогнаны.');
  save();
  flyNotice('Все мухи прогнаны!', 'clear');
}

function awardCoins(now) {
  const current = readState();
  const last = current?.lastCoinAt ?? state.lastCoinAt;
  if (last !== null && now - last < joyRewardMs) return;
  state.coins = Math.min(Number.MAX_SAFE_INTEGER, (current?.coins ?? state.coins) + rewardCoins);
  state.lastCoinAt = now;
  record('За радость Мишка получил 2 монеты.');
  save();
  renderWallet();
  get('coin-feedback').textContent = 'Получено 2 монеты. Всего ' + state.coins + '.';
  if (location.hash === '#wardrobe') renderWardrobe();
  if (location.hash === '#journal') renderJournal();
  if (get('home').hidden) return;
  const scene = get('home-scene');
  scene.classList.remove('coin-award');
  void scene.offsetWidth;
  scene.classList.add('coin-award');
  clearTimeout(coinAnimationTimer);
  coinAnimationTimer = setTimeout(() => scene.classList.remove('coin-award'), 1300);
}

function trackJoy(now = Date.now()) {
  const joyful = state && state.sleepUpdatedAt === null && moodFor(state.values) === 'joy';
  const goal = get('joy-goal');
  goal.hidden = !joyful;
  if (!joyful) joyElapsed = 0;
  if (!joyful || document.hidden) {
    lastJoyTick = null;
    return;
  }
  if (lastJoyTick !== null) joyElapsed += Math.min(joyRewardMs, Math.max(0, now - lastJoyTick));
  lastJoyTick = now;
  if (joyElapsed >= joyRewardMs) {
    joyElapsed %= joyRewardMs;
    awardCoins(now);
  }
  get('joy-progress').value = joyElapsed / 1000;
  const seconds = Math.ceil((joyRewardMs - joyElapsed) / 1000) + ' сек.';
  if (get('joy-seconds').textContent !== seconds) get('joy-seconds').textContent = seconds;
}

function renderWardrobe() {
  const item = wardrobe[selectedOutfit];
  const owned = state.owned.includes(selectedOutfit);
  const wearing = state.outfit === selectedOutfit;
  const missing = Math.max(0, item.price - state.coins);
  get('fitting-outfit').dataset.outfit = previewing ? selectedOutfit : state.outfit ?? '';
  for (const card of wardrobeItems) {
    const key = card.dataset.preview;
    card.setAttribute('aria-pressed', String(key === selectedOutfit));
    const status = card.querySelector('small');
    status.textContent = key === state.outfit ? 'Надето' : state.owned.includes(key) ? 'Куплено' : coinLabel(wardrobe[key].price);
  }
  const button = get('wardrobe-action');
  button.textContent = wearing ? 'Снять' : owned ? 'Надеть' : 'Купить за ' + coinLabel(item.price);
  button.disabled = !owned && missing > 0;
  const note = wearing ? 'Мишка носит эту вещь.' : owned ? 'Эта вещь уже у тебя.' :
    missing === 1 ? 'Нужна ещё 1 монета.' : missing ? 'Нужно ещё ' + coinLabel(missing) + '.' : 'После покупки вещь сразу будет на Мишке.';
  if (get('wardrobe-note').textContent !== note) get('wardrobe-note').textContent = note;
}

function coinLabel(number) {
  if (number === 1) return '1 монета';
  return number + (number >= 2 && number <= 4 ? ' монеты' : ' монет');
}

get('wardrobe-action').addEventListener('click', () => {
  if (!state || location.hash !== '#wardrobe') return;
  state = readState() ?? state;
  const item = wardrobe[selectedOutfit];
  if (state.outfit === selectedOutfit) {
    state.outfit = null;
    previewing = false;
  } else {
    if (!state.owned.includes(selectedOutfit)) {
      if (state.coins < item.price) {
        route();
        return;
      }
      state.coins -= item.price;
      state.owned.push(selectedOutfit);
      record('В гардеробе появилась новая вещь — ' + item.name.toLowerCase() + '.');
    }
    state.outfit = selectedOutfit;
    previewing = true;
  }
  save();
  route();
});

function renderHome() {
  const sleeping = state.sleepUpdatedAt !== null;
  const id = sleeping ? 'sleeping' : careEffect?.mood ?? moodFor(state.values);
  const mood = moods[id];
  get('home-scene').dataset.mood = get('home').dataset.mood = id;
  if (actor.getAttribute('src') !== spriteSources[mood.sprite]) actor.src = spriteSources[mood.sprite];
  actor.alt = mood.alt;
  get('pet-outfit').dataset.outfit = state.outfit ?? '';
  get('mood-icon').className = 'pixel-icon pixel-' + mood.icon;
  get('pet-title').textContent = state.name;
  get('mood-name').textContent = mood.name;
  const sipping = id === 'healing' && !careEffect.revealed;
  let line = mood.line;
  if (sleeping) line = 'Набирается сил до ' + state.sleepTarget + '%';
  if (id === 'eating') line = 'Сытость +' + careEffect.gain + '%';
  if (id === 'healing' && !sipping) line = careEffect.gain ? 'Здоровье +' + careEffect.gain + '%' : 'Сироп выпит.';
  if (get('mood-line').textContent !== line) get('mood-line').textContent = line;
  const playGain = get('play-gain');
  playGain.hidden = id !== 'playing' || careEffect.gain === 0;
  if (!playGain.hidden) playGain.textContent = 'Счастье +' + careEffect.gain;
  get('pet-meta').textContent = mood.care ? 'Нужна забота · ' + mood.care : 'ДЕНЬ 01 · ДЕТЁНЫШ';
  meters.forEach((meter, index) => {
    const value = index === 3 && sipping ? clamp(state.values[index] - careEffect.gain) : state.values[index];
    meter.value = value;
    meter.nextElementSibling.textContent = value + '%';
    meter.parentElement.classList.toggle('critical', value < 50);
  });
  sleepButton.textContent = sleeping ? 'Спит…' : 'Спать';
  careButtons.forEach(button => {
    button.disabled = sleeping;
    button.toggleAttribute('data-recommended', button.dataset.action === mood.action);
  });
}

function renderJournal() {
  get('dance-outfit').dataset.outfit = state.outfit ?? '';
  get('journal-meta').textContent = state.name.toLocaleUpperCase('ru-RU') + ' · ДЕНЬ 01';
  const remaining = Math.max(0, 3 - state.games);
  get('unlock').textContent = remaining === 0 ? 'Трюк открыт · 3/3' :
    remaining === 1 ? 'Сыграй ещё 1 раз · 2/3' : 'Сыграй ещё ' + remaining + ' раза · ' + state.games + '/3';
  get('trick-progress').value = Math.min(3, state.games);
  get('trick').disabled = remaining > 0 || state.sleepUpdatedAt !== null;
  get('events').replaceChildren(...state.events.map(event => {
    const row = document.createElement('li');
    const time = document.createElement('time');
    const date = new Date(event.time);
    time.dateTime = date.toISOString();
    time.textContent = timeFormat.format(date);
    const message = document.createElement('span');
    message.textContent = event.text;
    row.append(time, message);
    return row;
  }));
}

function route() {
  const screen = !state ? 'welcome' : location.hash === '#wardrobe' ? 'wardrobe' : location.hash === '#journal' ? 'journal' : 'home';
  get('welcome').hidden = get('step').hidden = !!state;
  get('nav').hidden = get('wallet').hidden = !state;
  get('home').hidden = get('keys').hidden = screen !== 'home';
  if (screen !== 'home' || document.hidden) lastFlyTick = null;
  else if (lastFlyTick === null) lastFlyTick = Date.now();
  get('journal').hidden = screen !== 'journal';
  get('wardrobe').hidden = screen !== 'wardrobe';
  for (const id of ['home','journal','wardrobe']) {
    const link = get(id + '-link');
    link.toggleAttribute('aria-current', screen === id);
    if (screen === id) link.setAttribute('aria-current', 'page');
  }
  if (!state) return;
  renderWallet();
  if (screen === 'journal') renderJournal();
  if (screen === 'wardrobe') renderWardrobe();
  if (screen === 'home') renderHome();
  trackJoy();
}

nameField.addEventListener('input', updateName);
get('naming').addEventListener('submit', event => {
  event.preventDefault();
  const name = updateName();
  if (!name || state) return;
  state = { name, values: [...initialValues], games: 0, events: [], sleepUpdatedAt: null, sleepTarget: null,
    coins: 0, owned: [], outfit: null, lastCoinAt: null };
  nextDecayAt = Date.now() + decayStepMs;
  record('Поселился у тебя.');
  save();
  if (location.hash !== '#home') location.hash = 'home';
  route();
});

let reactionTimer;
let noticeTimer;
function showCareNotice(message) {
  get('mood-line').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    if (state && !get('home').hidden) renderHome();
  }, 2500);
}

function clearCareEffect() {
  clearTimeout(careEffectTimer);
  clearTimeout(healingRevealTimer);
  careEffect = null;
}

function showCareEffect(mood, duration, gain = 0) {
  const replay = careEffect?.mood === mood;
  clearCareEffect();
  clearTimeout(noticeTimer);
  clearTimeout(reactionTimer);
  actorFigure.classList.remove('react');
  if (replay) {
    const scene = get('home-scene');
    delete scene.dataset.mood;
    void scene.offsetWidth;
  }
  careEffect = { mood, gain };
  route();
  if (mood === 'healing') {
    healingRevealTimer = setTimeout(() => {
      careEffect.revealed = true;
      if (state && !get('home').hidden) renderHome();
    }, sipMs);
  }
  careEffectTimer = setTimeout(() => {
    clearCareEffect();
    if (state && !get('home').hidden) renderHome();
  }, duration);
}

function feedCookie() {
  const gain = Math.min(cookieSatiety, 100 - state.values[0]);
  if (gain === 0) {
    if (!careEffect) showCareNotice('Медвежонок уже сыт.');
    return;
  }
  state.values[0] += gain;
  record('Съел печеньку. Сытость +' + gain + '%.');
  save();
  showCareEffect('eating', eatingMs, gain);
}

function startSleep() {
  if (state.values[1] >= 100) {
    if (!careEffect) showCareNotice('Медвежонок уже выспался.');
    return;
  }
  clearCareEffect();
  clearTimeout(noticeTimer);
  state.sleepTarget = sleepGoal(state.values[1]);
  state.sleepUpdatedAt = Date.now();
  get('dance').hidden = true;
  record('Улёгся спать.');
  save();
  route();
}

document.addEventListener('click', event => {
  const fly = event.target.closest('[data-fly]')?.dataset.fly;
  if (fly) {
    swatFly(fly);
    return;
  }
  const preview = event.target.closest('[data-preview]')?.dataset.preview;
  if (state && location.hash === '#wardrobe' && Object.hasOwn(wardrobe,preview)) {
    selectedOutfit = preview;
    previewing = true;
    renderWardrobe();
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!state || state.sleepUpdatedAt !== null) return;
  trackJoy();
  if (action === 'sleep') {
    startSleep();
    return;
  }
  if (action === 'feed') {
    feedCookie();
    return;
  }
  if (!Object.hasOwn(actions, action) || (action === 'trick' && state.games < 3)) return;
  const { delta, message } = actions[action];
  const happinessBefore = state.values[2];
  const healthBefore = state.values[3];
  state.values = state.values.map((value, index) => clamp(value + delta[index]));
  if (action === 'play') {
    state.games++;
    if (state.values[0] === 0 || state.values[1] === 0) state.values[3] = clamp(state.values[3] - 8);
  }
  record(message);
  save();
  if (action === 'pet') {
    showCareEffect('petting', pettingMs);
    return;
  }
  if (action === 'heal') {
    showCareEffect('healing', healingMs, state.values[3] - healthBefore);
    return;
  }
  if (action === 'play') {
    showCareEffect('playing', playingMs, state.values[2] - happinessBefore);
    return;
  }
  clearCareEffect();
  if (action === 'trick') {
    const dance = get('dance');
    dance.hidden = false;
    dance.classList.remove('play');
    requestAnimationFrame(() => requestAnimationFrame(() => dance.classList.add('play')));
    get('trick-notice').textContent = message;
  } else {
    get('action-feedback').textContent = message;
    clearTimeout(reactionTimer);
    actorFigure.classList.add('react');
    reactionTimer = setTimeout(() => actorFigure.classList.remove('react'), 280);
  }
  route();
});

function tick(now = Date.now()) {
  if (!state) return;
  tickFlies(now);
  trackJoy(now);
  if (state.sleepUpdatedAt !== null) {
    if (now < state.sleepUpdatedAt) {
      state.sleepUpdatedAt = now;
      save();
      return;
    }
    const steps = Math.floor((now - state.sleepUpdatedAt) / sleepStepMs);
    if (steps === 0) return;
    state.values[1] = Math.min(state.sleepTarget, state.values[1] + steps);
    const woke = state.values[1] === state.sleepTarget;
    if (woke) {
      state.sleepUpdatedAt = null;
      state.sleepTarget = null;
      nextDecayAt = now + decayStepMs;
      record('Проснулся и набрался сил.');
    } else {
      state.sleepUpdatedAt += steps * sleepStepMs;
    }
    save();
    if (woke || !get('home').hidden) route();
    return;
  }
  if (document.hidden || now < nextDecayAt) return;
  nextDecayAt = now + decayStepMs;
  const [food, energy, happiness, health] = state.values;
  const neglect = food < 25 || energy < 25 ? 4 : 0;
  const next = [clamp(food - 4), clamp(energy - 3), clamp(happiness - 5), clamp(health - neglect)];
  if (next.every((value, index) => value === state.values[index])) return;
  state.values = next;
  save();
  trackJoy(now);
  if (!get('home').hidden) renderHome();
}

window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  lastJoyTick = null;
  lastFlyTick = document.hidden || get('home').hidden ? null : Date.now();
  trackJoy();
});
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  const wasSleeping = state && state.sleepUpdatedAt !== null;
  state = readState();
  if (wasSleeping && state?.sleepUpdatedAt === null) nextDecayAt = Date.now() + decayStepMs;
  route();
});
setInterval(tick, sleepStepMs / 2);
updateName();
tick();
route();
for (const src of Object.values(spriteSources)) {
  const preload = new Image();
  preload.src = src;
}
