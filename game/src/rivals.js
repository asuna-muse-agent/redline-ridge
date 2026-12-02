// The five named rivals of REDLINE RIDGE. Each one drives differently —
// late braking, drifting, blocking, metronome consistency, straight-line
// chaos — and each one has a colour, a number and a one-line reputation.
// The field rubber-bands gently so the race stays close all three laps.
export const RIVALS = [
  {
    id: 'voss',
    name: 'Ilsa "Switchback" Voss',
    short: 'Voss',
    number: 7,
    color: 0xff2e63,
    car: 'dart',
    style: 'braker',
    skill: 0.94,
    aggression: 0.55,
    line: 0.15,
    desc: 'Late braker. She will out-brake you into every hairpin — or try to.',
  },
  {
    id: 'marrow',
    name: 'Kito Marrow',
    short: 'Marrow',
    number: 21,
    color: 0xff9f1c,
    car: 'wasp',
    style: 'drifter',
    skill: 0.9,
    aggression: 0.7,
    line: -0.2,
    desc: 'Drift merchant. Slides through corners sideways and never lifts.',
  },
  {
    id: 'okafor',
    name: 'Bram Okafor',
    short: 'Okafor',
    number: 44,
    color: 0x2ec4b6,
    car: 'bulwark',
    style: 'blocker',
    skill: 0.88,
    aggression: 0.85,
    line: 0.05,
    desc: 'Defensive blocker. Get past him once and he spends a lap getting even.',
  },
  {
    id: 'lindqvist',
    name: 'Sana Lindqvist',
    short: 'Lindqvist',
    number: 12,
    color: 0xe0fbfc,
    car: 'comet',
    style: 'steady',
    skill: 0.92,
    aggression: 0.35,
    line: 0.0,
    desc: 'The metronome. Same line, same braking point, every lap. Beat her clean.',
  },
  {
    id: 'park',
    name: 'Juno Park',
    short: 'Park',
    number: 88,
    color: 0xf72585,
    car: 'ghost',
    style: 'wild',
    skill: 0.86,
    aggression: 0.95,
    line: 0.3,
    desc: 'Erratic and rapid on the straights. Unpredictable — and quick because of it.',
  },
];

export function rivalById(id) {
  return RIVALS.find((r) => r.id === id) || RIVALS[0];
}
