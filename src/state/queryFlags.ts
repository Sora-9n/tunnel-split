export interface QueryFlags {
  readonly mute: boolean;
  readonly unlockAll: boolean;
}

/**
 * Parse runtime URL query flags:
 * - `?mute=1` or `?mute=true` -> forces audio mute
 * - `?unlock=all` or `?unlock=1` -> unlocks all chapters and stages
 */
export function parseQueryFlags(search: string): QueryFlags {
  const params = new URLSearchParams(search);
  const rawMute = (params.get('mute') ?? '').trim().toLowerCase();
  const rawUnlock = (params.get('unlock') ?? '').trim().toLowerCase();

  return {
    mute: rawMute === '1' || rawMute === 'true',
    unlockAll: rawUnlock === 'all' || rawUnlock === '1',
  };
}
