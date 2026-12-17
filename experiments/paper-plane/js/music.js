// Plays song.js, so there are no music files to load. To change the tune, edit song.js.
// song-reader.js turns its text into notes, and band.js plays them.
import { readSong } from './song-reader.js';
import { STEPS, makeBand } from './band.js';

const LOOK_AHEAD = 0.2; // Seconds scheduled early, so a slow frame never causes a skip

/** Live player: start, stop, muffle, and follow the flight. */
export function makeMusic(song) {
    let ctx = null;
    let band = null;
    let enabled = true;
    let state = 'stopped'; // 'playing', 'muffled' (checkpoint screen) or 'stopped'
    let miles = 0;
    let boss = false;
    let bossPlaying = false;
    let bar = 0;
    let step = 0;
    let nextTime = 0;
    let suspendTimer = 0;

    const wanted = () => enabled && state !== 'stopped' && !document.hidden;

    function schedule() {
        if (!ctx || ctx.state !== 'running' || !wanted()) return;
        if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05; // Fell behind: carry on from here
        while (nextTime < ctx.currentTime + LOOK_AHEAD) {
            // Boss music comes in on the next bar, so the change lands on the beat
            if (step === 0 && boss !== bossPlaying) {
                bossPlaying = boss;
                bar = 0;
            }
            nextTime += band.playStep(bar, step, nextTime, miles, bossPlaying);
            step++;
            if (step === STEPS) {
                step = 0;
                bar++;
            }
        }
    }

    function sync() {
        clearTimeout(suspendTimer);
        if (wanted()) {
            if (!ctx) {
                const Context = window.AudioContext || window.webkitAudioContext;
                if (!Context) return;
                ctx = new Context();
                band = makeBand(ctx, song);
                setInterval(schedule, 40);
            }
            band.setMuffled(state === 'muffled');
            band.fade.cancelScheduledValues(ctx.currentTime);
            band.fade.setTargetAtTime(1, ctx.currentTime, 0.03);
            if (ctx.state !== 'running') ctx.resume().then(schedule, () => {});
        } else if (ctx) {
            // Fade first, so it doesn't click, then let the sound hardware rest
            band.fade.cancelScheduledValues(ctx.currentTime);
            band.fade.setTargetAtTime(0, ctx.currentTime, 0.02);
            suspendTimer = setTimeout(() => ctx.suspend().catch(() => {}), 120);
        }
    }

    document.addEventListener('visibilitychange', sync);

    return {
        /** 'playing', 'muffled' or 'stopped'. Call from a tap the first time: browsers insist. */
        setState(next) {
            state = next;
            sync();
        },
        setEnabled(on) {
            enabled = on;
            sync();
        },
        /** Back to the first bar, for a new run */
        restart() {
            bar = step = 0;
            miles = 0;
            boss = bossPlaying = false;
        },
        /** Skip to a part of the song order: 0 is the first. For the tweak page. */
        jumpTo(index) {
            bar = band ? band.score.starts[index] || 0 : 0;
            step = 0;
        },
        /** Play 'hit', 'coin', 'ring' or 'wind'. Stays quiet when sound is off. */
        effect(name) {
            if (ctx && ctx.state === 'running' && wanted()) band.effects[name]();
        },
        /** Where the flight is. The band adds parts as the miles go up. */
        fly(milesNow, inBossFight) {
            miles = milesNow;
            boss = inBossFight;
        },
        refresh: () => band ? band.refresh() : readSong(song).problems,
        get position() {
            const now = band && band.score.bars[bar % band.score.bars.length];
            return { bar, step, boss: bossPlaying, part: now ? now.index : 0, sound: ctx ? ctx.state : 'none' };
        }
    };
}
