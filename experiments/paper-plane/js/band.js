// The instruments and the game sounds, made with the browser's own sound.
import { readSong, isQuiet } from './song-reader.js';

export const STEPS = 16; // Sixteenth notes in a bar
const ARP = [0, 1, 2, 3, 2, 1, 2, 1];
const toHz = midi => 440 * 2 ** ((midi - 69) / 12);

/** The instruments. Works with a live or an offline audio context. */
export function makeBand(ctx, song) {
    let score = readSong(song);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    const fade = ctx.createGain();
    const headroom = ctx.createGain(); // The limiter boosts everything, so bring it back down
    headroom.gain.value = 0.55;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    const volume = ctx.createGain();
    const echoIn = ctx.createGain();
    const echo = ctx.createDelay(1);
    const echoBack = ctx.createGain();
    echoBack.gain.value = 0.35;

    // The big open space: a few seconds of fading hiss that every note rings out through
    const space = ctx.createGain();
    const room = ctx.createConvolver();
    const ring = ctx.createBuffer(2, ctx.sampleRate * 3.5, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
        const data = ring.getChannelData(side);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    room.buffer = ring;
    const roomLevel = ctx.createGain();
    space.connect(room).connect(roomLevel).connect(volume);
    space.connect(echoIn);
    volume.connect(tone).connect(limiter).connect(headroom).connect(fade).connect(ctx.destination);
    echoIn.connect(echo).connect(volume);
    echo.connect(echoBack).connect(echo);

    const noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // Crunchy game console static: each random value is held for a moment
    const crunch = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const grains = crunch.getChannelData(0);
    const hold = Math.round(ctx.sampleRate / 9000);
    for (let i = 0; i < grains.length; i++) grains[i] = i % hold ? grains[i - 1] : Math.random() < 0.5 ? -1 : 1;

    let muffled = false;
    let openness = 1; // Chill parts are softer, and the rise slowly opens up
    let leadWave;
    let arpWave;

    // The buzzy square-ish wave old game consoles made. `duty` is how wide each pulse is.
    function pulse(duty) {
        const count = 32;
        const real = new Float32Array(count);
        for (let n = 1; n < count; n++) real[n] = 2 / (n * Math.PI) * Math.sin(n * Math.PI * duty);
        return ctx.createPeriodicWave(real, new Float32Array(count));
    }

    function applyTone(when = ctx.currentTime) {
        tone.frequency.setTargetAtTime(muffled ? 600 : song.brightness * openness, when, 0.08);
    }

    /** Call after changing anything in `song`. */
    function refresh() {
        score = readSong(song);
        volume.gain.setTargetAtTime(song.volume, ctx.currentTime, 0.02);
        echoIn.gain.setTargetAtTime(song.echo, ctx.currentTime, 0.02);
        roomLevel.gain.setTargetAtTime(song.space, ctx.currentTime, 0.05);
        echo.delayTime.setTargetAtTime(60 / song.tempo * 0.75, ctx.currentTime, 0.05);
        leadWave = pulse(song.melodyTone);
        arpWave = pulse(0.5);
        applyTone();
        return score.problems;
    }

    function note(midi, time, length, level, wave, send, swell = 0.005) {
        if (level <= 0) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (wave) osc.setPeriodicWave(wave);
        else osc.type = 'triangle';
        osc.frequency.value = toHz(midi + song.key);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(level, time + swell);
        gain.gain.linearRampToValueAtTime(level * 0.6, time + Math.max(swell + 0.005, length * 0.8));
        gain.gain.linearRampToValueAtTime(0, time + length);
        osc.connect(gain).connect(volume);
        if (send) gain.connect(send);
        osc.start(time);
        osc.stop(time + length + 0.01);
    }

    // A soft chord that swells in and drifts. Two slightly off voices make it shimmer.
    // A chord that repeats for several bars is held as one long swell.
    function pad(part, bar, time, barLength, level) {
        const chord = part.chords[bar];
        const same = other => other && other.root === chord.root && other.notes.join() === chord.notes.join();
        if (level <= 0 || same(part.chords[bar - 1])) return;
        let bars = 1;
        while (same(part.chords[bar + bars])) bars++;
        const length = bars * barLength;
        for (const step of chord.notes) {
            for (const drift of [-6, 6]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.value = toHz(48 + chord.root + step + song.key);
                osc.detune.value = drift;
                gain.gain.setValueAtTime(0, time);
                gain.gain.linearRampToValueAtTime(level * 0.28, time + length * 0.45);
                gain.gain.linearRampToValueAtTime(0, time + length + barLength * 0.6); // Melts into the next chord
                osc.connect(gain).connect(volume);
                gain.connect(space);
                osc.start(time);
                osc.stop(time + length + barLength * 0.6 + 0.01);
            }
        }
    }

    function kick(time, level) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(160, time);
        osc.frequency.exponentialRampToValueAtTime(45, time + 0.1);
        gain.gain.setValueAtTime(level * song.drumVolume, time);
        gain.gain.linearRampToValueAtTime(0, time + 0.14);
        osc.connect(gain).connect(volume);
        osc.start(time);
        osc.stop(time + 0.15);
    }

    function hiss(time, length, level, cutoff) {
        const source = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        source.buffer = noise;
        filter.type = 'highpass';
        filter.frequency.value = cutoff;
        gain.gain.setValueAtTime(level * song.drumVolume, time);
        gain.gain.linearRampToValueAtTime(0, time + length);
        source.connect(filter).connect(gain).connect(volume);
        source.start(time, Math.random() * 0.2, length + 0.01);
    }

    // Game sounds share one gentle filter, so they sit inside the music and never bite
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 5000;
    soften.connect(limiter);

    /** Ka-chhh. A quick falling blip, then a burst of static that steps down and fades. */
    function hit(time = ctx.currentTime) {
        const level = song.hitVolume;
        if (level <= 0) return;

        const ka = ctx.createOscillator();
        const kaGain = ctx.createGain();
        ka.type = 'triangle';
        [330, 220, 110].forEach((hz, i) => ka.frequency.setValueAtTime(hz, time + i * 0.018));
        kaGain.gain.setValueAtTime(0, time);
        kaGain.gain.linearRampToValueAtTime(level * 0.7, time + 0.006);
        kaGain.gain.linearRampToValueAtTime(0, time + 0.06);
        ka.connect(kaGain).connect(soften);
        ka.start(time);
        ka.stop(time + 0.06);

        const chhh = ctx.createBufferSource();
        const chhhGain = ctx.createGain();
        const start = time + 0.06;
        const steps = 12; // Old consoles turned sound down in steps, not smoothly
        chhh.buffer = crunch;
        for (let i = 0; i < steps; i++) {
            chhhGain.gain.setTargetAtTime(level * 0.55 * (1 - i / steps) ** 2, start + i * 0.035, 0.008);
            chhh.playbackRate.setValueAtTime(1 - 0.6 * i / steps, start + i * 0.035);
        }
        // Closes as it fades: a crumble, not a blast
        const dull = ctx.createBiquadFilter();
        dull.type = 'lowpass';
        dull.frequency.setValueAtTime(2600, start);
        dull.frequency.exponentialRampToValueAtTime(500, start + steps * 0.035);
        chhhGain.gain.setValueAtTime(0, time);
        chhh.connect(dull).connect(chhhGain).connect(soften);
        chhh.start(start, Math.random() * 0.4, steps * 0.035 + 0.05);
    }

    /** A small metal clink. Metal rings in clashing, uneven overtones, which is what
        keeps it from sounding like a game console "ding". One strike, never two notes. */
    function coin(time = ctx.currentTime) {
        const base = 2300 * (0.95 + Math.random() * 0.1); // No two coins land quite the same
        [[1, 0.14, 0.3], [2.76, 0.06, 0.14]].forEach(([ratio, loud, length]) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = base * ratio;
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(loud * song.coinVolume * 2, time + 0.003);
            gain.gain.setTargetAtTime(0, time + 0.003, length / 5);
            osc.connect(gain).connect(soften);
            osc.start(time);
            osc.stop(time + length);
        });
    }

    /** Wsssssh. Air that rushes up and falls away. Wind tunnels get a longer one than rings. */
    function wind(time = ctx.currentTime, length = 0.7) {
        const source = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const peak = time + length * 0.3;
        source.buffer = noise;
        source.loop = true;
        filter.type = 'bandpass';
        filter.Q.value = 0.8;
        filter.frequency.setValueAtTime(500, time);
        filter.frequency.exponentialRampToValueAtTime(2400, peak);
        filter.frequency.exponentialRampToValueAtTime(700, time + length);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(song.windVolume * 0.8, peak);
        gain.gain.setTargetAtTime(0, peak, length * 0.18);
        source.connect(filter).connect(gain).connect(soften);
        source.start(time, Math.random() * 0.4);
        source.stop(time + length + 0.1);
    }

    const effects = {
        hit: time => hit(time),
        coin: time => coin(time),
        ring: time => wind(time, 0.7),
        wind: time => wind(time, 1.2)
    };

    // The closest note in the chord that sits a comfortable distance under the melody
    function harmonyFor(midi, chord) {
        for (let under = 3; under <= 9; under++) {
            const gap = (((midi - under - chord.root) % 12) + 12) % 12;
            if (gap === 0 || gap === chord.third || gap === 7) return midi - under;
        }
        return midi - 12;
    }

    // The quiet, spacey part: long chords, one deep note a bar, and a few notes drifting in the echo
    function playChill(here, step, time, sixteenth) {
        const { part, bar } = here;
        const chord = part.chords[bar];
        const level = song.chillVolume;
        if (step === 0) {
            pad(part, bar, time, sixteenth * STEPS, song.padVolume * level);
            note(36 + chord.root, time, sixteenth * 14, song.bassVolume * 0.6 * level, null, null, 0.4);
        }
        if (step % 8 === 4) { // A few faint stars
            note(69 + ((chord.root + 3) % 12) + chord.notes[ARP[(step >> 3) + (bar % 4) * 2]], time, sixteenth * 2, song.arpVolume * 0.5 * level, arpWave, space);
        }
        const tune = step % 2 === 0 && part.melody[bar * 8 + step / 2];
        if (tune) note(tune.midi, time, tune.length * 2 * sixteenth, song.melodyVolume * 0.75 * level, null, space, 0.25);
    }

    /** Plays one sixteenth note. Returns how long it lasts, in seconds. */
    function playStep(songBar, step, time, miles, boss) {
        const here = boss
            ? { name: 'boss', part: score.boss, bar: songBar % score.boss.chords.length }
            : score.bars[songBar % score.bars.length];
        const { part, bar } = here;
        const rising = here.name === 'rise';
        const progress = rising ? (bar + step / STEPS) / here.count : 1; // 0 to 1 through the build
        const chord = part.chords[bar];
        const sixteenth = 60 / (boss ? song.bossTempo : song.tempo) / 4;
        const at = time + (step % 4 === 2 ? song.swing * sixteenth : 0);

        if (step === 0) {
            openness = isQuiet(here.name) ? 0.4 : rising ? 0.3 + 0.7 * progress : 1;
            applyTone(at);
        }
        if (isQuiet(here.name)) {
            playChill(here, step, at, sixteenth);
            return sixteenth;
        }

        // Everything swells in and out of the quiet, so nothing jumps at you
        const full = boss ? Math.min(1, song.fullVolume * 1.4) : song.fullVolume;
        const quiet = full * 0.5;
        const level = rising ? quiet + (full - quiet) * progress
            : here.easeIn ? quiet + (full - quiet) * (bar * STEPS + step) / (4 * STEPS) : full;

        if (boss) {
            // Low and steady, so a fight still has some push
            if (step % 2 === 0) note(36 + chord.root, at, sixteenth * 1.7, song.bassVolume * level, null);
        } else {
            if (step === 0) pad(part, bar, at, sixteenth * STEPS, song.padVolume * level);
            if (step % 8 === 0) note(36 + chord.root, at, sixteenth * 7, song.bassVolume * level, null, null, 0.1);
        }
        // Fast notes drift along at half speed until there's a build or a fight
        if (boss || here.name === 'b' || (rising && progress >= 0.5)) {
            note(57 + ((chord.root + 3) % 12) + chord.notes[ARP[step % 8]], at, sixteenth * 0.9, song.arpVolume * 0.8 * level, arpWave, echoIn);
        } else if (step % 2 === 0) {
            note(57 + ((chord.root + 3) % 12) + chord.notes[ARP[step / 2]], at, sixteenth * 1.8, song.arpVolume * level, arpWave, echoIn);
        }

        const tune = step % 2 === 0 && (boss || miles >= song.melodyStartsAt) && part.melody[bar * 8 + step / 2];
        if (tune) {
            const length = tune.length * 2 * sixteenth * 0.92;
            note(tune.midi, at, length, song.melodyVolume * level, boss ? leadWave : null, boss ? echoIn : space, boss ? 0.005 : 0.08);
            if (boss || miles >= song.harmonyStartsAt) {
                note(harmonyFor(tune.midi, chord), at, length, song.harmonyVolume * level, arpWave);
            }
        }
        if (!boss && miles >= song.sparkleStartsAt && step % 4 === 2) {
            note(81 + ((chord.root + 3) % 12) + chord.notes[ARP[(step / 2 + bar) % 8]], at, sixteenth, song.arpVolume * 0.6 * level, leadWave, echoIn);
        }

        if (rising) {
            // A soft heartbeat joins halfway up
            if (progress >= 0.5 && step % 8 === 0) kick(at, level);
        } else if (boss || (miles >= song.drumsStartAt && !(here.easeIn && bar < 2))) {
            if ((boss ? score.bossKick : score.kick)[step]) kick(at, level);
            if ((boss ? score.bossSnare : score.snare)[step]) hiss(at, 0.13, 0.5 * level, 1200);
        }
        if (score.hat[step]) hiss(at, 0.035, (step % 4 === 2 ? 0.25 : 0.14) * level, 7000);
        return sixteenth;
    }

    refresh();
    return {
        refresh,
        playStep,
        effects,
        get score() { return score; },
        fade: fade.gain,
        setMuffled(on) {
            muffled = on;
            applyTone();
        }
    };
}
