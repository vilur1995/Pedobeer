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
const meters = [...get('stats').querySelectorAll('progress')];
const careButtons = [...get('keys').querySelectorAll('button')];
const sleepButton = careButtons.find(button => button.dataset.action === 'sleep');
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
    return {
      name: saved.name, values,
      sleepUpdatedAt: sleeping ? saved.sleepUpdatedAt : null,
      sleepTarget: sleeping ? sleepTarget : null,
      games: Number.isSafeInteger(saved.games) && saved.games > 0 ? saved.games : 0,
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

function renderHome() {
  const sleeping = state.sleepUpdatedAt !== null;
  const id = sleeping ? 'sleeping' : careEffect?.mood ?? moodFor(state.values);
  const mood = moods[id];
  get('home-scene').dataset.mood = get('home').dataset.mood = id;
  if (actor.getAttribute('src') !== spriteSources[mood.sprite]) actor.src = spriteSources[mood.sprite];
  actor.alt = mood.alt;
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
  const journal = !!state && location.hash === '#journal';
  get('welcome').hidden = get('step').hidden = !!state;
  get('nav').hidden = !state;
  get('home').hidden = get('keys').hidden = !state || journal;
  get('journal').hidden = !journal;
  get('home-link').toggleAttribute('aria-current', !!state && !journal);
  get('journal-link').toggleAttribute('aria-current', journal);
  if (state) get(journal ? 'journal-link' : 'home-link').setAttribute('aria-current', 'page');
  if (journal) renderJournal();
  else if (state) renderHome();
}

nameField.addEventListener('input', updateName);
get('naming').addEventListener('submit', event => {
  event.preventDefault();
  const name = updateName();
  if (!name || state) return;
  state = { name, values: [...initialValues], games: 0, events: [], sleepUpdatedAt: null, sleepTarget: null };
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
  actor.classList.remove('react');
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
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!state || state.sleepUpdatedAt !== null) return;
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
    actor.classList.add('react');
    reactionTimer = setTimeout(() => actor.classList.remove('react'), 280);
  }
  route();
});

function tick(now = Date.now()) {
  if (!state) return;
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
    if (woke || location.hash !== '#journal') route();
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
  if (location.hash !== '#journal') renderHome();
}

window.addEventListener('hashchange', route);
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
