// Turns the text in song.js into notes.

const NOTE_STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const halfSteps = (letter, sign) => NOTE_STEPS[letter] + (sign === '#' ? 1 : sign === 'b' ? -1 : 0);

function readNote(word) {
    const m = /^([A-G])([#b]?)([1-7])$/.exec(word);
    return m ? 12 * (Number(m[3]) + 1) + halfSteps(m[1], m[2]) : null;
}

// Am, G, F#m, Am7, G7, Fmaj7. `notes` are half steps above the root.
function readChord(word) {
    const m = /^([A-G])([#b]?)(maj7|m7|m|7)?$/.exec(word);
    if (!m) return null;
    const third = (m[3] || '').startsWith('m') && m[3] !== 'maj7' ? 3 : 4;
    const top = m[3] === 'maj7' ? 11 : m[3] === 'm7' || m[3] === '7' ? 10 : 12;
    return { root: (halfSteps(m[1], m[2]) + 12) % 12, third, notes: [0, third, 7, top] };
}

export const isQuiet = name => name === 'chill' || name === 'drift';
const words = text => text.trim().split(/\s+/).filter(Boolean);
const hits = text => [...text.replace(/\s/g, '')].map(c => c === 'x');

/** Turns the text in song.js into notes. Anything it can't read is listed in `problems`. */
export function readSong(song) {
    const problems = [];
    function section(name, chordText, melodyText) {
        const chords = words(chordText).map(word => {
            const chord = readChord(word);
            if (!chord) problems.push(`${name}: can't read the chord "${word}"`);
            return chord || { root: 9, third: 3, notes: [0, 3, 7, 12] };
        });
        if (!chords.length) {
            problems.push(`${name}: needs at least one chord`);
            chords.push({ root: 9, third: 3, notes: [0, 3, 7, 12] });
        }
        const slots = words(melodyText);
        if (slots.length !== chords.length * 8) {
            problems.push(`${name}: ${chords.length} chords need ${chords.length * 8} melody slots, found ${slots.length}`);
        }
        const melody = []; // One entry per eighth note: { midi, length } or undefined
        let last = null;
        slots.forEach((word, i) => {
            if (word === '-') {
                if (last) last.length++;
                return;
            }
            last = null;
            if (word === '.') return;
            const midi = readNote(word);
            if (midi === null) problems.push(`${name}: can't read the note "${word}"`);
            else melody[i] = last = { midi, length: 1 };
        });
        return { chords, melody };
    }
    const parts = {
        a: section('Part A', song.chordsA, song.melodyA),
        b: section('Part B', song.chordsB, song.melodyB),
        chill: section('Chill', song.chillChords, song.chillMelody),
        drift: section('Drift', song.driftChords, song.driftMelody),
        rise: section('Rise', song.riseChords, song.riseMelody)
    };
    // The whole song laid out bar by bar
    const order = words(song.order.toLowerCase()).filter(name => {
        if (!parts[name]) problems.push(`Order: "${name}" isn't a part. Use chill, drift, rise, A or B`);
        return parts[name];
    });
    if (!order.length) {
        problems.push('Order: needs at least one part');
        order.push('a');
    }
    const bars = [];
    const starts = []; // The bar each part in the order begins on
    order.forEach((name, i) => {
        const before = order[(i || order.length) - 1];
        const count = parts[name].chords.length;
        starts.push(bars.length);
        for (let bar = 0; bar < count; bar++) {
            bars.push({ name, index: i, part: parts[name], bar, count, easeIn: isQuiet(before) && bar < 4 });
        }
    });
    return {
        bars,
        starts,
        order,
        boss: section('Boss', song.bossChords, song.bossMelody),
        kick: hits(song.kick),
        snare: hits(song.snare),
        hat: hits(song.hat),
        bossKick: hits(song.bossKick),
        bossSnare: hits(song.bossSnare),
        problems
    };
}
