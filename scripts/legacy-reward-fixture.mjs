// Historical saved data used by the incremental catalogue and match fixtures.
export function legacyRewardProfile(profile, matchId, cardId) {
  return {
    ...profile,
    collection: { ...profile.collection, [cardId]: (profile.collection[cardId] ?? 0) + 9 },
    matchRewards: { ...profile.matchRewards,
      [matchId]: { matchId, completedAt: '2025-01-01T00:00:00.000Z', reward: { type: 'victory', cards: Array(9).fill(cardId) } } },
  };
}

export function versionOneFixture(profile) {
  const { profileId, revision, crystalShards, packs, economyTransactions, ...legacy } = profile;
  return { ...legacy, version: 1 };
}
