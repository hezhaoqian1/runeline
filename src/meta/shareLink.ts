export const SHARE_QUERY_REPLAY = 'replay' as const;
export const SHARE_QUERY_CUSTOM = 'custom' as const;

export const MAX_REPLAY_SHARE_LINK_CODE_LEN = 32_768;
export const MAX_CUSTOM_SHARE_LINK_CODE_LEN = 64;

export type ShareDeepLinkTarget =
  | { readonly kind: 'replay'; readonly code: string; readonly fromHash: boolean }
  | { readonly kind: 'custom'; readonly code: string; readonly fromHash: boolean };

export type BuildShareUrlResult =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

const STRIP_ON_BUILD_PARAMS = new Set<string>([
  SHARE_QUERY_REPLAY,
  SHARE_QUERY_CUSTOM,
  'bench',
  'metaBench',
]);

function normalizeCandidateToken(raw: string | null | undefined, maxLen: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

function parseHashParams(hash: string): URLSearchParams | null {
  const cleaned = hash.startsWith('#') ? hash.slice(1).trim() : hash.trim();
  if (!cleaned) return null;
  const normalized = cleaned.startsWith('?') ? cleaned.slice(1) : cleaned;
  if (!normalized.includes('=')) return null;
  return new URLSearchParams(normalized);
}

/**
 * Parses an incoming browser URL (or search/hash fragment) for a `?replay=` / `#replay=`
 * or `?custom=` / `#custom=` deep-link share target.
 * Returns null if no share parameter is present or if it exceeds safety length limits.
 */
export function parseShareDeepLink(
  search: string,
  hash = '',
): ShareDeepLinkTarget | null {
  const searchParams = new URLSearchParams(search);
  const queryReplay = normalizeCandidateToken(
    searchParams.get(SHARE_QUERY_REPLAY),
    MAX_REPLAY_SHARE_LINK_CODE_LEN,
  );
  if (queryReplay !== null) {
    return { kind: 'replay', code: queryReplay, fromHash: false };
  }
  const queryCustom = normalizeCandidateToken(
    searchParams.get(SHARE_QUERY_CUSTOM),
    MAX_CUSTOM_SHARE_LINK_CODE_LEN,
  );
  if (queryCustom !== null) {
    return { kind: 'custom', code: queryCustom, fromHash: false };
  }

  const hashParams = parseHashParams(hash);
  if (hashParams) {
    const hashReplay = normalizeCandidateToken(
      hashParams.get(SHARE_QUERY_REPLAY),
      MAX_REPLAY_SHARE_LINK_CODE_LEN,
    );
    if (hashReplay !== null) {
      return { kind: 'replay', code: hashReplay, fromHash: true };
    }
    const hashCustom = normalizeCandidateToken(
      hashParams.get(SHARE_QUERY_CUSTOM),
      MAX_CUSTOM_SHARE_LINK_CODE_LEN,
    );
    if (hashCustom !== null) {
      return { kind: 'custom', code: hashCustom, fromHash: true };
    }
  }
  return null;
}

/**
 * Removes `replay` and `custom` deep-link parameters from query/hash so refreshing (F5)
 * does not re-trigger the deep-link in a loop. Preserves unrelated query params.
 */
export function stripShareParamsFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    let changed = false;
    if (url.searchParams.has(SHARE_QUERY_REPLAY)) {
      url.searchParams.delete(SHARE_QUERY_REPLAY);
      changed = true;
    }
    if (url.searchParams.has(SHARE_QUERY_CUSTOM)) {
      url.searchParams.delete(SHARE_QUERY_CUSTOM);
      changed = true;
    }
    const hashParams = parseHashParams(url.hash);
    if (hashParams) {
      let hashChanged = false;
      if (hashParams.has(SHARE_QUERY_REPLAY)) {
        hashParams.delete(SHARE_QUERY_REPLAY);
        hashChanged = true;
      }
      if (hashParams.has(SHARE_QUERY_CUSTOM)) {
        hashParams.delete(SHARE_QUERY_CUSTOM);
        hashChanged = true;
      }
      if (hashChanged) {
        const nextHash = hashParams.toString();
        url.hash = nextHash ? `#${nextHash}` : '';
        changed = true;
      }
    }
    return changed ? url.toString() : null;
  } catch {
    return null;
  }
}

function prepareShareBaseUrl(baseHref: string): URL | null {
  try {
    const url = new URL(baseHref);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    for (const key of STRIP_ON_BUILD_PARAMS) {
      url.searchParams.delete(key);
    }
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

/**
 * Builds a clean clickable deep-link URL for a compact `RL2-` / `RL1-` replay share code.
 * Uses query `?replay=...` for compact codes (<= 1,800 chars) and fragment `#replay=...`
 * for very long runs so static HTTP servers never reject long query headers.
 */
export function buildReplayShareUrl(baseHref: string, shareCode: string): BuildShareUrlResult {
  const code = normalizeCandidateToken(shareCode, MAX_REPLAY_SHARE_LINK_CODE_LEN);
  if (!code || (!code.startsWith('RL2-') && !code.startsWith('RL1-'))) {
    return { ok: false, reason: '无效的回放分享码' };
  }
  const url = prepareShareBaseUrl(baseHref);
  if (!url) {
    return { ok: false, reason: '当前页面地址不支持生成网页链接（请使用分享码）' };
  }
  if (code.length <= 1800) {
    url.searchParams.set(SHARE_QUERY_REPLAY, code);
  } else {
    const frag = new URLSearchParams();
    frag.set(SHARE_QUERY_REPLAY, code);
    url.hash = `#${frag.toString()}`;
  }
  return { ok: true, url: url.toString() };
}

/**
 * Builds a clean clickable deep-link URL (`?custom=RLC-...`) for a custom challenge code.
 */
export function buildCustomShareUrl(baseHref: string, customCode: string): BuildShareUrlResult {
  const code = normalizeCandidateToken(customCode, MAX_CUSTOM_SHARE_LINK_CODE_LEN);
  if (!code || !code.toUpperCase().startsWith('RLC-')) {
    return { ok: false, reason: '无效的奇局题面码' };
  }
  const url = prepareShareBaseUrl(baseHref);
  if (!url) {
    return { ok: false, reason: '当前页面地址不支持生成网页链接（请使用题面码）' };
  }
  url.searchParams.set(SHARE_QUERY_CUSTOM, code);
  return { ok: true, url: url.toString() };
}

function tryParseUrlFromText(trimmed: string): URL | null {
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed);
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith('?') || trimmed.startsWith('#')) {
    try {
      return new URL(`https://runeline.local/${trimmed}`);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Accepts either a raw replay JSON / `RL2-` / `RL1-` code OR a full share URL containing
 * `?replay=...` / `#replay=...`, returning the extracted payload ready for decoding.
 */
export function extractReplayShareInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  const parsedUrl = tryParseUrlFromText(trimmed);
  if (!parsedUrl) return trimmed;
  const target = parseShareDeepLink(parsedUrl.search, parsedUrl.hash);
  if (target && target.kind === 'replay') {
    return target.code;
  }
  return trimmed;
}

/**
 * Accepts either a raw `RLC-...` code OR a full share URL containing `?custom=...` / `#custom=...`,
 * returning the extracted `RLC-...` token ready for decoding.
 */
export function extractCustomCodeInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  const parsedUrl = tryParseUrlFromText(trimmed);
  if (!parsedUrl) return trimmed;
  const target = parseShareDeepLink(parsedUrl.search, parsedUrl.hash);
  if (target && target.kind === 'custom') {
    return target.code;
  }
  return trimmed;
}
