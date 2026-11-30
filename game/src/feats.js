// The Tidekeeper's feats: four optional side-goals that sit beside the twelve sunstones and the
// beacon. None of them is needed to win — each one is a small, deliberate way of living with the
// tide, tracked in the HUD as it happens and counted again on the beacon's win screen.

export const FEATS = [
  {
    id: 'wrack',
    name: 'Gather weirstone wrack',
    short: 'WRACK',
    hint: 'Mine the weirstone the ebb strands on the shore.',
  },
  {
    id: 'span',
    name: 'Cross the Saltspan at high water',
    short: 'SPAN',
    hint: 'Walk the old crossing from one bank to the other while the sea is over it.',
  },
  {
    id: 'weir',
    name: "Set weirstone below the salt line",
    short: 'WEIR',
    hint: 'Place weirstone in the tide\u2019s reach, where only it can hold.',
  },
  {
    id: 'king',
    name: 'Ride out a king tide',
    short: 'KING',
    hint: 'Keep your head above the fourth flood when it stands over the salt line.',
  },
];

/** A fresh, empty feat record: every feat starts undone on a new island. */
export function freshFeats() {
  const feats = {};
  for (const feat of FEATS) feats[feat.id] = false;
  return feats;
}

/** How many of the four feats are done, for the HUD and the win screen. */
export function featCount(feats) {
  let n = 0;
  for (const feat of FEATS) if (feats?.[feat.id]) n += 1;
  return n;
}
