import { beginRound, finishRound } from './round.mjs';

function json(payload, status = 200, extraHeaders = {}) {
  return Response.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

function validMoves(moves) {
  return Array.isArray(moves) && moves.length >= 3 && moves.length % 2 === 1 &&
    moves.every(move => typeof move === 'string' && move.trim().length > 0);
}

export function createGameHandler(secret) {
  return async function handleGame(request) {
    if (request.method !== 'POST') {
      return json({ error: 'Используй метод POST.' }, 405, { Allow: 'POST' });
    }
    if (!secret) return json({ error: 'На сервере не настроен ключ игры.' }, 503);

    let input;
    try {
      input = await request.json();
    } catch {
      return json({ error: 'Ожидался запрос в формате JSON.' }, 400);
    }

    if (input?.action === 'start') {
      if (!validMoves(input.moves)) {
        return json({ error: 'Нужно нечётное число ходов от трёх с непустыми названиями.' }, 400);
      }
      return json(beginRound(input.moves, secret));
    }

    if (input?.action === 'play') {
      const result = finishRound(input.token, input.playerIndex, secret);
      return json(result, result.error ? 400 : 200);
    }

    return json({ error: 'Неизвестное действие.' }, 400);
  };
}
