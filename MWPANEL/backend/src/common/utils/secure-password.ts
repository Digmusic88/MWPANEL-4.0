import { randomInt } from 'crypto';

const LOWERCASE = 'abcdefghijkmnpqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const NUMBERS = '23456789';
const SPECIAL = '@#$%&!';
const ALL = LOWERCASE + UPPERCASE + NUMBERS + SPECIAL;

const pick = (characters: string): string => characters[randomInt(characters.length)];

export function generateSecureTemporaryPassword(length = 12): string {
  if (!Number.isInteger(length) || length < 8) {
    throw new RangeError('La contraseña temporal debe tener al menos 8 caracteres');
  }

  const password = [pick(LOWERCASE), pick(UPPERCASE), pick(NUMBERS), pick(SPECIAL)];
  while (password.length < length) password.push(pick(ALL));

  for (let index = password.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [password[index], password[swapIndex]] = [password[swapIndex], password[index]];
  }

  return password.join('');
}
