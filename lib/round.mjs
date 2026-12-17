import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt } from 'node:crypto';

const nonceLength = 12;
const tagLength = 16;

export function parseGameSecret(value) {
  return /^[\da-f]{64}$/i.test(value ?? '') ? Buffer.from(value, 'hex') : null;
}

function packRound(round, secret) {
  const nonce = randomBytes(nonceLength);
  const cipher = createCipheriv('aes-256-gcm', secret, nonce, { authTagLength: tagLength });
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(round), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

function unpackRound(token, secret) {
  if (typeof token !== 'string' || !/^[\w-]+$/.test(token)) return null;

  const bytes = Buffer.from(token, 'base64url');
  const ciphertextStart = nonceLength + tagLength;
  if (bytes.length <= ciphertextStart || bytes.toString('base64url') !== token) return null;

  try {
    const nonce = bytes.subarray(0, nonceLength);
    const decipher = createDecipheriv('aes-256-gcm', secret, nonce, { authTagLength: tagLength });
    decipher.setAuthTag(bytes.subarray(nonceLength, ciphertextStart));
    const json = Buffer.concat([decipher.update(bytes.subarray(ciphertextStart)), decipher.final()]);
    return JSON.parse(json.toString('utf8'));
  } catch {
    return null;
  }
}

export function beginRound(moves, secret) {
  const computerIndex = randomInt(moves.length);
  const key = randomBytes(32);
  const message = JSON.stringify([computerIndex, moves[computerIndex]]);
  const commitment = createHmac('sha256', key).update(message, 'utf8').digest('hex');
  const token = packRound({ moves, computerIndex, key: key.toString('hex') }, secret);
  return { token, commitment };
}

export function finishRound(token, playerIndex, secret) {
  const round = unpackRound(token, secret);
  if (!round) return { error: 'Раунд недействителен. Начни новый раунд.' };

  const { moves, computerIndex, key } = round;
  if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= moves.length) {
    return { error: 'Выбери ход из списка.' };
  }

  // Each move beats the preceding half of the list, wrapping around the ends.
  const distance = (playerIndex - computerIndex + moves.length) % moves.length;
  const outcome = distance === 0 ? 'draw' : distance <= Math.floor(moves.length / 2) ? 'win' : 'lose';
  return { computerIndex, key, outcome };
}
