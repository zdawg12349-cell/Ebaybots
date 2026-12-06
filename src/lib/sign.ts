/**
 * A checksum for backup files, so a save restored from a file is the save BotBay wrote: hand
 * edits (say, adding money in a text editor) are caught and the restore is refused. It's a
 * tamper check for a single-player game, not cryptography.
 */
const SALT = 'botbay:save:v3:7f4e1c';

function lane(s: string, seed: number): number {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 2654435761);
    h = (h << 13) | (h >>> 19);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

export function signSave(payload: string): string {
  const a = lane(SALT + payload, 0x1b873593)
    .toString(16)
    .padStart(8, '0');
  const b = lane(payload + SALT, 0xcc9e2d51)
    .toString(16)
    .padStart(8, '0');
  return a + b;
}
