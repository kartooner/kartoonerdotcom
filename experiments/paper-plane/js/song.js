// Paper Airplane's tune. Everything you'd want to change lives here.
// Easiest way to try changes by ear: open /experiments/paper-plane/music.html

export const SONG = {
    // ---------- Feel ----------
    tempo: 76,             // Beats per minute while flying
    bossTempo: 108,         // Beats per minute in a boss fight
    key: 0,                 // Moves the whole tune up or down, in half steps
    swing: 0,               // 0 is straight, 0.5 is bouncy
    brightness: 3800,       // Lower is softer and duller, higher is crisper
    echo: 0.4,             // 0 is dry, 0.6 is a big canyon
    space: 0.6,             // 0 is a small room, 1 is outer space

    // ---------- Mix (0 is silent, 1 is loud) ----------
    volume: 0.7,
    melodyVolume: 0.4,
    harmonyVolume: 0.18,
    arpVolume: 0.16,
    padVolume: 0.5,         // The long, slow chords
    bassVolume: 0.55,
    drumVolume: 0.28,
    melodyTone: 0.25,       // Shape of the boss melody: 0.5 is round, 0.25 is classic, 0.125 is thin
    hitVolume: 0.5,         // The ka-chhh when you hit something
    coinVolume: 0.5,        // The clink when you grab a coin
    windVolume: 0.5,        // The wsssssh through rings and wind tunnels

    chillVolume: 0.7,       // How loud the quiet stretches are, next to the rest
    fullVolume: 0.65,        // How loud A, B and the top of a rise are

    // ---------- The shape of the song ----------
    // A long, calm flight through space, with a couple of gentle swells.
    // Plays in this order, then loops. Use chill, drift, rise, A and B, as often as you like.
    // Chill and drift are the quiet, spacey parts. Rise is a slow build.
    order: `chill drift A chill rise B drift`,

    // ---------- How it builds, in miles ----------
    melodyStartsAt: 1,
    drumsStartAt: 2,
    harmonyStartsAt: 25,
    sparkleStartsAt: 75,

    // ---------- The notes ----------
    // One line is one bar, with eight slots. A note is a letter and an octave (E5, G#5).
    // "-" holds the last note. "." is a rest. Chords are one per bar.
    chordsA: `Am F C G Am F Dm G`,
    melodyA: `
        E5 -  -  A5 -  -  G5 E5
        F5 -  -  C5 -  -  .  C5
        E5 -  -  G5 -  -  E5 D5
        D5 -  -  B4 -  -  .  .
        E5 -  -  A5 -  -  B5 C6
        A5 -  -  F5 -  -  .  F5
        F5 -  A5 -  G5 -  F5 -
        G5 -  -  -  D5 -  B4 D5
    `,
    chordsB: `F G Am Am F G C E`,
    melodyB: `
        C6 -  A5 -  F5 -  A5 -
        B5 -  G5 -  D5 -  G5 -
        A5 -  -  -  E5 -  A5 B5
        C6 -  B5 -  A5 -  E5 -
        A5 -  -  C6 -  -  A5 F5
        B5 -  -  D6 -  -  B5 G5
        G5 -  E5 -  C5 -  E5 -
        E5 -  -  -  G#5 - B5 -
    `,
    chillChords: `Fmaj7 Fmaj7 Am7 Am7 Dm7 Dm7 G G`,
    chillMelody: `
        E5 -  -  -  -  -  C5 -
        -  -  -  -  .  .  .  .
        G5 -  -  -  -  -  E5 -
        -  -  -  -  .  .  .  .
        A5 -  -  -  -  -  F5 -
        -  -  -  -  .  .  C5 D5
        B4 -  -  -  -  -  D5 -
        -  -  -  -  -  -  .  .
    `,
    driftChords: `Am7 Am7 Fmaj7 Fmaj7 Cmaj7 Cmaj7 Em7 G`,
    driftMelody: `
        C6 -  -  -  -  -  B5 -
        -  -  -  -  .  .  G5 -
        A5 -  -  -  -  -  -  -
        -  -  .  .  E5 -  C5 -
        E5 -  -  -  -  -  G5 -
        -  -  -  -  .  .  .  .
        B5 -  -  -  G5 -  -  -
        D5 -  -  -  -  -  .  .
    `,
    riseChords: `F G Am C F G E E`,
    riseMelody: `
        A4 -  C5 -  A4 -  C5 -
        B4 -  D5 -  B4 -  D5 -
        C5 -  E5 -  C5 -  E5 -
        E5 -  G5 -  E5 -  G5 -
        F5 -  A5 -  F5 A5 C6 -
        G5 -  B5 -  G5 B5 D6 -
        E5 G#5 B5 E5 G#5 B5 E5 G#5
        B5 -  -  -  -  -  .  .
    `,
    bossChords: `Am Am F E`,
    bossMelody: `
        A4 A4 .  C5 .  A4 D#5 D5
        A4 A4 .  E5 .  D#5 D5 C5
        A4 A4 .  C5 .  F5 E5 C5
        B4 B4 .  G#4 . B4 E5 -
    `,

    // ---------- Drums: sixteen slots, x is a hit ----------
    // Flying has no drums, so it stays calm. Add an x to bring one in. Bosses have their own.
    kick: `.... .... .... ....`,
    snare: `.... .... .... ....`,
    hat: `.... .... .... ....`,
    bossKick: `x..x ..x. x..x ..x.`,
    bossSnare: `.... x... .... x.xx`
};
