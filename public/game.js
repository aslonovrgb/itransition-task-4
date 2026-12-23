'use strict';

const movePresentation = new Map([
  ['Rock', { name: 'Камень', symbol: '✊' }],
  ['Paper', { name: 'Бумага', symbol: '✋' }],
  ['Scissors', { name: 'Ножницы', symbol: '✌️' }],
]);
const nameConsonants = 'бвгдклмнпрстфх';
const nameVowels = 'аеёиоу';
const outcomes = { win: 'Ты выиграл!', lose: 'Компьютер выиграл', draw: 'Ничья' };
const moveCountWords = { one: 'ход', few: 'хода', many: 'ходов' };
const moveCountRules = new Intl.PluralRules('ru');
const elements = {};
for (const id of [
  'moves', 'move-count', 'status', 'error', 'round-result', 'outcome', 'matchup',
  'new-round', 'commitment', 'proof-details', 'reveal-key', 'reveal-message',
  'verify-proof', 'proof-status', 'settings', 'settings-form', 'settings-error',
  'settings-moves', 'open-settings', 'cancel-settings', 'add-moves', 'remove-moves',
]) {
  elements[id] = document.getElementById(id);
}

let moves = [...movePresentation.keys()];
let draft = [];
let dragIndex = null;
let round = null;
let result = null;
let selectedIndex = null;
let busy = false;

function moveName(index) {
  return movePresentation.get(moves[index])?.name ?? moves[index];
}

function showError(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

function renderMoves() {
  elements.moves.replaceChildren();
  elements['move-count'].textContent = moves.length + ' ' + moveCountWords[moveCountRules.select(moves.length)];
  moves.forEach((move, index) => {
    const button = document.createElement('button');
    button.className = 'btn move';
    button.type = 'button';
    const symbol = document.createElement('span');
    symbol.className = 'move-symbol';
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = movePresentation.get(move)?.symbol ?? '✦';
    const label = document.createElement('span');
    label.textContent = moveName(index);
    button.append(symbol, label);
    button.addEventListener('click', () => play(index));
    elements.moves.append(button);
  });
  updateControls();
}

function updateControls() {
  for (const [index, button] of Array.from(elements.moves.children).entries()) {
    button.disabled = busy || !round || Boolean(result);
    button.setAttribute('aria-pressed', String(index === selectedIndex));
  }
  elements['open-settings'].disabled = busy;
  elements['new-round'].hidden = busy || Boolean(round && !result);
  elements['new-round'].textContent = round ? 'Сыграть ещё' : 'Повторить';
}

async function sendGameRequest(body) {
  const response = await fetch('/api/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'Сервер не ответил на запрос.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function startRound() {
  busy = true;
  round = null;
  result = null;
  selectedIndex = null;
  elements['round-result'].hidden = true;
  elements['proof-details'].hidden = true;
  elements['verify-proof'].disabled = false;
  elements['proof-status'].textContent = '';
  elements['proof-status'].classList.remove('invalid');
  elements.commitment.textContent = 'Подготовка раунда…';
  elements.status.textContent = 'Компьютер выбирает ход.';
  showError(elements.error);
  updateControls();
  try {
    round = await sendGameRequest({ action: 'start', moves });
    elements.commitment.textContent = round.commitment;
    elements.status.textContent = 'Раунд готов. Выбери ход.';
  } catch (error) {
    elements.commitment.textContent = 'Раунд не начат';
    showError(elements.error, 'Не удалось начать раунд. ' + error.message);
  } finally {
    busy = false;
    updateControls();
  }
}

async function play(playerIndex) {
  if (!round || busy || result) return;
  selectedIndex = playerIndex;
  busy = true;
  showError(elements.error);
  updateControls();
  try {
    result = await sendGameRequest({ action: 'play', token: round.token, playerIndex });
    elements.outcome.textContent = outcomes[result.outcome];
    elements.matchup.textContent = 'Ты — ' + moveName(playerIndex) + '. Компьютер — ' + moveName(result.computerIndex) + '.';
    elements['round-result'].dataset.outcome = result.outcome;
    elements['round-result'].hidden = false;
    elements['reveal-key'].textContent = result.key;
    elements['reveal-message'].textContent = JSON.stringify([result.computerIndex, moves[result.computerIndex]]);
    elements['proof-details'].hidden = false;
    elements.status.textContent = elements.outcome.textContent + '. ' + elements.matchup.textContent;
  } catch (error) {
    selectedIndex = null;
    showError(elements.error, 'Не удалось завершить раунд. ' + error.message);
    if (error.status === 400) round = null;
  } finally {
    busy = false;
    updateControls();
  }
}

async function verifyProof() {
  if (!round || !result) return;
  const currentRound = round;
  const currentResult = result;
  elements['verify-proof'].disabled = true;
  const status = elements['proof-status'];
  status.classList.remove('invalid');
  try {
    const keyBytes = Uint8Array.from(currentResult.key.match(/../g), pair => parseInt(pair, 16));
    const key = await crypto.subtle.importKey(
      'raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const signature = Uint8Array.from(currentRound.commitment.match(/../g), pair => parseInt(pair, 16));
    const data = new TextEncoder().encode(elements['reveal-message'].textContent);
    const matches = await crypto.subtle.verify('HMAC', key, signature, data);
    if (result !== currentResult) return;
    status.textContent = matches ? 'HMAC совпал. Компьютер сохранил исходный ход.' : 'HMAC не совпал.';
    status.classList.toggle('invalid', !matches);
  } catch {
    if (result !== currentResult) return;
    status.textContent = 'Не удалось проверить HMAC. Для проверки открой игру по HTTPS или на localhost.';
    status.classList.add('invalid');
  }
}

function sortButton(label, description, disabled, action) {
  const button = document.createElement('button');
  button.className = 'btn btn-settings sort-button';
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-label', description);
  button.disabled = disabled;
  button.addEventListener('click', action);
  return button;
}

function reorder(from, to) {
  if (from === null || from === to) return;
  const [move] = draft.splice(from, 1);
  draft.splice(to, 0, move);
  renderSettings();
}

function renderSettings() {
  elements['settings-moves'].replaceChildren();
  draft.forEach((move, index) => {
    const row = document.createElement('li');
    const handle = document.createElement('span');
    handle.className = 'drag-grip';
    handle.textContent = '⠿';
    handle.draggable = true;
    handle.setAttribute('aria-hidden', 'true');
    handle.addEventListener('dragstart', event => {
      dragIndex = index;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    });
    handle.addEventListener('dragend', () => {
      dragIndex = null;
      elements['settings-moves'].querySelectorAll('.drag-over').forEach(item => item.classList.remove('drag-over'));
    });
    row.addEventListener('dragover', event => {
      if (dragIndex === null) return;
      event.preventDefault();
      row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', event => {
      if (!row.contains(event.relatedTarget)) row.classList.remove('drag-over');
    });
    row.addEventListener('drop', event => {
      if (dragIndex === null) return;
      event.preventDefault();
      const from = dragIndex;
      dragIndex = null;
      row.classList.remove('drag-over');
      reorder(from, index);
    });

    const input = document.createElement('input');
    input.className = 'form-control';
    input.value = move;
    input.required = true;
    input.setAttribute('aria-label', 'Название хода ' + (index + 1));
    input.addEventListener('input', () => { draft[index] = input.value; });
    row.append(
      handle, input,
      sortButton('↑', 'Поднять ход ' + (index + 1), index === 0, () => reorder(index, index - 1)),
      sortButton('↓', 'Опустить ход ' + (index + 1), index === draft.length - 1, () => reorder(index, index + 1))
    );
    elements['settings-moves'].append(row);
  });
  elements['remove-moves'].disabled = draft.length === 3;
}

function newName() {
  const taken = new Set(draft.map(move => move.trim().toLowerCase()));
  const randomLetter = letters => letters[Math.floor(Math.random() * letters.length)];
  const randomSyllable = () => randomLetter(nameConsonants) + randomLetter(nameVowels);

  let name = randomSyllable() + randomSyllable() + randomSyllable();
  // Add another syllable on collision, so a finite list of words never limits the game.
  while (taken.has(name)) name += randomSyllable();
  return name[0].toUpperCase() + name.slice(1);
}

elements['open-settings'].addEventListener('click', () => {
  draft = [...moves];
  showError(elements['settings-error']);
  renderSettings();
  elements.settings.showModal();
});
elements['cancel-settings'].addEventListener('click', () => elements.settings.close());
elements['add-moves'].addEventListener('click', () => {
  draft.push(newName());
  draft.push(newName());
  renderSettings();
});
elements['remove-moves'].addEventListener('click', () => {
  if (draft.length <= 3) return;
  draft.splice(-2);
  renderSettings();
});
elements['settings-form'].addEventListener('submit', event => {
  event.preventDefault();
  const names = draft.map(move => move.trim());
  if (names.some(move => move.length === 0)) {
    showError(elements['settings-error'], 'Укажи название каждого хода.');
    return;
  }
  moves = names;
  elements.settings.close();
  renderMoves();
  startRound();
});
elements['new-round'].addEventListener('click', startRound);
elements['verify-proof'].addEventListener('click', verifyProof);

renderMoves();
startRound();
