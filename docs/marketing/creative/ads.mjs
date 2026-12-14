// Ad definitions per creative set. Copy is the source of truth for both the
// image text (imageHeadline, badge) and the Meta ad fields (see content/02-term1-ad-set-1.md).
// bg: campaign background from packages/brands/slaag.json › marketing.backgrounds.
// mock: the product card shown beside the phone when there is no photo (see build.mjs › mocks).
// photo: licensed cut-out in ./photos (per-format overrides: cx, h, maxW, drop); quote: optional translucent quote box.
// No price in warm-up and base ads (campaign decision 25); no Snippie in ads (decision 14).
export const sets = {
  'term1-set1': [
    { id: 'a1-terug-skool', bg: 'orange', mock: 'testCard', photo: { file: 'girl-denim-jump' },
      headline: 'Nuwe kwartaal. Kalmer toetse.',
      imageHeadline: 'Nuwe kwartaal.<br>Kalmer toetse.', keepBreaks: true,
      badge: 'Toetsgereed uit jul eie handboek.' },
    { id: 'a5-geen-tyd', bg: 'teal', mock: 'notification', photo: { file: 'girl-pink-cheer' },
      headline: 'Geen tyd om elke aand vrae te vra nie?',
      imageHeadline: 'Geen tyd om elke aand<br>vrae te vra nie?',
      badge: 'Slaag vra die vrae. Jy sien die uitslag.' },
    { id: 'a6-ek-het-geleer', bg: 'lime', mock: 'readiness', photo: { file: 'two-girls-piggyback', '1x1': { cx: 740, maxW: 600 }, '9x16': { maxW: 860 } }, quote: '“Ek het geleer, Ma!”',
      headline: '“Ek het geleer, Ma.” Maar weet jy regtig?',
      imageHeadline: 'Maar weet jy regtig?',
      badge: 'Sien met een kyk of julle op koers is.' },
    { id: 'a7-nie-eksaminator', bg: 'magenta', mock: 'feedback', photo: { file: 'girl-arm-up' },
      headline: 'Wees weer net Ma, nie die eksaminator nie.',
      imageHeadline: 'Wees weer net Ma,<br>nie die eksaminator nie.',
      badge: 'Slaag merk. Jy moedig aan.' },
  ],
};
