import { createGameHandler } from '../lib/game-request.mjs';
import { parseGameSecret } from '../lib/round.mjs';

export default {
  fetch: createGameHandler(parseGameSecret(process.env.GAME_TOKEN_SECRET)),
};
