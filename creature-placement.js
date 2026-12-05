export function creatureTerrainReason(definition, element) {
  return definition.forbiddenTerrains.includes(element) ? `${definition.name} cannot occupy ${element} terrain.` : null;
}

/** Test the placement endpoint independently of the path and movement source. */
export function isLegalVacantCreatureTerritory(tile, definition) {
  return Boolean(tile && tile.owner === null && !tile.creature && definition?.kind === 'creature' &&
    !creatureTerrainReason(definition, tile.element));
}
