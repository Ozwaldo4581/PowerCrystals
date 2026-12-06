// Increment this for rules or compatibility changes that apply to both seats.
export const RULES_COMPATIBILITY_VERSION = 1;

const versions = new WeakMap();

async function versionFor(cardsById) {
  const canonical = JSON.stringify(cardsById, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  return `pc${RULES_COMPATIBILITY_VERSION}-${hex}`;
}

/** Compare the bundled definition content even if two builds emit fields in a different order. */
export function getCatalogVersion(cardsById) {
  let version = versions.get(cardsById);
  if (!version) {
    version = versionFor(cardsById);
    versions.set(cardsById, version);
  }
  return version;
}
