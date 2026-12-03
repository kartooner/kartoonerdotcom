// The rules and the physics, with no drawing in here. The aim guide clones this whole sim and
// plays the shot ahead, so the dotted line always matches what the real shot will do.

import { SHAPES, SHAPE_VARIANTS, zoneSpec, STYLES, MIN_PICKUP_GAP, propGap, pickRecipe, MUSHROOM_FROM } from './zones.js';
(globalThis.boopBuilds = globalThis.boopBuilds || []).push('1.6-90');   // build stamp: game.js checks every file matches
export { zoneSpec };

export const W = 9;                 // field width in cells
export const H = 16;                // field height in cells (y runs 0 → -H)
// The launcher sits along the top, and the player can slide it anywhere between the walls.
// A run starts in the top-right corner, a touch below the top edge.
export const LAUNCHER = { x: W - 0.62, y: -0.7 };
export const LAUNCH_EDGE = 0.62;    // how close to a side wall it can go (the corner spot)
export const clampLaunch = (x) => Math.min(W - LAUNCH_EDGE, Math.max(LAUNCH_EDGE, x));
// How far the aim can turn each way from x. Next to a wall a flat shot would just hit the
// wall, so that side stops at about 40° below flat; with room, it goes nearly flat.
export function aimRange(x) {
    const lim = (gap) => gap <= 1.4 ? 0.7 : gap >= 2.6 ? 0.12 : 0.7 - (gap - 1.4) / 1.2 * 0.58;
    return { min: -Math.PI + lim(x), max: -lim(W - x) };
}
export const DT = 1 / 120;
export const BALL_R = 0.17;
export const BALL_SPEED = 18;      // balls always travel at this speed (jelly aside)
export const START_SUPPLY = 22;
export const START_VOLLEY = 1;      // one ball per shot, so every bounce can be followed
// Relaxed mode (s.relaxed): shots never run out, numbers are smaller, no par, and zones leave
// out grey blocks, vines, seesaws, crooked blocks, gold blocks and +1 rings.
export const RELAXED_HP = 0.6;
// Shots for clearing a zone: generous early, leaner deeper (the deep end gets tighter through
// scarcer shots, not longer zones).
export const zoneBonus = (d) => (d <= 10 ? 5 : d <= 15 ? 3 : d <= 25 ? 2 : 1);
const REFUND_MIN_HP = 13;           // popping a block that started this high gives a ball back

// Balls fly fast and nearly straight: world gravity is light, just a gentle sag.
// Blocks keep a solid, heavy fall through their own gravity scale.
const GRAVITY = -5;
const BLOCK_FALL = 3;               // loose blocks fall as if gravity were -15
const SHOT_GAP = 8;                 // steps between balls in a volley
const HIT_COOLDOWN = 10;            // steps before the same pair can hit again
const MIN_IMPACT = 3;               // a hit only counts if the bounce really changed the ball's speed
// A hit knocks the block a little (it shifts and springs back), pushed through its centre.
// Part of the physics, so the guide stays exact.
const KNOCK = 0.04;                 // block speed per unit of impact
const KNOCK_MAX = 0.75;
const BOXED_RADIUS = 0.7;           // a ball that stays this close to one spot...
const BOXED_STEPS = 150;            // ...for this long (1.25s) without scoring is stuck, and gets kicked free
// The launcher earns an extra ball per shot at these zones. A shot still costs 1 ball.
export const MULTISHOT_AT = { 6: 2, 11: 3, 16: 4 };
// How much block numbers are scaled up with depth: gently through the early zones, full size
// around depth 11.
const hpScale = (d) => Math.min(5.5, 1.6 + 0.4 * (d - 1));
// Par: a target number of shots for each zone. Clear it under par and the shots you saved come
// back (up to PAR_BONUS_MAX). PAR_TABLE is how much an average player's shot takes off at each
// depth (measured with bots), set so a good zone beats par about a third of the time.
const PAR_TABLE = [[1, 30], [5, 36], [8, 62], [12, 52], [16, 39], [22, 33], [30, 42], [40, 50]];
const parHpPerShot = (d) => {
    const i = PAR_TABLE.findIndex(([at]) => at > d);
    if (i === -1) return PAR_TABLE[PAR_TABLE.length - 1][1];
    if (i === 0) return PAR_TABLE[0][1];
    const [d0, v0] = PAR_TABLE[i - 1], [d1, v1] = PAR_TABLE[i];
    return (v0 + (v1 - v0) * (d - d0) / (d1 - d0)) * 1.02;      // par is a target, not a given: beaten about a third of the time
};
// Laps: at 81 the difficulty eases back to about depth 30's and builds up again to depth 80's
// by 160, and so on. The bonus stages start over each lap. Only how hard a zone is follows the
// lap; the depth shown, the best depth and the launcher's upgrades follow the real depth.
export const LAP = 80;
const LAP_EASE = 30;                 // where each new lap starts: about depth 30's difficulty
export const lapDepth = (d) => (d <= LAP ? d : Math.floor(LAP_EASE + ((d - LAP - 1) % LAP) * (LAP - LAP_EASE) / (LAP - 1)));
// Deeper zones are trimmed so they take a handful of good shots, not twenty; past 25 they grow
// again, a little each zone.
const zoneTrim = (d) => (d <= 10 ? 1 : d <= 15 ? 0.88 : d <= 25 ? 0.69 : Math.min(0.88, 0.69 + (d - 25) * 0.025));
const PAR_BONUS_MAX = 5;
const MIN_SMASH_SPEED = 2.5;        // blocks only hurt each other when they really land
const STUCK_SPEED = 1.2;
const STUCK_STEPS = 60;
// The board is closed on every side, so a ball keeps going as long as it keeps hitting
// blocks. If it's only been hitting walls, props or grey blocks for a while, it's stuck in
// a loop and fades out.
const RETIRE_IDLE = 480;            // 4s without hitting a block
// A ball that's been going a while hits harder, so a long trap chews through blocks
// instead of dragging on: +1 damage per 6s alive, up to 4 per hit.
const POWER_EVERY = 720;
// How much bigger numbers get with each multishot upgrade. Less than the extra balls
// add, so an upgrade feels like a step up instead of just keeping pace.
const multishotGrowth = (volley) => 1 + (volley - 1) * 0.35;
// Last stretch: once a zone is down to its last few breakable blocks, every hit
// counts double, so the end of a zone doesn't drag.
const STRETCH_BLOCKS = 3;
// Catch-up: a zone that's clearly a wall (a full par used and under 40% done, or half as much
// again and under 70% done) also gets hits ×2 from then on, so a bad layout is slow, not hopeless.
const WALL_DONE = [[1, 0.4], [1.5, 0.7]];
const GREY_PIECES = 4;                // grey pieces in a zone at most
const ballPower = (ball) => Math.min(4, 1 + Math.floor((ball?.age ?? 0) / POWER_EVERY));
// After 6 seconds that allowance shrinks (to 1.5s by about 14s), so a busy trap keeps going
// but a ball that only now and then finds a block winds down. Keeps turns short.
const idleLimit = (ball) => ball.age < 720 ? RETIRE_IDLE : Math.max(180, RETIRE_IDLE - (ball.age - 720) * 0.3);
// How far a ball is through its fade timer, 0 (just hit a block) to 1 (about to fade).
// The renderer greys the ball by this, so the timer can be seen.
export const ballFuse = (ball) => Math.min(1, ball.idle / idleLimit(ball));
// However busy, a ball winds down after 40s: past that, hits stop resetting its fuse, so it greys
// and fades in a second or two. Keeps a ball rattling in a pocket from dragging a turn out.
const BALL_LIFE = 40 * 120;
const GRACE_RANGE = 5;              // ...unless it's heading at a block within this many cells
const GRACE_MAX = 180;              // grace lasts at most 1.5s before the ball fades anyway
const TURN_CAP = 120 * 120;         // safety net only; every hit wears a block down, so turns end long before this
const BLOCK_DENSITY = 1.5;
// Pinned (nailed) blocks are heavier, so a ball nudges them less: a firm bump that
// springs back. Resting blocks keep the lighter density and move freely.
const PINNED_DENSITY = 3;
// Nails. Every fixed block has two, in opposite corners, and a hit close to one wears it
// down. They top out at 10 hits, so knocking nails out stays a real option on big blocks.
// Lose one and the block swings from the other; lose both and it falls. Single squares'
// nails never come out (hp -1).
const NAIL_INSET = 0.17;
const NAIL_REACH = 0.34;             // how close (cells, from the ball's edge) a hit must land
const nailHpFor = (hp) => Math.min(10, Math.max(2, Math.round(1.5 + Math.sqrt(hp) * 0.75)));   // 4 → 3, 14 → 4, 50 → 7, 100+ → 9-10
const GREY_STILL = 0.6, GREY_FALL_MIN = 48, GREY_CALM = 30, GREY_MAX = 360;   // a loose grey block crumbles once settled (0.25s still, after 0.4s), or after 3s
const NAIL_GREY_HP = 6;               // grey blocks have no number: their nails take this many hits
const HANG_K = 420, HANG_C = 7;      // the one-nail hinge: stiff enough to hold the block's weight
const PINNED_KNOCK = 0.5;            // pinned blocks get half the knock of a resting one
const ZONE_TOP_ROW = 4;
const ZONE_ROWS = 10;               // rows 4–13; rows 14–15 stay open so balls can leave
const PRESETTLE_STEPS = 720;        // a new zone is run until still before you see it

// Springs that hold pinned blocks near their spot. Per unit of mass, so heavy
// and light blocks wobble at the same rate. Worn-down blocks get weaker springs.
const SPRING_K = 190, SPRING_C = 9.5;
const TWIST_K = 130, TWIST_C = 7;
// Mushroom stems: a springy hinge (stiffness, damping), light enough to wobble when hit.
const MUSH_K = 360, MUSH_C = 6, MUSH_DENSITY = 1.2;
const MUSH_FALL_MAX = 300;          // a fallen mushroom fades out after at most 2.5s
// Bombs (from depth 15) sit in gaps between blocks. Two hits light the fuse, then it bursts
// and takes a chunk off everything in reach (it snaps vines and lights other bombs too).
const BOMB_FROM = 15;
const BOMB_CHANCE = 0.33;           // after depth 15, the share of zones with a bomb
const BOMB_HITS = 2;                // hits it takes to light the fuse
const BOMB_R = 0.36;                // its radius, in cells
const BOMB_FUSE = 60;               // steps from lit to burst (0.5s)
const BOMB_CHAIN = 18;              // a bomb lit by another's burst goes off this many steps later
const BOMB_REACH = 1.9;             // cells from the bomb's centre to a neighbour's nearest cell centre
const BOMB_JOLT = 0.6;              // a nailed block's jolt: a bump that springs back
const BOMB_SHARE = 0.5;             // a neighbour loses this share of its starting number...
const BOMB_KNOCK = 4.5;             // ...and anything loose gets shoved away this hard
// Vines (from depth 9): chains hanging under a block or strung across a gap. Snap a link and
// whatever it held drops.
const VINE_FROM = 9;
// Gold blocks (from depth 12): pop one and the next stage is a bonus: three free shots, no
// depth. Rings, piñata and chain reaction take turns. What it pays is capped; clearing it all adds one.
const GOLD_FROM = 12, GOLD_CHANCE = 0.15;
const BONUS_SHOTS = 3, BONUS_CAP = 5, BONUS_CLEAR = 1;
const BONUS_KINDS = ['rings', 'pinata', 'chain'];
const num = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][n] ?? String(n);
const BONUS_NOTES = {
    rings: 'Where are we? A bonus stage. You get three free shots, one ball each. Fly through as many +1 rings as you can.',
    // The surprise stages say how many tries this visit gives (see STAGES).
    pachinko: (n) => `Ooh, a bonus stage. You get ${num(n)} drops of five balls each. The pockets at the bottom give you shots.`,
    tower: (n) => `A bonus stage. See the towers? Knock them over with ${num(n)} shots. Every block that falls is +1.`,
    golf: (n) => `Is that mini golf? You get ${num(n)} tries. Land on the green and roll it in by the flag. Miss, and splash. Your first try is worth +8, then +6, then +4.`,
    hoops: (n) => `Hoops? A bonus stage with baskets everywhere. You get ${num(n)} shots. Bounce them off the grey blocks. Every basket is +2.`,
    pinata: 'A bonus stage. See all the little blocks? You get three free shots, one ball each. Every five you pop is +1.',
    chain: 'A bonus stage full of bombs. You get three free shots, one ball each. Set them off, and every four pops is +1.',
};
// Surprise stages: little bonus games for deep runs, at set depths and then every few zones
// at random. They're kept out of What's new and How to play on purpose, and out of Relaxed
// mode. A `ball` config means slow, floaty balls, so shots fly in arcs.
const SPECIAL_AT = { 25: 'pachinko', 30: 'tower', 35: 'golf', 40: 'hoops' };
const SPECIAL_RANDOM_FROM = 45, SPECIAL_EVERY = 5;      // then a random one every 5 zones, never twice running
const SPECIALS = ['tower', 'golf', 'pachinko', 'hoops'];
// Tries: plenty the first visit, one fewer each time it comes back, down to `fewest`.
const STAGES = {
    tower: { shots: 4, fewest: 2, cap: 10 },
    golf: { shots: 4, fewest: 2, cap: 8, ball: { speed: 6.5, gravity: 1.0, rest: 0.35, settle: true } },
    pachinko: { shots: 4, fewest: 2, cap: 15, balls: 5, ball: { speed: 4, gravity: 2.2, rest: 0.45, spread: 0.5 } },
    hoops: { shots: 6, fewest: 3, cap: 10, ball: { speed: 6, gravity: 0.9, rest: 0.6, settle: true, life: 8 } },
};
// For the game: is this a surprise stage, and does it fly slow arcing shots (the guide shows the whole arc)?
export const isStage = (kind) => !!STAGES[kind];
export const arcShots = (kind) => !!STAGES[kind]?.ball;
const TOWER_KNOCK = 5;                 // a ball shoves a tower block harder, at the point it hits, so it tips
const TOWER_HP = [2, 4, 6, 9, 14, 24, 39];   // just for their colours: tower blocks have no number and don't break
const GOLF_PAYS = [8, 6, 4], GOLF_TRY = 1;
// The golf hill: how far its feet run each way, its height, how wide its bell is, and the half-width of the level spot on top.
const GOLF_BASE = 3.8, GOLF_HILL_H = 2.3, GOLF_SPREAD = 1.5, GOLF_FLAT = 0.5;
const GOLF_BOWL_D = 0.5, GOLF_WATER_H = 1.0;                         // the hole's depth; the water's depth
const GOLF_HOLE = 0.26;                // half the hole's width: a ball fits, rolling too fast it skips over
const FLOAT_STEPS = 150;               // a ball in the water floats this long (1.25s) before it fades
const HOOP_HALF = 0.55;                 // a basket's half-width
// Pachinko: a board of nails and pockets along the bottom; each pocket pays what's on it.
const PACHINKO_POCKETS = [0, 1, 0, 0, 2, 0, 0, 1, 0];   // one per column, left to right (the edges, where the walls steer balls, pay nothing)
const PEG_R = 0.09;
const BUMPER_R = 0.24;              // pachinko bumpers: bigger, and springy
// Seesaws (from depth 13): a bar on one nail in the middle. Hit an end and it rocks, and
// anything sitting on it slides off. Knock the nail out and it drops like any block.
const SEESAW_FROM = 13;
const SEESAW_CHANCE = 0.45;           // after that, the share of zones with one
const SEESAW_K = 14, SEESAW_C = 4;  // a weak pull back to level: it rocks a few times, then rests
const SEESAW_LIMIT = 0.5, SEESAW_STOP_K = 300;   // tips at most about 30 degrees
const SEESAW_FRICTION = 0.1;
const SEESAW_NAIL_Y = -0.27;          // the nail sits in the middle, just below the number
// Hanging bombs (from depth 18): a bomb on a vine over a block. Hit it twice and it bursts
// where it hangs; cut the vine and it bursts where it lands.
const HANGBOMB_FROM = 18;
const HANGBOMB_CHANCE = 0.5;          // after that, the share of chandeliers that are bombs
const HANGBOMB_DROP_FUSE = 90;        // cut loose: it bursts within 0.75s...
const HANGBOMB_LAND_FUSE = 8;         // ...or right after it lands on a block
const VINE_LINKS = 3, VINE_LINK_LEN = 0.6, VINE_LINK_HP = 3;
const VINE_SLACK = 1.12;            // a strung vine is this much longer than its gap, so it sags
const VINE_STRUNG_LEN = 0.8;        // strung vines use longer links: fewer bodies for the same span
const VINE_STILL = 0.25, VINE_CALM_STEPS = 30;   // nearly still for 0.25s: let a vine sleep
const VINE_PIN_SLOP = 0.005;        // a vine's pin ignores its block's tiny jiggles (invisible), so it can rest
const VINE_CHECK_EVERY = 4;         // how often (in steps) an awake vine checks whether it can rest
const VINE_WAKE = 1.2;
const VINE_WIND = 0.01, VINE_WIND_REACH = 0.9, VINE_WIND_MAX = 1;   // a passing ball's breeze: share of its speed per step, and reach
const VINE_LAMP_SIZE = 0.7;         // a chandelier's block is drawn this size, so it swings free
const VINE_LAMP_FALL = 0.25;        // a hung block's weight, as a share of a falling one's
export const VINE_DEBRIS_STEPS = 150;      // fallen bits of vine fade after 1.25s

// Jello: balls pass through, slowed hard while inside.
const JELLO_DRAG = 0.94;            // velocity kept per step inside jello
const JELLO_MIN_SPEED = 4.5;        // but never slower than this, so balls always come out the far side
// Inside jelly a ball keeps the line it came in on (sagging just a touch) and comes out the
// far side at full speed: a slow push through, then off it goes.
const JELLO_SAG = 0.0012;           // per step, how much the held direction leans downward
// Balls always travel at BALL_SPEED: bounces and gravity change direction, not speed. Speed
// lost in a bounce eases back over a few steps, so it looks smooth instead of jerky.
const SPEED_EASE = 0.15;

const G = { BALL: 1, BLOCK: 2, WALL: 4, PICKUP: 8, LOOSE: 16, PROP: 64, JELLO: 128, JELLY_BODY: 256 };
const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);
// Balls pass through each other: in a multishot each ball flies its own path.
const BALL_FILTER = G.BLOCK | G.WALL | G.PICKUP | G.LOOSE | G.PROP | G.JELLO;

// Bigger numbers look a bit bulkier, and a block shrinks a little as it wears down, but never
// below about 85%: the last blocks of a zone shouldn't turn into slivers.
export function blockScale(hp, hp0) {
    hp0 = Math.max(1, hp0 || 1);                // never divide by zero (or log it)
    const bulk = 0.9 + 0.1 * Math.min(1, Math.log(hp0) / Math.log(60));
    return bulk * (0.94 + 0.06 * Math.max(0, hp) / hp0);
}

export class Sim {
    constructor(R, world, s) {
        this.R = R;
        this.world = world;
        // Rapier's lookup tree only catches up with removals on the next step; until then, lookups
        // can still meet the removed thing. queryStale says "something went; not stepped yet".
        this.queryStale = true;
        const removeBody = world.removeRigidBody.bind(world), removeCollider = world.removeCollider.bind(world);
        world.removeRigidBody = (b) => { this.queryStale = true; return removeBody(b); };
        world.removeCollider = (c, wake) => { this.queryStale = true; return removeCollider(c, wake); };
        this.s = s;                         // plain data: safe to structuredClone
        this.queue = new R.EventQueue(true);
        this.events = [];                   // read and cleared by the renderer
    }

    static create(R, seed) {
        const world = new R.World({ x: 0, y: GRAVITY });
        world.timestep = DT;
        const s = {
            step: 0, rng: seed | 0, nextId: 1, depth: 0, note: null,
            supply: START_SUPPLY, volley: START_VOLLEY, quiet: false, turnSteps: 0,
            blocks: {}, pickups: {}, props: {}, owner: {}, balls: [], shots: null, cool: {},
            launchX: LAUNCHER.x,
        };
        const sim = new Sim(R, world, s);
        sim.buildWalls();
        return sim;
    }

    clone() {
        const world = this.R.World.restoreSnapshot(this.world.takeSnapshot());
        world.timestep = DT;
        return new Sim(this.R, world, structuredClone(this.s));
    }

    // Saving a run: the physics world as bytes plus the plain game state as JSON text.
    // Only taken between turns, when nothing is in flight.
    save() {
        return { world: this.world.takeSnapshot(), s: JSON.stringify(this.s) };
    }

    static load(R, world, s) {
        const w = R.World.restoreSnapshot(world);
        if (!w) throw new Error('bad save');
        w.timestep = DT;
        const sim = new Sim(R, w, JSON.parse(s));
        sim.s.launchX ??= LAUNCHER.x;       // saves from before the launcher could move
        // A save from mid-shot (older builds could make one when an update reloaded the page):
        // drop the balls still flying, or they'd still be bouncing when you take your next shot.
        for (const b of [...sim.s.balls]) sim.removeBall(b.body);
        sim.s.shots = null;
        // Saves from build 1.5-32, where a topple tower's blocks were left in the next zone (they
        // can't be broken, so that zone could never be cleared): take them away.
        if (sim.s.bonus?.kind !== 'tower') for (const id in sim.s.blocks) if (sim.s.blocks[id].tower) sim.removeBlock(sim.s.blocks[id], false);
        return sim;
    }

    // Keep moving blocks and props between the side walls. Nailed blocks and props don't collide
    // with the walls (so a block or a vine set right against one doesn't jitter), which meant a
    // shove or a swing could carry one out through the side. After each step, anything poking
    // past a wall is moved back in and stops heading out.
    keepInside() {
        const { world, s } = this;
        for (const id in s.blocks) {
            const b = s.blocks[id], body = world.getRigidBody(b.body);
            if (!body || body.isFixed()) continue;
            const t = body.translation(), a = body.rotation(), c = Math.cos(a), sn = Math.sin(a), k = b.scale;
            const reach = 0.5 * k * (Math.abs(c) + Math.abs(sn));      // a turned cell's half-width
            let lo = Infinity, hi = -Infinity;
            for (const [x, y] of b.cells) {
                const wx = t.x + (x * c - y * sn) * k;
                if (wx - reach < lo) lo = wx - reach;
                if (wx + reach > hi) hi = wx + reach;
            }
            const shift = lo < -0.02 ? -lo : hi > W + 0.02 ? W - hi : 0;
            if (shift) this.nudgeIn(body, shift);
        }
        for (const id in s.props) {
            for (const h of s.props[id].bodies ?? []) {
                const body = world.getRigidBody(h);
                if (!body || body.isFixed()) continue;
                const x = body.translation().x;
                const shift = x < 0 ? -x : x > W ? W - x : 0;
                if (shift) this.nudgeIn(body, shift);
            }
        }
    }
    nudgeIn(body, shift) {
        const t = body.translation(), v = body.linvel();
        body.setTranslation({ x: t.x + shift, y: t.y }, true);
        if (v.x * shift < 0) body.setLinvel({ x: 0, y: v.y }, true);     // it was heading out: stop that
    }

    free() {
        this.world.free();
        this.queue.free();
    }

    rand() {
        let t = (this.s.rng = (this.s.rng + 0x6D2B79F5) | 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    gain(n, x, y) {
        if (this.s.relaxed) return;               // shots never run out: nothing to add
        const b = this.s.bonus;
        if (b) {                                   // a bonus stage pays out up to its cap
            n = Math.min(n, (b.cap ?? BONUS_CAP) - b.gain);
            if (n <= 0) return;
            b.gain += n;
        }
        this.s.supply += n;
        this.events.push({ t: 'gain', n, x, y });
    }

    // ---------- fixed parts ----------

    buildWalls() {
        const { R, world, s } = this;
        const body = world.createRigidBody(R.RigidBodyDesc.fixed());
        const wall = (hx, hy, x, y) => {
            const c = world.createCollider(
                R.ColliderDesc.cuboid(hx, hy).setTranslation(x, y)
                    .setRestitution(0.9).setFriction(0.2)
                    .setCollisionGroups(groups(G.WALL, G.BALL | G.LOOSE | G.JELLY_BODY)), body);
            s.owner[c.handle] = { t: 'wall' };
        };
        wall(0.5, H / 2 + 2, -0.5, -H / 2);
        wall(0.5, H / 2 + 2, W + 0.5, -H / 2);
        wall(W / 2 + 1, 0.5, W / 2, 0.5);
        wall(W / 2 + 1, 0.5, W / 2, -H - 0.5);   // floor: balls bounce off the bottom too
    }

    // ---------- blocks ----------
    // Four kinds: pinned (nailed in place on a spring), loose (just resting, can tumble), jello
    // (balls pass through) and neutral (grey: can't be broken, just something to bounce off).

    addBlock(cells, hp, kind = 'pinned', tilt = 0, dx = 0, dy = 0) {
        const { R, world, s } = this;
        const n = cells.length;
        const cx = cells.reduce((a, [c]) => a + c + 0.5, 0) / n + dx;
        const cy = cells.reduce((a, [, r]) => a - (r + 0.5), 0) / n + dy;
        let desc;
        if (kind === 'jello' || kind === 'neutral') desc = R.RigidBodyDesc.fixed().setTranslation(cx, cy);
        else if (kind === 'loose') desc = R.RigidBodyDesc.dynamic().setTranslation(cx, cy).setRotation(tilt).setGravityScale(BLOCK_FALL)
            .setLinearDamping(0.05).setAngularDamping(0.15);
        else desc = R.RigidBodyDesc.dynamic().setTranslation(cx, cy).setGravityScale(0)
            .setLinearDamping(0.4).setAngularDamping(0.6);
        const body = world.createRigidBody(desc);
        const id = s.nextId++;
        const b = {
            id, body: body.handle, hp, hp0: hp, scale: 1, cols: [],
            jello: kind === 'jello', loose: kind === 'loose', neutral: kind === 'neutral',
            cells: cells.map(([c, r]) => [c + 0.5 - cx + dx, -(r + 0.5) - cy + dy]),
            anchor: [cx, cy], anchorA: 0,
        };
        if (kind !== 'loose') {
            // Kitty-corner: one nail at a top corner, the other at the opposite bottom corner,
            // so knocking out either one leaves the block hinged on the other.
            const ys = b.cells.map(([, y]) => y), top = Math.max(...ys), bot = Math.min(...ys);
            const topX = b.cells.filter(([, y]) => y === top).map(([x]) => x);
            const botX = b.cells.filter(([, y]) => y === bot).map(([x]) => x);
            const i = NAIL_INSET, flip = id % 2 === 1;
            const a = flip ? [Math.max(...topX) + 0.5 - i, top + 0.5 - i] : [Math.min(...topX) - 0.5 + i, top + 0.5 - i];
            const c = flip ? [Math.min(...botX) - 0.5 + i, bot - 0.5 + i] : [Math.max(...botX) + 0.5 - i, bot - 0.5 + i];
            // Single squares' nails never come out (a lone square on the floor is no fun to chase).
            const nhp = n === 1 ? -1 : kind === 'neutral' ? NAIL_GREY_HP : nailHpFor(hp);
            b.nails = [{ id: 0, x: a[0], y: a[1], hp: nhp, hp0: nhp }, { id: 1, x: c[0], y: c[1], hp: nhp, hp0: nhp }];
        } else b.nails = [];
        s.blocks[id] = b;
        this.shapeBlock(b);
        return b;
    }

    // (Re)build a block's colliders at the size its number calls for.
    // Cells scale around the block's centre so they stay joined.
    shapeBlock(b) {
        const { R, world, s } = this;
        const body = world.getRigidBody(b.body);
        for (const h of b.cols) {
            world.removeCollider(world.getCollider(h), false);
            delete s.owner[h];
        }
        const k = b.bomb ? 1 : b.neutral ? 0.96 : Math.min(b.mini ?? 1, blockScale(b.hp, b.hp0));   // a chandelier's block is a small one
        b.scale = k;
        const extra = [];
        b.cols = b.cells.map(([x, y]) => {
            let d = b.bomb ? R.ColliderDesc.ball(BOMB_R) : R.ColliderDesc.cuboid(0.5 * k, 0.5 * k).setTranslation(x * k, y * k);
            if (b.jello) {
                d = d.setSensor(true).setCollisionGroups(groups(G.JELLO, G.BALL))
                    .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
                if (b.hanging || b.loose) {
                    // Balls still pass through, but it lands on things and they land on it.
                    const solid = world.createCollider(R.ColliderDesc.cuboid(0.5 * k, 0.5 * k).setTranslation(x * k, y * k)
                        .setDensity(BLOCK_DENSITY).setRestitution(0.35).setFriction(0.6)
                        .setCollisionGroups(groups(G.JELLY_BODY, G.BLOCK | G.LOOSE | G.WALL | G.JELLY_BODY)), body);
                    s.owner[solid.handle] = { t: 'block', id: b.id };
                    extra.push(solid.handle);
                }
            } else if (b.loose || b.hanging) {   // hanging from one nail: it swings into things like a loose block
                d = d.setDensity(BLOCK_DENSITY).setRestitution(b.bomb ? 0.7 : 0.2).setFriction(b.bomb ? 0.2 : 0.8)
                    .setCollisionGroups(groups(G.LOOSE, G.BALL | G.BLOCK | G.LOOSE | G.WALL | G.PROP | G.JELLY_BODY))
                    .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
            } else {
                d = d.setDensity(PINNED_DENSITY).setRestitution(0.9).setFriction(b.seesaw ? SEESAW_FRICTION : 0.6)
                    .setCollisionGroups(groups(G.BLOCK, G.BALL | G.LOOSE | G.JELLY_BODY));
            }
            const c = world.createCollider(d, body);
            s.owner[c.handle] = { t: 'block', id: b.id };
            return c.handle;
        });
        b.cols.push(...extra);
    }

    // Where a nail is now (world), and where it was driven in (its anchor).
    nailPoint(b, n) {
        const body = this.world.getRigidBody(b.body);
        const p = body.translation(), a = body.rotation(), k = b.scale;
        return [p.x + (n.x * Math.cos(a) - n.y * Math.sin(a)) * k, p.y + (n.x * Math.sin(a) + n.y * Math.cos(a)) * k];
    }
    nailAnchor(b, n) {
        const a = b.anchorA, k = b.scale;
        return [b.anchor[0] + (n.x * Math.cos(a) - n.y * Math.sin(a)) * k, b.anchor[1] + (n.x * Math.sin(a) + n.y * Math.cos(a)) * k];
    }

    // A ball (at p) hit block b: if it landed close to a nail that can come out, wear it down.
    hitNail(b, p, n) {
        if (!b.nails?.length || this.s.quiet) return;
        let best = null, bestD = Infinity;
        for (const nail of b.nails) {
            if (nail.hp < 0) continue;
            const [x, y] = this.nailPoint(b, nail);
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < bestD) { bestD = d; best = nail; }
        }
        if (!best || bestD > BALL_R + NAIL_REACH) return;
        best.hp -= n;
        const [x, y] = this.nailPoint(b, best);
        if (best.hp > 0) { this.events.push({ t: 'nailhit', id: b.id, nail: best.id, x, y }); return; }
        b.nails = b.nails.filter((q) => q !== best);
        this.events.push({ t: 'nailpop', id: b.id, nail: best.id, x, y });
        if (b.nails.length === 1) this.hang(b);
        else if (b.nails.length === 0) this.unpin(b);
    }

    // One nail left: the block swings down and hangs from it.
    hang(b) {
        const { R, world } = this;
        const body = world.getRigidBody(b.body);
        b.hanging = true;
        if (body.bodyType() !== R.RigidBodyType.Dynamic) body.setBodyType(R.RigidBodyType.Dynamic, true);   // jelly and grey
        body.setGravityScale(BLOCK_FALL, true);
        body.setLinearDamping(0.2);
        body.setAngularDamping(0.35);
        this.shapeBlock(b);
        body.wakeUp();
    }

    // Is point p (a ball's centre) within a jelly block, allowing for the ball's size?
    insideJelly(p, b) {
        if (!b) return false;
        const body = this.world.getRigidBody(b.body), t = body.translation(), a = body.rotation();
        const c = Math.cos(-a), sn = Math.sin(-a);
        const lx = ((p.x - t.x) * c - (p.y - t.y) * sn) / b.scale, ly = ((p.x - t.x) * sn + (p.y - t.y) * c) / b.scale;
        const r = 0.5 + BALL_R / b.scale;
        return b.cells.some(([x, y]) => Math.abs(lx - x) <= r && Math.abs(ly - y) <= r);
    }

    // A seesaw: one nail, in the middle of the bar (where it pivots).
    makeSeesaw(b) {
        b.seesaw = true;
        const nhp = nailHpFor(b.hp0);
        b.nails = [{ id: 0, x: 0, y: SEESAW_NAIL_Y, hp: nhp, hp0: nhp }];   // just under the number
        this.shapeBlock(b);
    }

    // No nails left: it falls and from now on rests like any loose block.
    unpin(b) {
        const { R, world } = this;
        const body = world.getRigidBody(b.body);
        b.hanging = false;
        if (b.jello || b.neutral) {
            if (body.bodyType() !== R.RigidBodyType.Dynamic) body.setBodyType(R.RigidBodyType.Dynamic, true);
            b.loose = true;
            body.setGravityScale(BLOCK_FALL, true);
            body.setLinearDamping(0.05);
            body.setAngularDamping(0.15);
            this.shapeBlock(b);
            body.wakeUp();
            const p = body.translation();
            this.events.push({ t: 'snap', id: b.id, x: p.x, y: p.y });
        } else this.snap(b);
    }

    // Anything that changes a block's shape can leave loose blocks unsupported.
    wakeLoose() {
        for (const id in this.s.blocks) {
            const b = this.s.blocks[id];
            if (b.loose) this.world.getRigidBody(b.body).wakeUp();
        }
    }

    removeBlock(b, popped) {
        const { world, s } = this;
        const p = world.getRigidBody(b.body).translation();
        world.removeRigidBody(world.getRigidBody(b.body));
        for (const h of b.cols) delete s.owner[h];
        delete s.blocks[b.id];
        if (b.jello) for (const ball of s.balls) {
            if (!ball.jello.includes(b.id)) continue;
            ball.jello = ball.jello.filter((j) => j !== b.id);
            if (!ball.jello.length && ball.jdir) {       // popped around it: on its way at full speed
                world.getRigidBody(ball.body)?.setLinvel({ x: ball.jdir[0] * BALL_SPEED, y: ball.jdir[1] * BALL_SPEED }, true);
                ball.jdir = null;
            }
        }
        this.events.push({ t: 'pop', id: b.id, x: p.x, y: p.y, jello: b.jello, popped });
        if (popped) s.popped = (s.popped ?? 0) + 1;       // for the run summary at game over
        if (popped && !s.quiet && !s.stretch && this.blockCount() > 0 && this.blockCount() <= STRETCH_BLOCKS) {
            s.stretch = true;
            this.events.push({ t: 'stretch' });
        }
        if (popped && !s.quiet && b.gold && !s.bonusNext) { s.bonusNext = true; this.events.push({ t: 'gold', x: p.x, y: p.y }); }
        if (popped && !s.quiet && s.bonus && !b.neutral) {
            s.bonus.pops += 1;
            const every = s.bonus.kind === 'chain' ? 4 : s.bonus.kind === 'pinata' ? 5 : 0;
            if (every && s.bonus.pops % every === 0) this.gain(1, p.x, p.y);
        }
        if (popped && !s.quiet && !s.bonus && !b.neutral && b.hp0 >= REFUND_MIN_HP * multishotGrowth(s.volley) * hpScale(lapDepth(s.depth))) this.gain(1, p.x, p.y);
        this.wakeLoose();
    }

    // A bomb in the cell centred at (x, y): fixed in place, round, and balls bounce off it.
    addBomb(x, y) {
        const { R, world, s } = this;
        const id = s.nextId++;
        const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y));
        const col = world.createCollider(R.ColliderDesc.ball(BOMB_R).setRestitution(0.7).setFriction(0.2)
            .setCollisionGroups(groups(G.PROP, G.BALL | G.LOOSE)), body);
        s.owner[col.handle] = { t: 'bomb', id };
        s.props[id] = { id, kind: 'bomb', x, y, body: body.handle, bodies: [body.handle], cols: [col.handle], lit: 0 };
        return s.props[id];
    }

    // Light a bomb's fuse (if it isn't already), to burst `steps` from now.
    lightBomb(pr, steps = BOMB_FUSE) {
        if (pr.lit || this.s.quiet) return;
        pr.lit = steps;
        this.events.push({ t: 'bomblit', id: pr.id, x: pr.x, y: pr.y });
    }

    // A bomb hanging on a vine (a block, so it can hang and fall): light it.
    lightBlockBomb(b, steps = BOMB_FUSE) {
        if (b.lit || this.s.quiet) return;
        b.lit = steps;
        const p = this.world.getRigidBody(b.body).translation();
        this.events.push({ t: 'bomblit', id: b.id, block: true, x: p.x, y: p.y });
    }

    updateBombs() {
        for (const id of Object.keys(this.s.blocks)) {
            const b = this.s.blocks[id];
            if (!b?.bomb || !b.lit) continue;
            if (--b.lit > 0) continue;
            const p = this.world.getRigidBody(b.body).translation();
            this.removeBlock(b, false);
            this.boom(p.x, p.y);
        }
        for (const id in this.s.props) {
            const pr = this.s.props[id];
            if (pr.kind !== 'bomb' || !pr.lit) continue;
            if (--pr.lit > 0) continue;
            this.removeProp(pr);
            this.boom(pr.x, pr.y);
        }
    }

    boom(x, y) {
        const { world, s } = this;
        this.events.push({ t: 'boom', x, y, r: BOMB_REACH });
        for (const id of Object.keys(s.blocks)) {
            const b = s.blocks[id];
            if (!b) continue;
            const body = world.getRigidBody(b.body), t = body.translation(), a = body.rotation(), c = Math.cos(a), sn = Math.sin(a);
            let near = Infinity;
            for (const [cx, cy] of b.cells) {
                const wx = t.x + (cx * c - cy * sn) * b.scale, wy = t.y + (cx * sn + cy * c) * b.scale;
                near = Math.min(near, Math.hypot(wx - x, wy - y));
            }
            if (near > BOMB_REACH) continue;
            if (b.bomb) { this.lightBlockBomb(b, BOMB_CHAIN); continue; }   // another bomb: it goes off too
            // Unpinned blocks (resting, or hanging from one nail) get thrown; nailed ones just jolt
            // like any hit, and their nails stay put.
            const d = Math.hypot(t.x - x, t.y - y) || 1, m = body.mass();
            if (body.isDynamic() && (b.loose || b.hanging)) {
                body.applyImpulse({ x: (t.x - x) / d * BOMB_KNOCK * m, y: ((t.y - y) / d + 0.5) * BOMB_KNOCK * m }, true);
            } else if (body.isDynamic()) {
                body.applyImpulse({ x: (t.x - x) / d * BOMB_JOLT * m, y: (t.y - y) / d * BOMB_JOLT * m }, true);
            }
            this.events.push({ t: 'jolt', id: b.id, dir: Math.atan2(t.y - y, t.x - x) });
            if (!b.neutral) this.damageBlock(b.id, Math.max(2, Math.round(b.hp0 * BOMB_SHARE)));
        }
        for (const id in s.props) {
            const pr = s.props[id];
            // Vines in reach snap; other bombs in reach light, with a short fuse.
            if (pr.kind === 'bomb' && Math.hypot(pr.x - x, pr.y - y) <= BOMB_REACH + BOMB_R) this.lightBomb(pr, BOMB_CHAIN);
            if (pr.kind !== 'vine') continue;
            for (const l of [...pr.links]) {
                const t = world.getRigidBody(l.body)?.translation();
                if (t && Math.hypot(t.x - x, t.y - y) <= BOMB_REACH) this.hitVine(pr.id, l.lid, 99);
            }
        }
        this.wakeLoose();
    }

    damageBlock(id, n = 1) {
        const b = this.s.blocks[id];
        if (!b || b.neutral || b.tower) return;          // tower blocks don't break: they're there to knock over
        b.hp -= n;
        if (b.hp <= 0) { this.removeBlock(b, true); return; }
        this.shapeBlock(b);
        this.wakeLoose();
        const p = this.world.getRigidBody(b.body).translation();
        this.events.push({ t: 'hit', id, x: p.x, y: p.y });
    }

    // Spring breaks: the block becomes loose for good and falls.
    snap(b) {
        const body = this.world.getRigidBody(b.body);
        b.loose = true;
        body.setGravityScale(BLOCK_FALL, true);
        body.setLinearDamping(0.05);
        body.setAngularDamping(0.15);
        this.shapeBlock(b);
        const p = body.translation();
        this.events.push({ t: 'snap', id: b.id, x: p.x, y: p.y });
    }

    applySprings() {
        const { world, s } = this;
        for (const id in s.blocks) {
            const b = s.blocks[id];
            if (b.loose) continue;
            if (b.hanging) { this.hangSpring(b); continue; }
            if (b.jello || b.neutral) continue;
            const body = world.getRigidBody(b.body);
            if (body.isSleeping()) continue;
            const p = body.translation(), v = body.linvel();
            const a = body.rotation(), w = body.angvel();
            const m = body.mass(), I = body.principalInertia();
            const weak = 0.3 + 0.7 * b.hp / b.hp0;
            if (b.seesaw) {
                // Held firmly at its nail (it pivots there); only a light pull back to level,
                // and a stop past ~30 degrees.
                const nail = b.nails[0];
                const [nx, ny] = this.nailPoint(b, nail), [ax, ay] = this.nailAnchor(b, nail);
                const vx = v.x - w * (ny - p.y), vy = v.y + w * (nx - p.x);   // the nail point's velocity
                body.applyImpulseAtPoint({
                    x: m * DT * (HANG_K * (ax - nx) - HANG_C * vx),
                    y: m * DT * (HANG_K * (ay - ny) - HANG_C * vy),
                }, { x: nx, y: ny }, false);
                const over = Math.abs(a) > SEESAW_LIMIT ? (Math.abs(a) - SEESAW_LIMIT) * Math.sign(a) : 0;
                body.applyTorqueImpulse(I * DT * (-SEESAW_K * a - SEESAW_STOP_K * over - SEESAW_C * w), false);
                continue;
            }
            body.applyImpulse({
                x: m * DT * (-SPRING_K * weak * (p.x - b.anchor[0]) - SPRING_C * v.x),
                y: m * DT * (-SPRING_K * weak * (p.y - b.anchor[1]) - SPRING_C * v.y),
            }, false);
            body.applyTorqueImpulse(I * DT * (-TWIST_K * weak * (a - b.anchorA) - TWIST_C * w), false);
        }
    }

    // The hinge: pull the last nail's point back to where it was driven in.
    hangSpring(b) {
        const body = this.world.getRigidBody(b.body);
        const nail = b.nails[0];
        const [px, py] = this.nailPoint(b, nail), [ax, ay] = this.nailAnchor(b, nail);
        const c = body.translation(), v = body.linvel(), w = body.angvel();
        const vx = v.x - w * (py - c.y), vy = v.y + w * (px - c.x);   // velocity of the nail point
        const m = body.mass();
        body.applyImpulseAtPoint({
            x: m * DT * (HANG_K * (ax - px) - HANG_C * vx),
            y: m * DT * (HANG_K * (ay - py) - HANG_C * vy),
        }, { x: px, y: py }, true);
    }

    updateBlocks() {
        const { world, s } = this;
        for (const id in s.blocks) {
            const b = s.blocks[id];
            if ((b.jello || b.neutral) && !b.loose) continue;
            const body = world.getRigidBody(b.body);
            const p = body.translation();
            if (b.loose) {
                if (p.y < -H - 2) { this.removeBlock(b, true); continue; }
                // A grey block knocked loose could wall off a breakable one for good, so once it
                // lands (or after a few seconds) it crumbles.
                if (b.neutral && !b.bomb && b.hung == null) {
                    b.looseT = (b.looseT ?? 0) + 1;
                    const v = body.linvel(), still = Math.abs(v.x) + Math.abs(v.y) + Math.abs(body.angvel()) < GREY_STILL;
                    b.calmT = still && b.looseT > GREY_FALL_MIN ? (b.calmT ?? 0) + 1 : 0;
                    if (b.calmT >= GREY_CALM || b.looseT >= GREY_MAX) this.removeBlock(b, true);
                }
            }
        }
    }

    settled() {
        const { world, s } = this;
        // A mushroom that lost its block finishes falling, and fallen bits of vine finish fading,
        // before the board counts as settled.
        for (const id in s.props) if (s.props[id].falling || s.props[id].debris?.length || s.props[id].lit) return false;
        for (const id in s.blocks) if (s.blocks[id].lit) return false;
        for (const id in s.blocks) {
            const b = s.blocks[id];
            if ((b.jello || b.neutral) && !b.loose && !b.hanging) continue;
            const body = world.getRigidBody(b.body);
            if (body.isSleeping()) continue;
            const v = body.linvel();
            if (Math.abs(v.x) + Math.abs(v.y) > 0.05 || Math.abs(body.angvel()) > 0.05) return false;
        }
        return true;
    }

    // Is the board done? A surprise stage has no blocks to clear; it ends when its shots are used up.
    cleared() { return this.blockCount() === 0 && !STAGES[this.s.bonus?.kind]; }

    // Blocks left to clear. Neutral blocks don't count: they can't be broken.
    blockCount() {
        let n = 0;
        for (const id in this.s.blocks) if (!this.s.blocks[id].neutral) n += 1;
        return n;
    }

    hpLeft() {
        let n = 0;
        for (const id in this.s.blocks) if (!this.s.blocks[id].neutral) n += Math.max(0, this.s.blocks[id].hp);
        return n;
    }

    // ---------- zones ----------

    clearZoneLeftovers() {
        const { world, s } = this;
        for (const id in s.pickups) {
            world.removeRigidBody(world.getRigidBody(s.pickups[id].body));
            delete s.owner[s.pickups[id].col];
        }
        s.pickups = {};
        for (const id in s.props) {
            const pr = s.props[id];
            for (const h of pr.bodies) world.removeRigidBody(world.getRigidBody(h));
            for (const h of pr.cols) delete s.owner[h];
        }
        s.props = {};
        // Grey pieces, and a topple tower's blocks (they can't be broken), go with the zone.
        for (const id in s.blocks) if (s.blocks[id].neutral || s.blocks[id].tower) this.removeBlock(s.blocks[id], false);
    }

    // A bonus stage: no depth, three free shots, one of three layouts. Small numbers that grow
    // with your balls per shot, so it takes a little aim.
    genBonus(special = null) {
        const s = this.s;
        this.clearZoneLeftovers();
        const parBack = s.pendingPar;            // the last zone's par shots, paid once this is built
        s.pendingPar = 0;
        let kind = special;
        if (!special) {                          // a gold block's bonus (a surprise stage leaves it waiting)
            s.bonusNext = false;
            s.bonusCount = (s.bonusCount ?? 0) + 1;
            kind = BONUS_KINDS[(s.bonusCount - 1) % BONUS_KINDS.length];
        }
        let tries = BONUS_SHOTS;
        if (special) {
            const st = STAGES[kind], visits = (s.stageVisits ??= {})[kind] ?? 0;
            s.stageVisits[kind] = visits + 1;
            tries = Math.max(st.fewest, st.shots - visits);
        }
        s.bonus = special ? { kind, shots: tries, tries, gain: 0, pops: 0, cap: STAGES[kind].cap } : { kind, shots: BONUS_SHOTS, gain: 0, pops: 0 };
        s.par = null; s.zoneShots = 0; s.stretch = false; s.recipe = 'bonus';
        s.note = typeof BONUS_NOTES[kind] === 'function' ? BONUS_NOTES[kind](tries) : BONUS_NOTES[kind];
        s.noteTarget = { kind: 'launcher' };
        const TOP = ZONE_TOP_ROW, ROWS = ZONE_ROWS;
        const used = new Set(), key = (c, r) => c + ',' + r;
        const free = (c, r) => c >= 0 && c < W && r >= 0 && r < ROWS && !used.has(key(c, r));
        const take = (cells) => cells.forEach(([c, r]) => used.add(key(c, r)));
        // Numbers that take a little aim: a few good hits each, more with more balls per shot.
        const small = () => Math.max(1, Math.round((1 + this.rand() * 2) * (kind === 'chain' ? 1.5 : kind === 'rings' ? 2.5 : 1)));
        const placeBlocks = (n, sizes) => {
            for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
                const c = Math.floor(this.rand() * W), r = 1 + Math.floor(this.rand() * (ROWS - 2));
                const cells = sizes[Math.floor(this.rand() * sizes.length)].map(([dc, dr]) => [c + dc, r + dr]);
                if (!cells.every(([cc, rr]) => free(cc, rr))) continue;
                take(cells);
                this.addBlock(cells.map(([cc, rr]) => [cc, rr + TOP]), small(), 'pinned');
                i++;
            }
        };
        const placeRings = (n) => {
            const spots = [];
            for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
                const c = Math.floor(this.rand() * W), r = Math.floor(this.rand() * ROWS);
                if (!free(c, r) || spots.some(([x, y]) => Math.hypot(x - c, y - r) < 1.6)) continue;
                used.add(key(c, r)); spots.push([c, r]);
                this.addPickup(c + 0.5, -(r + TOP + 0.5));
                i++;
            }
        };
        const ONE = [[[0, 0]]], TWO = [[[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]]];
        if (kind === 'pachinko') this.addPachinko();
        else if (kind === 'tower') this.addTowers();
        else if (kind === 'golf') this.addGolf();
        else if (kind === 'hoops') this.addHoops();
        else if (kind === 'rings') {
            // A sky full of +1 rings, a few springy mushrooms on the walls, little blocks to keep balls going.
            for (const [right, r] of [[false, 3], [true, 5], [false, 7]]) {
                const c = right ? W - 1 : 0;
                if (!free(c, r)) continue;
                used.add(key(c, r));
                this.addMushroom(null, right ? W : 0, -(r + TOP + 0.5), right ? Math.PI / 2 : -Math.PI / 2);
            }
            placeBlocks(6, TWO);
            placeRings(7);
        } else if (kind === 'pinata') {
            // Lots of little blocks to pop.
            placeBlocks(18, TWO);
            placeRings(2);
        } else {
            // Bombs in a loose row with little blocks packed around them: light one, watch it go.
            const r0 = 3 + Math.floor(this.rand() * 3);
            for (const c of [1, 3, 5, 7]) {
                const r = r0 + (c % 4 === 1 ? 0 : 1);
                if (!free(c, r)) continue;
                used.add(key(c, r));
                this.addBomb(c + 0.5, -(r + TOP + 0.5));
            }
            placeBlocks(16, ONE.concat(TWO));
            placeRings(1);
        }
        s.zoneHp0 = this.hpLeft();
        s.quiet = true;
        for (let i = 0; i < PRESETTLE_STEPS; i++) { this.step(); if (i > 30 && this.settled()) break; }
        s.quiet = false;
        this.events.length = 0;
        if (parBack > 0) {                       // paid before the bonus counts anything
            const b = s.bonus; s.bonus = null;
            this.gain(parBack, W / 2, -3.3); this.events.push({ t: 'par', n: parBack });
            s.bonus = b;
        }
    }

    // Which surprise stage (if any) follows clearing depth d. Each lap runs the same way.
    specialFor(depth) {
        const d = depth > LAP ? ((depth - 1) % LAP) + 1 : depth;
        if (SPECIAL_AT[d]) return SPECIAL_AT[d];
        if (d < SPECIAL_RANDOM_FROM || d % SPECIAL_EVERY !== 0) return null;
        const pool = SPECIALS.filter((k) => k !== this.s.lastSpecial);
        return pool[Math.floor(this.rand() * pool.length)];
    }

    genZone() {
        const s = this.s;
        if (!s.retries) s.pendingPar = s.par ? Math.min(PAR_BONUS_MAX, Math.max(0, s.par - s.zoneShots)) : 0;
        if (!s.retries && s.par && s.zoneShots < s.par) s.underPar = (s.underPar ?? 0) + 1;
        if (!s.retries && s.par) {
            // For the run's stats (pause screen and game over): zones at par or better, in a row too,
            // and the best one.
            const made = s.zoneShots <= s.par;
            s.parZones = (s.parZones ?? 0) + 1;
            s.madePar = (s.madePar ?? 0) + (made ? 1 : 0);
            s.parStreak = made ? (s.parStreak ?? 0) + 1 : 0;
            s.bestStreak = Math.max(s.bestStreak ?? 0, s.parStreak);
            s.bestUnder = Math.max(s.bestUnder ?? 0, s.par - s.zoneShots);
        }
        if (s.bonus) {
            // Out of a bonus stage: clearing it all adds one (outside the cap), then say what it paid.
            if (this.blockCount() === 0 && !s.bonus.cleared && !STAGES[s.bonus.kind]) { s.bonus.cleared = true; s.supply += BONUS_CLEAR; s.bonus.gain += BONUS_CLEAR; }
            if (s.bonus.kind === 'golf' && !s.bonus.sunk) { s.supply += GOLF_TRY; s.bonus.gain += GOLF_TRY; }   // a little something for trying
            s.bonusPaid = s.bonus.gain;           // the game shows it as the next zone comes in
            s.bonus = null;
        }
        const special = !s.retries && !s.relaxed && (s.specialAt ?? s.pachinkoAt) !== s.depth ? this.specialFor(s.depth) : null;
        if (special) {
            s.specialAt = s.depth;
            s.lastSpecial = special;
            this.genBonus(special);
            return;
        }
        if (s.bonusNext && !s.retries) { this.genBonus(); return; }
        this.clearZoneLeftovers();
        s.depth += 1;
        if (s.depth > LAP && (s.depth - 1) % LAP === 0) s.stageVisits = {};    // a new lap: the bonus stages are generous again
        const D = lapDepth(s.depth);                                            // how hard this zone is (see LAP)
        s.stretch = false;
        const spec = zoneSpec(D);
        // What this zone leans on (see RECIPES in zones.js): never the same as the last.
        const recipe = pickRecipe(D, s.recipe, () => this.rand(), s.relaxed);
        s.recipe = recipe;
        const has = (k) => recipe.split('+').includes(k);      // deep zones can mix two recipes
        // The game introduces each new thing itself (see game.js). The sim only announces
        // launcher upgrades, which are news about the run.
        s.note = null;
        s.noteTarget = null;
        const upgrade = MULTISHOT_AT[s.depth];
        if (upgrade) {
            s.volley = upgrade;
            s.note = `Whoa, an upgrade. Your launcher shoots ${upgrade} balls at once now${s.relaxed ? '.' : ', and it still only costs 1 shot.'}`;
            s.noteTarget = { kind: 'launcher' };
        }
        // Zone 3 introduces resting blocks, so it always has somewhere for them to rest.
        const names = D < 3 ? ['packed', 'airy', 'mixed'] : D === 3 ? ['stacked', 'packed'] : ['packed', 'airy', 'mixed', 'stacked'];
        const styleName = has('tower') ? 'stacked' : has('pinball') ? 'airy' : names[Math.floor(this.rand() * names.length)];
        const style = STYLES[styleName];
        s.style = styleName;

        // grid[r][c] = 0 free, -1 prop, otherwise the index+1 of the planned block.
        const TOP_ROW = ZONE_TOP_ROW, ROWS = ZONE_ROWS;
        const grid = Array.from({ length: ROWS }, () => new Array(W).fill(0));
        const free = (c, r) => c >= 0 && c < W && r >= 0 && r < ROWS && grid[r][c] === 0;
        // Fairness: never fill a whole row, so there's always a way down.
        const rowOk = (cells) => {
            const rows = new Set(cells.map(([, r]) => r));
            for (const r of rows) {
                const used = grid[r].filter((g) => g !== 0).length + cells.filter(([, rr]) => rr === r).length;
                if (used >= W) return false;
            }
            return true;
        };

        // Props first, so blocks fill in around them. Mushrooms grow off walls and blocks, so
        // they're placed later, once the blocks are planned (two at most).
        let mushrooms = 0, windmills = 0;
        for (let i = 0; i < spec.props; i++) {
            if (mushrooms < 2 && this.rand() < (spec.props === 1 ? 0.5 : 0.4)) mushrooms += 1;
            else windmills += 1;
        }
        // Mushrooms arrive at their own depth (windmills come first).
        if (D < MUSHROOM_FROM) { windmills += mushrooms; mushrooms = 0; }
        else if (D === MUSHROOM_FROM) { mushrooms = 1; windmills = 0; }
        if (has('windmills')) { windmills = 3; mushrooms = 0; }
        if (has('pinball')) { mushrooms = 3; windmills = 0; }
        // Vines: shown on their own first (depth 9), then one a zone while you learn them,
        // then one or two once they're familiar. Never more than two kinds of prop in a zone.
        let vines = D < VINE_FROM ? 0 : D === VINE_FROM ? 1 : D <= VINE_FROM + 3 ? 1 : (this.rand() < 0.5 ? 2 : 1);
        if (has('vines')) vines = 2;
        if (s.relaxed) vines = 0;
        if (D === VINE_FROM) { windmills = 0; mushrooms = 0; }
        else if (vines && windmills && mushrooms) { if (this.rand() < 0.5) { windmills += mushrooms; mushrooms = 0; } else { mushrooms = Math.min(2, mushrooms + windmills); windmills = 0; } }
        // Bombs are a treat, not a fixture: about one zone in three from depth 15, now and then
        // two deeper down. A zone never has more than two kinds of props.
        const hangIntro = !s.relaxed && D === HANGBOMB_FROM;
        if (hangIntro) vines = Math.max(1, vines);
        let bombs = hangIntro ? 0 : D < BOMB_FROM ? 0 : D === BOMB_FROM ? 1
            : this.rand() >= BOMB_CHANCE ? 0 : D >= BOMB_FROM + 7 && this.rand() < 0.2 ? 2 : 1;
        if (has('bombs')) bombs = 2;
        if (bombs) {
            const kinds = [vines && 'vine', windmills && 'windmill', mushrooms && 'mushroom'].filter(Boolean);
            // A combo zone keeps the kind its other recipe is about.
            const keep = has('vines') ? 'vine' : has('windmills') ? 'windmill' : has('pinball') ? 'mushroom' : kinds[Math.floor(this.rand() * kinds.length)];
            if (keep !== 'vine') vines = 0;
            if (keep !== 'windmill') windmills = 0;
            if (keep !== 'mushroom') mushrooms = 0;
        }
        // Never a fan factory: two windmills at most (three only in a windmill garden), and
        // no more than three windmills and mushrooms together.
        windmills = Math.min(windmills, has('windmills') ? 3 : 2);
        if (!has('windmills') && !has('pinball')) mushrooms = Math.min(mushrooms, 3 - windmills);
        const chandelierChance = D === VINE_FROM ? 0 : D <= VINE_FROM + 3 ? 0.5 : 0.4;
        const seesaws = s.relaxed ? 0 : has('seesaws') ? 2 : D < SEESAW_FROM ? 0 : D === SEESAW_FROM ? 1 : this.rand() < SEESAW_CHANCE ? 1 : 0;
        // Prop centres in grid units, to keep props apart.
        const propAt = [];
        const roomy = (x, y) => propAt.every(([px, py]) => Math.hypot(px - x, py - y) >= propGap(D));

        const isTall = (sh) => sh.c.length >= 2 && sh.c.every(([c]) => c === 0);
        const bigMul = Math.min(5, 2.6 + 0.3 * D);    // chunky shapes dominate, more so deeper down
        // Bars and rectangles are easy to read but get samey, so after the first zones the
        // L, T and S shapes come up more often.
        const deep = D >= 7;
        const straight = (sh) => (!sh.rect ? (deep ? 2.5 : D >= 3 ? 1.9 : 1.2)
            : sh.long >= 4 ? (D <= 4 ? 0 : 0.5)
            : sh.long === 3 && sh.size === 3 ? (D <= 3 ? 0.4 : deep ? 0.55 : 0.7)
            : sh.size === 2 ? (deep ? 0.75 : 1) : 1);
        const weight = (sh) => sh.w * (isTall(sh) ? style.tall : 1) * straight(sh)
            * (sh.size >= 5 ? (sh.rect ? 1 + (bigMul - 1) * 0.55 : bigMul) : 1);
        const total = SHAPE_VARIANTS.reduce((n, sh) => n + weight(sh), 0);
        const CHUNKY = SHAPE_VARIANTS.filter((sh) => sh.size >= 4);
        const chunkyTotal = CHUNKY.reduce((n, sh) => n + weight(sh), 0);
        // Variety: a shape shows up at most twice per zone (singles three times), and
        // never right next to another of the same shape.
        const used = {};
        const sameShapeTouching = (cells, canon) => cells.some(([c, r]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => {
            const g = grid[r + dr]?.[c + dc];
            return g > 0 && plan[g - 1].canon === canon && !cells.some(([x, y]) => x === c + dc && y === r + dr);
        }));
        const touchesOther = (cells) => cells.some(([c, r]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => {
            const cc = c + dc, rr = r + dr;
            if (cells.some(([x, y]) => x === cc && y === rr)) return false;
            return cc >= 0 && cc < W && rr >= 0 && rr < ROWS && grid[rr][cc] !== 0;
        }));
        // How many of a piece's cell sides would touch a block already planned.
        const hugs = (cells) => {
            let n = 0;
            for (const [c, r] of cells) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (cells.some(([x, y]) => x === c + dc && y === r + dr)) continue;
                if ((grid[r + dr]?.[c + dc] ?? 0) > 0) n++;
            }
            return n;
        };
        const plan = [];
        let filled = 0;
        const target = Math.round(W * ROWS * (spec.fill + style.fill));

        let cupPrize = null;
        // Now and then a cup: two walls and a floor with a gap inside. A ball that drops
        // in rattles around, hitting all three. A trap worth aiming for.
        if (this.rand() < spec.cups) {
            for (let tries = 0; tries < 30; tries++) {
                const c = Math.floor(this.rand() * (W - 3)), r = 2 + Math.floor(this.rand() * (ROWS - 6));
                const parts = [
                    [[c, r], [c, r + 1], [c, r + 2]],
                    [[c + 3, r], [c + 3, r + 1], [c + 3, r + 2]],
                    [[c, r + 3], [c + 1, r + 3], [c + 2, r + 3], [c + 3, r + 3]],
                ];
                const inside = [[c + 1, r], [c + 2, r], [c + 1, r + 1], [c + 2, r + 1], [c + 1, r + 2], [c + 2, r + 2]];
                if (!parts.flat().concat(inside).every(([cc, rr]) => free(cc, rr))) continue;
                if (!rowOk(parts.flat())) continue;
                for (const cells of parts) {
                    plan.push({ cells, kind: 'pinned', tilt: 0, dx: 0, dy: 0, wantsGap: false, cup: true });
                    cells.forEach(([cc, rr]) => { grid[rr][cc] = plan.length; });
                    filled += cells.length;
                }
                inside.forEach(([cc, rr]) => { grid[rr][cc] = -1; });   // keep the inside clear
                cupPrize = [c + 1.5, r + 2.5];                            // a +1 ring sits in the cup
                break;
            }
        }
        // Vines get planned with their blocks before the rest fill in, so there's room for them.
        // Two kinds: strung across a short gap, or hanging under a block (sometimes holding a
        // little block, like a chandelier). They stay low, out of the way of your first shots.
        const vineSpots = [];
        const hostAt = (cells) => {
            plan.push({ cells, kind: 'pinned', tilt: 0, dx: 0, dy: 0, wantsGap: false, vine: true });
            cells.forEach(([cc, rr]) => { grid[rr][cc] = plan.length; });
            filled += cells.length;
            return plan[plan.length - 1];
        };
        // Never two hanging vines: two vines are always one of each kind, for variety.
        const vineKinds = vines === 2 ? (this.rand() < 0.5 ? ['strung', 'hang'] : ['hang', 'strung'])
            : vines === 1 ? [hangIntro ? 'hang' : D === VINE_FROM || this.rand() < 0.5 ? 'strung' : 'hang'] : [];
        for (let i = 0, tries = 0; i < vineKinds.length && tries < 80; tries++) {
            if (tries === 40 && i < vineKinds.length) { i++; if (i >= vineKinds.length) break; }   // that one didn't fit: move on
            if (vineKinds[i] === 'strung') {
                // Strung: a gap of 2–4 cells in rows 3–8, with a cell below it for the sag.
                const g = 2 + Math.floor(this.rand() * 3), c0 = Math.floor(this.rand() * (W - g + 1));
                const r = 3 + Math.floor(this.rand() * (ROWS - 4));
                // The block at each end: a short bar or a little L, turned away from the gap.
                const host = (x, away) => {
                    const opts = [[[x, r], [x, r - 1]], [[x, r], [x + away, r]], [[x, r], [x, r - 1], [x + away, r - 1]],
                        [[x, r], [x + away, r], [x + away, r - 1]], [[x, r], [x, r + 1], [x + away, r + 1]]];
                    return opts[Math.floor(this.rand() * opts.length)];
                };
                const left = c0 === 0 ? null : host(c0 - 1, -1), right = c0 + g === W ? null : host(c0 + g, 1);
                const gap = [];
                for (let c = c0; c < c0 + g; c++) gap.push([c, r], [c, r + 1]);
                const hosts = [...(left ?? []), ...(right ?? [])];
                if (![...hosts, ...gap].every(([cc, rr]) => free(cc, rr)) || !rowOk(hosts) || !roomy(c0 + g / 2, r + 0.5)) continue;
                const a = left ? { p: hostAt(left), cell: [c0 - 1, r] } : { wall: 0 };
                const b = right ? { p: hostAt(right), cell: [c0 + g, r] } : { wall: W };
                gap.forEach(([cc, rr]) => { grid[rr][cc] = -1; });
                propAt.push([c0 + g / 2, r + 0.5]);
                vineSpots.push({ strung: true, a, b, r });
            } else {
                // Hanging: the block sits in rows 3–6 (3–5 with a chandelier, which needs more room).
                const c = Math.floor(this.rand() * W);
                const chand = hangIntro || this.rand() < chandelierChance;
                const bomb = chand && D >= HANGBOMB_FROM && (hangIntro || this.rand() < HANGBOMB_CHANCE);
                const r = 3 + Math.floor(this.rand() * (bomb ? ROWS - 9 : chand ? ROWS - 7 : ROWS - 6));
                const shapes = [[[c, r], [c + 1, r]], [[c, r], [c + 1, r], [c, r - 1], [c + 1, r - 1]], [[c - 1, r], [c, r], [c + 1, r]],
                    [[c, r], [c + 1, r], [c + 1, r - 1]], [[c - 1, r], [c, r], [c - 1, r - 1]], [[c - 1, r], [c, r], [c + 1, r], [c, r - 1]],
                    [[c, r], [c, r - 1], [c + 1, r - 1]]];
                const cells = shapes[Math.floor(this.rand() * shapes.length)];
                // Room below: two cells for the vine and, for a chandelier, one for its little
                // block plus a clear one under it, so it lands with a thump.
                const hang = [[c, r + 1], [c, r + 2]], lamp = chand ? [[c, r + 3]] : [];
                const drop = chand ? [[c, r + 4]] : [];
                // A hanging bomb gets something to land on: a short block right under the drop.
                const side = this.rand() < 0.5 ? -1 : 1;
                const target = !bomb ? [] : (c + side < 0 || c + side >= W) ? [[c, r + 5]] : [[c, r + 5], [c + side, r + 5]];
                if (![...cells, ...hang, ...lamp, ...drop, ...target].every(([cc, rr]) => free(cc, rr)) || !rowOk(cells) || (target.length && !rowOk(target)) || !roomy(c + 0.5, r + 2)) continue;
                const p = hostAt(cells);
                if (target.length) hostAt(target).target = true;
                [...hang, ...lamp, ...drop].forEach(([cc, rr]) => { grid[rr][cc] = -1; });
                propAt.push([c + 0.5, r + 2]);
                vineSpots.push({ p, c, r, lamp, bomb });
            }
            i++;
        }
        // Seesaws: a bar of 3 or 4 in open space, with a free row above and below so it can tip.
        for (let i = 0, tries = 0; i < seesaws && tries < 80; tries++) {
            const L = this.rand() < 0.5 ? 3 : 4, c = Math.floor(this.rand() * (W - L + 1)), r = 2 + Math.floor(this.rand() * (ROWS - 4));
            const cells = [], room = [];
            for (let k = 0; k < L; k++) { cells.push([c + k, r]); room.push([c + k, r - 1], [c + k, r + 1]); }
            if (![...cells, ...room].every(([cc, rr]) => free(cc, rr)) || !rowOk(cells) || !roomy(c + L / 2, r + 0.5)) continue;
            plan.push({ cells, kind: 'pinned', tilt: 0, dx: 0, dy: 0, wantsGap: false, seesaw: true });
            cells.forEach(([cc, rr]) => { grid[rr][cc] = plan.length; });
            room.forEach(([cc, rr]) => { grid[rr][cc] = -1; });
            filled += L;
            propAt.push([c + L / 2, r + 0.5]);
            i++;
        }
        for (let i = 0, tries = 0; i < windmills && tries < 80; tries++) {
            const c = Math.floor(this.rand() * (W - 1)), r = Math.floor(this.rand() * (ROWS - 1));
            const cells = [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]];
            if (!cells.every(([cc, rr]) => free(cc, rr)) || !roomy(c + 1, r + 1)) continue;
            propAt.push([c + 1, r + 1]);
            cells.forEach(([cc, rr]) => { grid[rr][cc] = -1; });
            this.addWindmill(c + 1, -(r + 1 + TOP_ROW));
            i++;
        }
        for (let tries = 0; tries < 2500 && filled < target; tries++) {
            // Chunky first: until about half the target is filled, only 4+ cell shapes are placed,
            // so big pieces get room before small ones scatter. Then anything fills the gaps.
            const chunky = filled < target * 0.55 && tries < 1500;
            const pool = chunky ? CHUNKY : SHAPE_VARIANTS;
            const poolTotal = chunky ? chunkyTotal : total;
            let pick = this.rand() * poolTotal, shape = pool[0];
            for (const sh of pool) { if ((pick -= weight(sh)) <= 0) { shape = sh; break; } }
            if ((used[shape.canon] ?? 0) >= (shape.size === 1 ? 3 : 2)) continue;
            const wantsGap = this.rand() < style.gap;
            // Deeper down a piece tries a few spots and takes the one that hugs its neighbours
            // most, so L, T and S shapes tuck into each other's notches.
            const snug = !wantsGap && this.rand() < Math.min(0.85, 0.15 + D * 0.025 + (styleName === 'packed' ? 0.2 : 0));
            let cells = null, bestHug = -1;
            for (let k = 0; k < (snug ? 8 : 1); k++) {
                const col = Math.floor(this.rand() * W), row = Math.floor(this.rand() * ROWS);
                const cand = shape.c.map(([c, r]) => [col + c, row + r]);
                if (!cand.every(([c, r]) => free(c, r)) || !rowOk(cand)) continue;
                if (sameShapeTouching(cand, shape.canon)) continue;
                if (wantsGap && touchesOther(cand)) continue;
                const hug = snug ? hugs(cand) : 0;
                if (hug > bestHug) { bestHug = hug; cells = cand; }
            }
            if (!cells) continue;
            used[shape.canon] = (used[shape.canon] ?? 0) + 1;
            plan.push({ cells, kind: 'pinned', tilt: 0, dx: 0, dy: 0, wantsGap, canon: shape.canon });
            cells.forEach(([c, r]) => { grid[r][c] = plan.length; });
            filled += cells.length;
        }

        // Jello shows up here and there: often none, usually one, sometimes two (a jelly zone, two or three).
        if (has('jelly') || this.rand() < spec.jello) {
            const count = has('jelly') ? 2 + (this.rand() < 0.5 ? 1 : 0) : 1 + (this.rand() < Math.min(0.6, (D - 6) * 0.06) ? 1 : 0);
            // Jelly comes in small, medium and large, so a zone with a few of them mixes sizes.
            // The very first one (depth 5) stays small.
            const pool = plan.filter((p) => p.cells.length <= 6 && !p.cup && !p.vine && !p.seesaw && !p.target && p.kind === 'pinned');
            for (let i = 0; i < count && pool.length; i++) {
                const r = this.rand();
                const want = D <= 5 ? 2 : r < 0.38 ? 1.5 : r < 0.72 ? 3.5 : 5.5;
                let best = 0, bestD = Infinity;
                pool.forEach((p, k) => { const d = Math.abs(p.cells.length - want) + this.rand() * 0.9; if (d < bestD) { bestD = d; best = k; } });
                pool.splice(best, 1)[0].kind = 'jello';
            }
        }

        // Grey blocks (deeper down): a few small pieces become unbreakable bumpers. Never more
        // than four, and never in the top two rows, so they can't form a lid over everything.
        const greys = s.relaxed ? 0 : Math.min(GREY_PIECES, spec.neutral + (has('greymaze') ? 2 : 0));
        if (greys) {
            const pool = plan.filter((p) => p.kind === 'pinned' && !p.cup && !p.seesaw && !p.target && p.cells.length <= 4 && Math.min(...p.cells.map(([, r]) => r)) >= 2);
            for (let i = 0; i < greys && pool.length > 2; i++) {
                pool.splice(Math.floor(this.rand() * pool.length), 1)[0].kind = 'neutral';
            }
        }

        // Some pinned blocks become loose ones resting on a pinned block below.
        const solidBelow = (p) => p.cells.some(([c, r]) => {
            const g = r + 1 < ROWS ? grid[r + 1][c] : 0;
            return g > 0 && plan[g - 1] !== p && (plan[g - 1].kind === 'pinned' || plan[g - 1].kind === 'neutral');
        });
        const wantLoose = Math.round(plan.length * (has('tower') ? Math.min(0.5, spec.loose * style.loose * 1.3) : Math.min(D >= 20 ? 0.46 : 0.4, spec.loose * style.loose)));
        for (let i = 0, made = 0; i < plan.length * 3 && made < wantLoose; i++) {
            const p = plan[Math.floor(this.rand() * plan.length)];
            // One-square blocks never rest loose: on the floor they'd be too hard to hit.
            if (p.kind !== 'pinned' || p.cup || p.vine || p.seesaw || p.cells.length === 1 || !solidBelow(p)) continue;
            p.kind = 'loose';
            made += 1;
            // Blocks next to a neighbour start leaning on it; the settle pass lets them find their rest.
            const top = Math.min(...p.cells.map(([, r]) => r));
            const topCells = p.cells.filter(([, r]) => r === top);
            const side = [-1, 1].find((dc) => topCells.some(([c]) => grid[top]?.[c + dc] > 0 && !p.cells.some(([x, y]) => x === c + dc && y === top)));
            if (side) p.tilt = -side * style.lean * (0.6 + 0.8 * this.rand());
        }

        // Free-standing pinned blocks in airy layouts sit a little off the grid.
        for (const p of plan) {
            if (p.kind === 'loose' || !p.wantsGap || this.rand() >= style.jitter) continue;
            p.dx = (this.rand() - 0.5) * 0.36;
            p.dy = (this.rand() - 0.5) * 0.24;
        }

        // Where the mushrooms grow: about half off a side wall, the rest off the side or top
        // of a fixed block (never a resting or jelly one), always into an empty cell.
        const mushSpots = [];
        const SIDES = [[-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2], [0, -1, 0]];
        for (let i = 0; i < mushrooms; i++) {
            let spot = null;
            if (this.rand() < 0.5) {
                const hosts = plan.filter((p) => (p.kind === 'pinned' || p.kind === 'neutral') && !p.cup && !p.seesaw);
                for (let tries = 0; tries < 30 && hosts.length && !spot; tries++) {
                    const p = hosts[Math.floor(this.rand() * hosts.length)];
                    const [c, r] = p.cells[Math.floor(this.rand() * p.cells.length)];
                    const [dc, dr, dir] = SIDES[Math.floor(this.rand() * 3)];
                    if (!free(c + dc, r + dr) || !roomy(c + dc + 0.5, r + dr + 0.5)) continue;
                    spot = { p, c, r, dc, dr, dir, cell: [c + dc, r + dr] };
                }
            }
            for (let tries = 0; tries < 40 && !spot; tries++) {
                const right = this.rand() < 0.5, c = right ? W - 1 : 0;
                const r = Math.floor(this.rand() * ROWS);
                if (!free(c, r) || !roomy(c + 0.5, r + 0.5)) continue;
                spot = { p: null, c, r, dir: right ? Math.PI / 2 : -Math.PI / 2, right, cell: [c, r] };
            }
            if (!spot) continue;
            grid[spot.cell[1]][spot.cell[0]] = -1;
            propAt.push([spot.cell[0] + 0.5, spot.cell[1] + 0.5]);
            mushSpots.push(spot);
        }

        // Where bombs sit: an empty cell snug among blocks, so the burst has plenty to hit.
        const bombSpots = [];
        if (bombs) {
            const around = (c, r) => {
                const ids = new Set();
                for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
                    const g = grid[r + dr]?.[c + dc];
                    if (g > 0 && plan[g - 1].kind !== 'neutral') ids.add(g);
                }
                return ids.size;
            };
            const spots = [];
            for (let r = 1; r < ROWS - 1; r++) for (let c = 0; c < W; c++) if (free(c, r)) spots.push({ c, r, n: around(c, r) });
            spots.sort((a, b) => b.n - a.n || this.rand() - 0.5);
            for (let i = 0; i < bombs; i++) {
                // The first bomb goes in one of the best few spots; a second anywhere snug.
                // We'd like room above for the fuse, but we'll settle for beside a block.
                const open = spots.filter((o) => free(o.c, o.r));
                let pool = open.filter((o) => o.n >= 2 && roomy(o.c + 0.5, o.r + 0.5) && free(o.c, o.r - 1));
                if (!pool.length) pool = open.filter((o) => o.n >= 2 && roomy(o.c + 0.5, o.r + 0.5));
                if (!pool.length) pool = open.filter((o) => o.n >= 2);
                if (!pool.length) pool = open.filter((o) => o.n >= 1);
                if (!pool.length) break;
                const pick = i === 0 ? pool[Math.floor(this.rand() * Math.min(3, pool.length))] : pool[Math.floor(this.rand() * pool.length)];
                grid[pick.r][pick.c] = -1;
                propAt.push([pick.c + 0.5, pick.r + 0.5]);
                bombSpots.push(pick);
            }
        }

        // Numbers. We work out the zone's total, then share it out by size, so bigger blocks
        // always get bigger numbers and a lone square is never a slog.
        const grow = multishotGrowth(s.volley) * hpScale(D) * zoneTrim(D) * (s.relaxed ? RELAXED_HP : 1);   // deeper zones and multishot
        let zoneHp = 0, weights = 0;
        for (const p of plan) {
            const t = this.rand();
            const own = (spec.lo + (spec.hi - spec.lo) * t * t) * (0.6 + 0.4 * p.cells.length) * grow;
            zoneHp += p.kind === 'jello' ? own * 0.5 : own;
            // Size counts for more than size alone (n^1.4), with a little variety (±10%).
            // Only big blocks can be the extra-tough one.
            p.w = p.cells.length ** 1.4 * (0.9 + 0.2 * this.rand());
            if (p.cells.length >= 4 && this.rand() < spec.tough) p.w *= 1.3 + this.rand() * 0.3;
            weights += p.w * (p.kind === 'jello' ? 0.5 : p.kind === 'loose' ? 0.8 : 1);
        }
        // No runaway block: none holds more than twice the next biggest.
        const byW = [...plan].sort((a, b) => b.w - a.w);
        if (byW.length >= 2 && byW[0].w > byW[1].w * 2) byW[0].w = byW[1].w * 2;
        // Biggest block gets the biggest share, so a small piece never outnumbers a bigger one.
        // Jelly keeps half (it's soft) and resting blocks a bit less (they can roll somewhere awkward).
        const shares = plan.map((p) => zoneHp * p.w / weights).sort((a, b) => b - a);
        [...plan].sort((a, b) => b.cells.length - a.cells.length || b.w - a.w)
            .forEach((p, k) => { p.hp = shares[k] * (p.kind === 'jello' ? 0.5 : p.kind === 'loose' ? 0.8 : 1); });
        for (const p of plan) {
            const hp = p.hp;
            p.block = this.addBlock(p.cells.map(([c, r]) => [c, r + TOP_ROW]), Math.max(1, Math.round(hp)), p.kind, p.tilt, p.dx, p.dy);
            if (p.cup) p.block.cup = true;
            if (p.seesaw) this.makeSeesaw(p.block);
        }
        // A gold block (from depth 12; always the first time): pop it for a bonus stage next.
        if (!s.relaxed && D >= GOLD_FROM && (D === GOLD_FROM || this.rand() < GOLD_CHANCE)) {
            const pool = plan.filter((p) => p.kind === 'pinned' && p.block && !p.cup && !p.vine && !p.seesaw && !p.target
                && p.cells.length <= 3 && !mushSpots.some((m) => m.p === p));
            if (pool.length) { const g = pool[Math.floor(this.rand() * pool.length)]; g.gold = true; g.block.gold = true; }
        }
        // From depth 8, a block or two start the zone hanging crooked from one nail, as if
        // something already knocked them (never one that holds something else up).
        if (!s.relaxed && D >= 8) {
            const n = D < 15 ? (this.rand() < 0.5 ? 1 : 0) : 1 + (this.rand() < 0.4 ? 1 : 0);
            const pool = plan.filter((p) => p.kind === 'pinned' && p.block && !p.cup && !p.vine && !p.seesaw && !p.target && !p.gold
                && p.cells.length >= 2 && p.block.nails?.length === 2 && !mushSpots.some((m) => m.p === p));
            for (let i = 0; i < n && pool.length; i++) {
                const b = pool.splice(Math.floor(this.rand() * pool.length), 1)[0].block;
                b.nails.splice(Math.floor(this.rand() * 2), 1);
                this.hang(b);
            }
        }
        for (const b of bombSpots) this.addBomb(b.c + 0.5, -(b.r + TOP_ROW + 0.5));
        for (const v of vineSpots) {
            if (v.strung) {
                // Tied to the side of a block (face -1 left, +1 right), or to a wall.
                const end = (e, face) => {
                    if (e.wall != null) return { x: e.wall, y: -(v.r + TOP_ROW + 0.5) };
                    const b = e.p.block, i = e.p.cells.findIndex(([c, r]) => c === e.cell[0] && r === e.cell[1]);
                    return { block: b, lx: b.cells[i][0] + face * 0.5, ly: b.cells[i][1] };
                };
                this.addVine(end(v.a, 1), end(v.b, -1));
                continue;
            }
            const b = v.p.block, i = v.p.cells.findIndex(([c, r]) => c === v.c && r === v.r);
            let lamp = null;
            if (v.lamp.length) {
                // A little one-square block with no nails, numbered like the zone's small blocks.
                const small = plan.filter((p) => p.block && p.cells.length <= 2 && !p.block.neutral).map((p) => p.block.hp0 / p.cells.length).sort((a, b) => a - b);
                const hp = Math.max(2, Math.round(small.length ? small[Math.floor(small.length / 2)] : 3 * hpScale(D)));
                lamp = this.addBlock(v.lamp.map(([c, r]) => [c, r + TOP_ROW]), hp, 'loose');
                lamp.mini = VINE_LAMP_SIZE;
                if (v.bomb) { lamp.neutral = true; lamp.bomb = true; lamp.taps = 0; lamp.lit = 0; }   // no number: it's a bomb
                this.shapeBlock(lamp);
            }
            this.addVine({ block: b, lx: b.cells[i][0], ly: b.cells[i][1] - 0.5 }, null, lamp);
        }
        for (const m of mushSpots) {
            if (!m.p) { this.addMushroom(null, m.right ? W : 0, -(m.r + TOP_ROW + 0.5), m.dir); continue; }
            // The cell's centre in the block's own space, nudged out to the face it grows from.
            const b = m.p.block, i = m.p.cells.findIndex(([c, r]) => c === m.c && r === m.r);
            this.addMushroom(b, b.cells[i][0] + m.dc * 0.5, b.cells[i][1] - m.dr * 0.5, m.dir);
        }

        // Two +1 pickups in open cells that are open above too, so a ball can reach them,
        // and never close together.
        let open = [];
        grid.forEach((row, r) => row.forEach((g, c) => { if (g === 0 && (r === 0 || grid[r - 1][c] === 0)) open.push([c, r]); }));
        let placed = 0;
        if (s.relaxed) open = [];                // Relaxed: no rings
        if (cupPrize && !s.relaxed) {
            this.addPickup(cupPrize[0], -(cupPrize[1] + TOP_ROW));
            open = open.filter(([cc, rr]) => Math.hypot(cc + 0.5 - cupPrize[0], rr + 0.5 - cupPrize[1]) >= MIN_PICKUP_GAP);
            placed = 1;
        }
        for (let i = placed; i < 2 && open.length; i++) {
            const [c, r] = open[Math.floor(this.rand() * open.length)];
            this.addPickup(c + 0.5, -(r + TOP_ROW + 0.5));
            open = open.filter(([cc, rr]) => Math.hypot(cc - c, rr - r) >= MIN_PICKUP_GAP);
        }

        // Let loose blocks settle before the zone is shown. Nothing scores while this runs.
        s.quiet = true;
        for (let i = 0; i < PRESETTLE_STEPS; i++) {
            this.step();
            if (i > 30 && this.settled()) break;
        }
        s.quiet = false;
        this.events.length = 0;
        // Vines start the zone at rest.
        for (const id in s.props) {
            const pr = s.props[id];
            if (pr.kind !== 'vine') continue;
            pr.calm = VINE_CALM_STEPS;        // so the first check (which also notes where it lies) puts it to sleep
            pr.tick = VINE_CHECK_EVERY - 1;
            this.restVine(pr, () => []);
        }
        // Mushrooms start the zone still, not mid-wobble from the settling.
        for (const id in s.props) {
            const pr = s.props[id];
            if (pr.kind !== 'mushroom' || pr.falling) continue;
            const body = this.world.getRigidBody(pr.body);
            const hostA = pr.host == null ? 0 : this.world.getRigidBody(s.blocks[pr.host].body).rotation();
            body.setRotation(hostA + pr.rel, true);
            body.setAngvel(0, true);
            body.setLinvel({ x: 0, y: 0 }, true);
        }

        // Zone 3 is where resting blocks are introduced: make sure at least one survived settling.
        if (s.depth === 3 && !Object.values(s.blocks).some((b) => b.loose) && (s.retries = (s.retries ?? 0) + 1) < 8) {
            for (const id in s.blocks) this.removeBlock(s.blocks[id], false);
            this.events.length = 0;
            s.depth -= 1;
            this.genZone();
            return;
        }
        s.retries = 0;
        if (D > 1) this.gain(zoneBonus(D), W / 2, -2.5);
        if (s.pendingPar > 0) { this.gain(s.pendingPar, W / 2, -3.3); this.events.push({ t: 'par', n: s.pendingPar }); }
        s.pendingPar = 0;
        s.zoneHp0 = this.hpLeft();
        // How much this zone's numbers are scaled up; block colours divide it back out,
        // so every zone keeps the full range of colours and patterns.
        s.tierScale = hpScale(D) * multishotGrowth(s.volley);
        s.par = s.relaxed ? null : Math.max(3, Math.min(30, Math.round(s.zoneHp0 / (parHpPerShot(D) * s.volley))));
        s.zoneShots = 0;

    }

    addPickup(x, y) {
        const { R, world, s } = this;
        const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y));
        const c = world.createCollider(
            R.ColliderDesc.ball(0.26).setSensor(true)
                .setCollisionGroups(groups(G.PICKUP, G.BALL))
                .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
        const id = s.nextId++;
        s.pickups[id] = { id, body: body.handle, col: c.handle, x, y };
        s.owner[c.handle] = { t: 'pickup', id };
    }

    collectPickup(id) {
        const { world, s } = this;
        const pk = s.pickups[id];
        if (!pk) return;
        world.removeRigidBody(world.getRigidBody(pk.body));
        delete s.owner[pk.col];
        delete s.pickups[id];
        this.gain(1, pk.x, pk.y);
    }

    // ---------- props ----------

    // A vine is a chain of small links. It hangs from a block or is strung between two points
    // with a little slack. Each end is { block, lx, ly } on a block or { x, y } on a wall.
    // Only balls touch the links; snap one and whatever's no longer held falls and fades.
    addVine(endA, endB, lamp) {
        const { R, world, s } = this;
        const id = s.nextId++;
        // Each end is a little pin that follows its block around (see updateVines). The vine
        // never pulls on the block itself, so both can come to rest.
        const ends = [endA, endB].filter(Boolean).map((e, side) => {
            const end = e.block ? { side, host: e.block.id, lx: e.lx, ly: e.ly, alive: true } : { side, host: null, alive: true };
            const at = e.block ? this.vineEndPoint(end) : { x: e.x, y: e.y };
            const desc = e.block ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.fixed();
            end.pin = world.createRigidBody(desc.setTranslation(at.x, at.y)).handle;
            return end;
        });
        const endBody = (e) => world.getRigidBody(e.pin);
        const endLocal = () => ({ x: 0, y: 0 });
        const endWorld = (e) => endBody(e).translation();
        const A = endWorld(ends[0]);
        // Where the joints go: straight down for a hanging vine; for a strung one, along a
        // shallow curve whose length takes up the slack, so it starts out sagging.
        let n, len, pts;
        if (ends[1]) {
            const B = endWorld(ends[1]), dist = Math.hypot(B.x - A.x, B.y - A.y);
            const length = dist * VINE_SLACK;
            n = Math.max(3, Math.round(length / VINE_STRUNG_LEN));
            const sag = Math.sqrt(3 * dist * (length - dist) / 8);
            const curve = [];
            for (let i = 0; i <= 64; i++) {
                const t = i / 64;
                curve.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t - sag * 4 * t * (1 - t) });
            }
            const acc = [0];
            for (let i = 1; i < curve.length; i++) acc.push(acc[i - 1] + Math.hypot(curve[i].x - curve[i - 1].x, curve[i].y - curve[i - 1].y));
            len = acc[acc.length - 1] / n;
            pts = [];
            for (let k = 0, j = 0; k <= n; k++) {
                const want = len * k;
                while (j < acc.length - 2 && acc[j + 1] < want) j++;
                const u = Math.min(1, (want - acc[j]) / (acc[j + 1] - acc[j] || 1));
                pts.push({ x: curve[j].x + (curve[j + 1].x - curve[j].x) * u, y: curve[j].y + (curve[j + 1].y - curve[j].y) * u });
            }
        } else {
            n = VINE_LINKS; len = VINE_LINK_LEN;
            pts = Array.from({ length: n + 1 }, (_, k) => ({ x: A.x, y: A.y - len * k }));
        }
        const pr = { id, kind: 'vine', ends, n, len, links: [], debris: [], bodies: ends.map((e) => e.pin), cols: [], lamp: lamp?.id ?? null };
        // A link's near end is its local (0, +len/2); it points along local -y.
        let prev = endBody(ends[0]), prevAnchor = endLocal(ends[0]);
        for (let i = 0; i < n; i++) {
            const p0 = pts[i], p1 = pts[i + 1];
            const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
                .setTranslation((p0.x + p1.x) / 2, (p0.y + p1.y) / 2).setRotation(Math.atan2(p1.x - p0.x, p0.y - p1.y))
                .setLinearDamping(0.6).setAngularDamping(1.2));
            const col = world.createCollider(R.ColliderDesc.cuboid(0.09, len / 2).setDensity(0.4)
                .setRestitution(0.5).setFriction(0.3).setCollisionGroups(groups(G.PROP, G.BALL)), body);
            const joint = world.createImpulseJoint(R.JointData.revolute(prevAnchor, { x: 0, y: len / 2 }), prev, body, true);
            joint.setContactsEnabled(false);
            s.owner[col.handle] = { t: 'vine', id, lid: i };
            pr.links.push({ lid: i, body: body.handle, col: col.handle, hp: VINE_LINK_HP });
            pr.bodies.push(body.handle); pr.cols.push(col.handle);
            prev = body; prevAnchor = { x: 0, y: -len / 2 };
        }
        if (ends[1]) {
            world.createImpulseJoint(R.JointData.revolute(prevAnchor, endLocal(ends[1])), prev, endBody(ends[1]), true).setContactsEnabled(false);
        }
        if (lamp) {
            lamp.hung = id;
            const lampBody = world.getRigidBody(lamp.body);
            lampBody.setGravityScale(VINE_LAMP_FALL, true);   // light while it hangs, so its block doesn't sag
            const top = Math.max(...lamp.cells.map(([, y]) => y)) + 0.5;
            lampBody.setTranslation({ x: A.x, y: A.y - len * n - top * lamp.scale }, true);
            world.createImpulseJoint(R.JointData.revolute(prevAnchor, { x: 0, y: top * lamp.scale }), prev, lampBody, true);
        }
        s.props[id] = pr;
        return pr;
    }

    // A ball hit link `lid` of vine `id`.
    hitVine(id, lid, n) {
        const pr = this.s.props[id];
        if (!pr) return;
        const i = pr.links.findIndex((l) => l.lid === lid);
        if (i < 0) return;
        const link = pr.links[i];
        link.hp -= n;
        for (const l of pr.links) this.world.getRigidBody(l.body).wakeUp();   // it may have been put to rest
        const p = this.world.getRigidBody(link.body).translation();
        if (link.hp > 0) { this.events.push({ t: 'vinehit', id, lid, x: p.x, y: p.y }); return; }
        this.events.push({ t: 'vinesnap', id, lid, x: p.x, y: p.y });
        this.world.removeRigidBody(this.world.getRigidBody(link.body));
        delete this.s.owner[link.col];
        pr.bodies = pr.bodies.filter((h) => h !== link.body);
        pr.cols = pr.cols.filter((h) => h !== link.col);
        pr.links.splice(i, 1);
        this.dropLooseLinks(pr);
        this.wakeLoose();
    }

    // Links still joined to a living end stay; the rest fall, and a hung block with them.
    dropLooseLinks(pr) {
        const { world, s } = this;
        const have = new Set(pr.links.map((l) => l.lid)), held = new Set();
        const [a, b] = pr.ends;
        if (a.alive) for (let i = 0; have.has(i); i++) held.add(i);
        if (b?.alive) for (let i = pr.n - 1; have.has(i); i--) held.add(i);
        for (const l of pr.links.filter((x) => !held.has(x.lid))) {
            // Fallen bits land on blocks but balls ignore them.
            world.getCollider(l.col).setCollisionGroups(groups(G.LOOSE, G.BLOCK | G.WALL));
            world.getRigidBody(l.body).wakeUp();
            delete s.owner[l.col];
            pr.debris.push({ ...l, t: 0 });
        }
        pr.links = pr.links.filter((x) => held.has(x.lid));
        if (pr.lamp != null && !held.has(pr.n - 1)) {
            if (s.blocks[pr.lamp]) {
                s.blocks[pr.lamp].hung = null;
                if (s.blocks[pr.lamp].bomb) this.lightBlockBomb(s.blocks[pr.lamp], HANGBOMB_DROP_FUSE);   // it bursts where it lands
                const lamp = world.getRigidBody(s.blocks[pr.lamp].body);
                lamp.setGravityScale(BLOCK_FALL, true);
                lamp.wakeUp();
            }
            pr.lamp = null;
        }
    }

    updateVines() {
        const { world, s } = this;
        let balls = null;    // ball positions and velocities, read once per step and only if a vine needs them
        const ballsAt = () => (balls ??= s.balls.map((b) => {
            const body = world.getRigidBody(b.body);
            if (!body) return null;
            const t = body.translation(), v = body.linvel();
            return { x: t.x, y: t.y, vx: v.x, vy: v.y };
        }).filter(Boolean));
        for (const id in s.props) {
            const pr = s.props[id];
            if (pr.kind !== 'vine') continue;
            for (const e of pr.ends) {
                if (e.host == null || !e.alive) continue;
                if (!s.blocks[e.host]) {
                    // Its block popped: the pin goes, and whatever it held falls.
                    e.alive = false;
                    world.removeRigidBody(world.getRigidBody(e.pin));
                    pr.bodies = pr.bodies.filter((h) => h !== e.pin);
                    this.dropLooseLinks(pr);
                    continue;
                }
                // Follow the block (it may swing, fall, or shrink as it wears down). Only when it
                // has visibly moved, so a still vine can stay at rest; when it has, the vine wakes.
                if (world.getRigidBody(s.blocks[e.host].body).isSleeping() && s.blocks[e.host].scale === e.k) continue;
                e.k = s.blocks[e.host].scale;
                const pin = world.getRigidBody(e.pin), at = this.vineEndPoint(e), t = pin.translation();
                if (Math.abs(at.x - t.x) + Math.abs(at.y - t.y) > VINE_PIN_SLOP) {
                    pin.setNextKinematicTranslation(at);
                    this.wakeVine(pr);
                }
            }
            this.restVine(pr, ballsAt);
            for (let i = pr.debris.length - 1; i >= 0; i--) {
                const d = pr.debris[i];
                if (++d.t < VINE_DEBRIS_STEPS) continue;
                world.removeRigidBody(world.getRigidBody(d.body));
                pr.bodies = pr.bodies.filter((h) => h !== d.body);
                pr.cols = pr.cols.filter((h) => h !== d.col);
                pr.debris.splice(i, 1);
            }
        }
    }

    wakeVine(pr) {
        if (!pr.links.length || !this.world.getRigidBody(pr.links[0].body).isSleeping()) return;
        for (const l of pr.links) this.world.getRigidBody(l.body).wakeUp();
        pr.calm = 0;
    }

    // Where a vine end tied to a block is now: its spot on the block, turned and scaled with it.
    vineEndPoint(e) {
        const b = this.s.blocks[e.host], body = this.world.getRigidBody(b.body);
        const t = body.translation(), a = body.rotation(), k = b.scale, c = Math.cos(a), sn = Math.sin(a);
        return { x: t.x + (e.lx * c - e.ly * sn) * k, y: t.y + (e.lx * sn + e.ly * c) * k };
    }

    // Vines sleep until something happens: a ball passes close (its breeze sways them), hits
    // them, or their block moves. Once a vine's been still for a moment, it goes back to sleep.
    restVine(pr, ballsAt) {
        const { world, s } = this;
        if (!pr.links.length) return;
        const box = pr.box;
        const near = box && s.balls.length ? ballsAt().filter((t) => t.x > box[0] && t.x < box[1] && t.y > box[2] && t.y < box[3]) : [];
        // A vine's links share one island, so one link tells whether it's asleep.
        if (world.getRigidBody(pr.links[0].body).isSleeping()) {
            if (!near.length) return;
            this.wakeVine(pr);
        }
        if (near.length) this.stirVine(pr, near);
        // Awake: every few steps, note where it is and see whether it has settled down.
        if ((pr.tick = ((pr.tick ?? 0) + 1) % VINE_CHECK_EVERY) !== 0) return;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, calm = true;
        for (const l of pr.links) {
            const b = world.getRigidBody(l.body), t = b.translation(), v = b.linvel();
            if (Math.abs(v.x) + Math.abs(v.y) + Math.abs(b.angvel()) >= VINE_STILL) calm = false;
            if (t.x < x0) x0 = t.x; if (t.x > x1) x1 = t.x; if (t.y < y0) y0 = t.y; if (t.y > y1) y1 = t.y;
        }
        pr.box = [x0 - VINE_WAKE, x1 + VINE_WAKE, y0 - VINE_WAKE, y1 + VINE_WAKE];
        if (!calm || near.length) { pr.calm = 0; return; }
        if ((pr.calm = (pr.calm ?? 0) + VINE_CHECK_EVERY) < VINE_CALM_STEPS) return;
        for (const l of pr.links) world.getRigidBody(l.body).sleep();
        if (pr.lamp != null && s.blocks[pr.lamp]) world.getRigidBody(s.blocks[pr.lamp].body).sleep();   // its chandelier rests too
        pr.calm = 0;
    }

    // A ball rushing past pushes the nearest links a little the way it's going: a gentle
    // sway, strongest right next to the ball.
    stirVine(pr, balls) {
        for (const l of pr.links) {
            const b = this.world.getRigidBody(l.body), t = b.translation();
            let ix = 0, iy = 0;
            for (const ball of balls) {
                const d = Math.hypot(ball.x - t.x, ball.y - t.y);
                if (d >= VINE_WIND_REACH) continue;
                const f = VINE_WIND * (1 - d / VINE_WIND_REACH);
                ix += ball.vx * f; iy += ball.vy * f;
            }
            if (!ix && !iy) continue;
            const v = b.linvel();
            if (Math.abs(v.x) + Math.abs(v.y) > VINE_WIND_MAX) continue;    // a breeze, never a whip
            const m = b.mass();
            b.applyImpulse({ x: ix * m, y: iy * m }, true);
        }
    }

    // Topple tower: a tower or two stacked the way a kid stacks blocks, pillars and planks with
    // something on top. The blocks have no numbers and don't break; you knock them over, and
    // each one that tips or drops pays (checkTowers).
    addTowers() {
        const pick = () => TOWER_HP[Math.floor(this.rand() * TOWER_HP.length)];
        const add = (cells) => { const b = this.addBlock(cells, pick(), 'loose'); b.tower = true; b.home = null; };
        // One tower: `stories` levels of two pillars and a plank, `w` cells wide, on row `floor`.
        const build = (c, w, stories, floor = H - 1) => {
            for (let k = 0; k < stories; k++) {
                const h = this.rand() < 0.3 ? 3 : 2;
                const col = (x) => Array.from({ length: h }, (_, i) => [x, floor - i]);
                add(col(c));
                add(col(c + w - 1));
                add(Array.from({ length: w }, (_, i) => [c + i, floor - h]));      // the plank across
                floor -= h + 1;
                if (floor < 3) return;
            }
            const tops = [[[1, 0]], [[0, 0], [1, 0]], [[1, 0], [1, -1]], [[0, 0], [1, 0], [1, -1]], [[1, 0], [1, -1], [1, -2]]];
            const top = tops[Math.floor(this.rand() * tops.length)];
            const shift = w === 4 && this.rand() < 0.5 ? 1 : 0;
            add(top.map(([dx, dy]) => [c + dx + shift, floor + dy]));
        };
        // One to three towers, side by side with gaps, somewhere along the floor; now and then one
        // stands on a grey ledge, higher up.
        const plan = [];
        let room = W;
        for (let k = 0, n = 1 + Math.floor(this.rand() * 3); k < n; k++) {
            const w = this.rand() < 0.35 ? 4 : 3, need = w + (plan.length ? 1 : 0);
            if (room < need) break;
            plan.push(w); room -= need;
        }
        let c = Math.floor(this.rand() * (room + 1));
        for (const w of plan) {
            if (c + w > W) break;
            const ledge = plan.length < 3 && this.rand() < 0.25;
            let floor = H - 1;
            if (ledge) {
                floor = H - 4 - Math.floor(this.rand() * 3);
                const b = this.addBlock(Array.from({ length: w }, (_, i) => [c + i, floor + 1]), 1, 'neutral');
                for (const nail of b.nails) nail.hp = nail.hp0 = -1;      // the ledge stays put
            }
            const stories = plan.length === 1 ? 2 + Math.floor(this.rand() * 2) : ledge ? 1 + Math.floor(this.rand() * 2) : 1 + Math.floor(this.rand() * 3);
            build(c, w, stories, floor);                             // (a lone tower is always a tall one)
            c += w + 1 + (this.rand() < 0.4 && c + w + 2 + 3 <= W ? 1 : 0);
        }
    }

    checkTowers() {
        const { world, s } = this;
        if (s.quiet) return;
        for (const id in s.blocks) {
            const b = s.blocks[id];
            if (!b.tower || b.fell) continue;
            const body = world.getRigidBody(b.body), p = body.translation();
            b.home ??= p.y;                                          // where it stood once settled
            if (Math.abs(Math.sin(body.rotation())) < 0.5 && b.home - p.y < 0.8) continue;
            b.fell = true;
            this.events.push({ t: 'topple', id: b.id, x: p.x, y: p.y });
            this.gain(1, p.x, p.y + 0.8);
        }
    }

    // Mini golf: a little hill in the water, somewhere new each time, with the hole on top.
    // One outline is both what the ball rolls on and what gets drawn. A few ledges get in the
    // way (sometimes right over the hole), and a miss lands in the water.
    addGolf() {
        const { R, world, s } = this;
        const id = s.nextId++;
        const body = world.createRigidBody(R.RigidBodyDesc.fixed());
        const cols = [], rects = [];
        const rect = (x0, x1, y0, y1) => {          // a grey ledge from x0 to x1, y0 (top) to y1 (bottom)
            const hx = (x1 - x0) / 2, hy = (y0 - y1) / 2, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
            const c = world.createCollider(R.ColliderDesc.cuboid(hx, hy).setTranslation(x, y)
                .setRestitution(0.2).setFriction(0.6).setCollisionGroups(groups(G.PROP, G.BALL)), body);
            s.owner[c.handle] = { t: 'peg' };
            cols.push(c.handle); rects.push([x, y, hx, hy]);
        };
        const gx = 1.4 + this.rand() * (W - 2.8);                          // the hill's middle: anywhere along the bottom (its foot may run under the walls)
        // A hill shaped like a bell curve: a soft round top, sides that curve in, and long feet
        // flaring out under the water. Each side spreads a little differently, so no two match.
        const spread = [GOLF_SPREAD * (0.85 + this.rand() * 0.3), GOLF_SPREAD * (0.85 + this.rand() * 0.3)];
        // Its top levels off into a small flat spot where the hole sits.
        const domeY = (x) => {
            const d = Math.max(0, Math.abs(x - gx) - GOLF_FLAT) / spread[x < gx ? 0 : 1];
            return -H - 0.05 + (GOLF_HILL_H + 0.05) * Math.exp(-d * d);
        };
        const holeX = gx + (this.rand() * 2 - 1) * (GOLF_FLAT - GOLF_HOLE - 0.08);
        const top = domeY(holeX);
        const outline = [];                                                 // the dome as drawn, left foot to right foot
        for (let k = 0; k <= 48; k++) { const x = gx - GOLF_BASE + (2 * GOLF_BASE) * (k / 48); outline.push([x, domeY(x)]); }
        // What the ball rolls on: the same dome, with the hole a bowl dipped into it (hidden under
        // the dark oval that's drawn; a ball that drops in goes out of sight).
        const hill = outline.filter(([x]) => x < holeX - GOLF_HOLE);
        hill.push([holeX - GOLF_HOLE, domeY(holeX - GOLF_HOLE)]);
        for (let k = 0; k <= 10; k++) {
            const a = Math.PI + (k / 10) * Math.PI;
            hill.push([holeX + GOLF_HOLE * Math.cos(a), top - GOLF_BOWL_D + GOLF_HOLE + GOLF_HOLE * Math.sin(a)]);
        }
        hill.push([holeX + GOLF_HOLE, domeY(holeX + GOLF_HOLE)]);
        hill.push(...outline.filter(([x]) => x > holeX + GOLF_HOLE));
        const c = world.createCollider(R.ColliderDesc.polyline(new Float32Array(hill.flat()))
            .setRestitution(0.2).setFriction(0.6).setCollisionGroups(groups(G.PROP, G.BALL)), body);
        s.owner[c.handle] = { t: 'peg' };
        cols.push(c.handle);
        // Ledges up top, never over the hill's sides; and now and then a small one right over the
        // hole, so dropping straight down on it doesn't work.
        const x0 = gx - 1.1 * spread[0], x1 = gx + 1.1 * spread[1];        // the hill above the water
        const ledges = this.rand() < 0.5 ? [[0, 3.2, -6], [5.2, W, -8.5]] : [[5.8, W, -6], [0, 3.8, -8.5]];
        for (const [a, b, y] of ledges) if (x1 < a + 0.6 || x0 > b - 0.6) rect(a, b, y, y - 0.4);
        if (this.rand() < 0.6) {
            const bx = holeX + (this.rand() - 0.5) * 0.4;
            rect(bx - 0.55, bx + 0.55, top + 3.2, top + 2.85);
        }
        const bowlY = top - GOLF_BOWL_D;
        const hole = world.createCollider(R.ColliderDesc.ball(0.12).setTranslation(holeX, bowlY + 0.18).setSensor(true)
            .setCollisionGroups(groups(G.PICKUP, G.BALL)).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
        s.owner[hole.handle] = { t: 'hole', x: holeX, y: top };
        cols.push(hole.handle);
        const water = world.createCollider(R.ColliderDesc.cuboid(W / 2, GOLF_WATER_H / 2).setTranslation(W / 2, -H + GOLF_WATER_H / 2).setSensor(true)
            .setCollisionGroups(groups(G.PICKUP, G.BALL)).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
        s.owner[water.handle] = { t: 'water' };
        cols.push(water.handle);
        // Where the hill meets the water, for the leaves (they float round it; any landing on it slide off).
        const wu = Math.sqrt(Math.log((GOLF_HILL_H + 0.05) / (GOLF_WATER_H + 0.05)));
        s.props[id] = { id, kind: 'golf', x: 0, y: 0, rects, outline, peak: gx, waterline: [gx - wu * spread[0], gx + wu * spread[1]], hole: [holeX, top], holeW: GOLF_HOLE * 2,
            water: GOLF_WATER_H, bodies: [body.handle], cols };
    }

    // Hoops: three or four baskets scattered across the board, a few grey blocks to bank shots
    // off, and now and then a mushroom on a wall. A ball through a basket from above pays, once
    // per basket per ball, so one good ball can drop through two.
    addHoops() {
        const { R, world, s } = this;
        const n = 3 + (this.rand() < 0.4 ? 1 : 0), spots = [];
        for (let tries = 0; spots.length < n && tries < 200; tries++) {
            const x = 1.1 + this.rand() * (W - 2.2), y = -5 - this.rand() * 8.5;
            if (spots.some(([a, b]) => Math.hypot(a - x, (b - y) * 1.2) < 2.4)) continue;
            spots.push([x, y]);
        }
        for (const [x, y] of spots) {
            const id = s.nextId++;
            const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y));
            const cols = [];
            for (const dx of [-HOOP_HALF, HOOP_HALF]) {                 // the rim's two ends
                const c = world.createCollider(R.ColliderDesc.cuboid(0.06, 0.3).setTranslation(dx, -0.15)
                    .setRestitution(0.4).setFriction(0.2).setCollisionGroups(groups(G.PROP, G.BALL)), body);
                s.owner[c.handle] = { t: 'peg' };
                cols.push(c.handle);
            }
            const c = world.createCollider(R.ColliderDesc.cuboid(HOOP_HALF - 0.12, 0.08).setTranslation(0, -0.3).setSensor(true)
                .setCollisionGroups(groups(G.PICKUP, G.BALL)).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
            s.owner[c.handle] = { t: 'hoop', id };
            cols.push(c.handle);
            s.props[id] = { id, kind: 'hoop', x, y, half: HOOP_HALF, body: body.handle, bodies: [body.handle], cols };
        }
        // Grey blocks to bank off, away from the baskets.
        const SHAPES_BANK = [[[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0]], [[0, 0], [1, 0], [2, 0]]];
        let banks = 0;
        for (let tries = 0; banks < 2 + (this.rand() < 0.5 ? 1 : 0) && tries < 200; tries++) {
            const shape = SHAPES_BANK[Math.floor(this.rand() * SHAPES_BANK.length)];
            const c0 = Math.floor(this.rand() * (W - 1)), r0 = 3 + Math.floor(this.rand() * 10);
            const cells = shape.map(([dc, dr]) => [c0 + dc, r0 + dr]);
            if (cells.some(([c]) => c >= W)) continue;
            if (cells.some(([c, r]) => spots.some(([x, y]) => Math.hypot(c + 0.5 - x, -(r + 0.5) - y) < 1.5))) continue;
            if (cells.some(([c, r]) => Object.values(s.blocks).some((b) => b.cells.some(([bx, by]) => Math.abs(bx + b.anchor[0] - (c + 0.5)) < 1.5 && Math.abs(by + b.anchor[1] + (r + 0.5)) < 1.5)))) continue;
            const b = this.addBlock(cells, 1, 'neutral');
            for (const nail of b.nails) nail.hp = nail.hp0 = -1;           // they stay put
            banks++;
        }
        if (this.rand() < 0.5) {
            const right = this.rand() < 0.5, y = -(6 + Math.floor(this.rand() * 6)) - 0.5;
            if (!spots.some(([x, yy]) => Math.abs((right ? W : 0) - x) < 1.8 && Math.abs(yy - y) < 1.2)) this.addMushroom(null, right ? W : 0, y, right ? Math.PI / 2 : -Math.PI / 2);
        }
    }

    // The pachinko board: staggered nails, and pockets along the floor with thin posts between.
    // One prop holds it all (one fixed body), so it clears with the stage like any prop.
    addPachinko() {
        const { R, world, s } = this;
        const id = s.nextId++;
        const body = world.createRigidBody(R.RigidBodyDesc.fixed());
        const cols = [], pegs = [], rows = [], bumpers = [];
        // A spinner in the middle (a windmill: hit it and it spins, swatting the next balls), and
        // three springy bumpers dotted about; pegs make room for both.
        const spin = [W / 2, -2.8 - 2.5 * 1.5];      // between the third and fourth rows
        const spots = [];
        for (let row = 1; row < 7; row++) {
            const y = -2.8 - row * 1.5, odd = row % 2 === 1;
            for (let x = odd ? 1 : 0.5; x < W; x += 1) if (x > 0.6 && x < W - 0.6 && Math.hypot(x - spin[0], y - spin[1]) > 1.6) spots.push([x, y]);
        }
        while (bumpers.length < 3 && spots.length) {
            const [x, y] = spots.splice(Math.floor(this.rand() * spots.length), 1)[0];
            if (bumpers.some(([bx, by]) => Math.hypot(bx - x, by - y) < 2.4)) continue;
            bumpers.push([x, y]);
        }
        for (let row = 0; row < 8; row++) {
            const y = -2.8 - row * 1.5, odd = row % 2 === 1;
            for (let x = odd ? 1 : 0.5; x < W; x += 1) {
                if (!odd && (x < 0.6 || x > W - 0.6)) continue;      // not right against the walls
                if (Math.hypot(x - spin[0], y - spin[1]) < 1.05) continue;
                if (bumpers.some(([bx, by]) => bx === x && by === y)) continue;
                const c = world.createCollider(R.ColliderDesc.ball(PEG_R).setTranslation(x, y)
                    .setRestitution(0.5).setFriction(0.05)
                    .setCollisionGroups(groups(G.PROP, G.BALL)), body);
                s.owner[c.handle] = { t: 'peg', id, pid: pegs.length };
                cols.push(c.handle); pegs.push([x, y]); rows.push(row);
            }
        }
        bumpers.forEach(([x, y], bid) => {
            const c = world.createCollider(R.ColliderDesc.ball(BUMPER_R).setTranslation(x, y)
                .setRestitution(1.15).setFriction(0)
                .setCollisionGroups(groups(G.PROP, G.BALL)), body);
            s.owner[c.handle] = { t: 'bumper', id, bid };
            cols.push(c.handle);
        });
        const POST_H = 0.5;
        for (let i = 1; i < W; i++) {
            const c = world.createCollider(R.ColliderDesc.cuboid(0.05, POST_H).setTranslation(i, -H + POST_H)
                .setRestitution(0.3).setFriction(0.1).setCollisionGroups(groups(G.PROP, G.BALL)), body);
            s.owner[c.handle] = { t: 'peg' };
            cols.push(c.handle);
        }
        const pockets = [...PACHINKO_POCKETS];
        pockets.forEach((n, i) => {
            const c = world.createCollider(R.ColliderDesc.cuboid(0.4, 0.18).setTranslation(i + 0.5, -H + 0.25).setSensor(true)
                .setCollisionGroups(groups(G.PICKUP, G.BALL)).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
            s.owner[c.handle] = { t: 'pocket', n, i };
            cols.push(c.handle);
        });
        // lit: which pegs a ball has touched (they stay lit for the stage). rowPaid: rows lit end to end.
        s.props[id] = { id, kind: 'pachinko', x: 0, y: 0, pegs, rows, lit: pegs.map(() => 0), rowPaid: [], bumpers, postH: POST_H, pockets,
            pocketCols: cols.slice(-pockets.length), bodies: [body.handle], cols };
        this.addWindmill(spin[0], spin[1]);
    }

    // Pachinko: a peg a ball touches lights up and stays lit. Light every peg in a row and the row
    // pays a shot (once per row).
    lightPeg(pr, pid, x, y) {
        if (pr.lit[pid]) return;
        pr.lit[pid] = 1;
        this.events.push({ t: 'peglit', id: pr.id, pid, x, y });
        const row = pr.rows[pid];
        if (pr.rowPaid.includes(row) || !pr.rows.every((r, i) => r !== row || pr.lit[i])) return;
        pr.rowPaid.push(row);
        const ys = pr.pegs[pid][1];
        this.events.push({ t: 'rowlit', id: pr.id, row, y: ys });
        this.gain(1, W / 2, ys + 0.5);
    }
    // ...and after each drop, the pockets' payouts slide one pocket to the right (wrapping round),
    // so where to drop changes from drop to drop.
    shiftPockets(pr) {
        pr.pockets.unshift(pr.pockets.pop());
        pr.pocketCols.forEach((h, i) => { const o = this.s.owner[h]; if (o) o.n = pr.pockets[i]; });
        this.events.push({ t: 'pockets', id: pr.id });
    }

    // A windmill: a free-spinning cross on a pin. Balls set it turning and it swats the next ones.
    addWindmill(x, y) {
        const { R, world, s } = this;
        const id = s.nextId++;
        const pin = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y));
        const rotor = world.createRigidBody(
            R.RigidBodyDesc.dynamic().setTranslation(x, y).setGravityScale(0).setAngularDamping(0.35));
        const arm = (hx, hy) => {
            const c = world.createCollider(
                R.ColliderDesc.cuboid(hx, hy).setDensity(2).setRestitution(0.7).setFriction(0.4)
                    .setCollisionGroups(groups(G.PROP, G.BALL | G.LOOSE)), rotor);
            s.owner[c.handle] = { t: 'prop', id };
            return c.handle;
        };
        const cols = [arm(0.85, 0.09), arm(0.09, 0.85)];
        world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0 }, { x: 0, y: 0 }), pin, rotor, true);
        s.props[id] = { id, kind: 'windmill', x, y, rotor: rotor.handle, bodies: [rotor.handle, pin.handle], cols };
    }

    // A mushroom grows off a wall or a block. The cap kicks balls back harder and the stem is
    // springy, so it wobbles when hit. If its block pops, it falls.
    // host: a block, or null for a wall. (lx, ly): where it grows from. dir: which way it points
    // (radians: 0 up, -PI/2 right, PI/2 left).
    addMushroom(host, lx, ly, dir) {
        const { R, world, s } = this;
        const id = s.nextId++;
        const k = host ? host.scale : 1;
        let hostBody, x = lx, y = ly;
        if (host) {
            hostBody = world.getRigidBody(host.body);
            const p = hostBody.translation(), a = hostBody.rotation();
            x = p.x + (lx * Math.cos(a) - ly * Math.sin(a)) * k;
            y = p.y + (lx * Math.sin(a) + ly * Math.cos(a)) * k;
        } else {
            hostBody = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y));
        }
        const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y).setRotation(dir)
            .setGravityScale(0).setLinearDamping(0.3).setAngularDamping(0.3).setCanSleep(false));
        const pts = [];
        const r = 0.46, capY = 0.4;
        for (let i = 0; i <= 10; i++) {
            const a = (Math.PI * i) / 10;
            pts.push(Math.cos(a) * r, capY + Math.sin(a) * r * 0.75);
        }
        // Only balls touch a growing mushroom: a resting block leaning on one would bend it flat.
        const hit = groups(G.PROP, G.BALL);
        const cap = world.createCollider(
            R.ColliderDesc.convexHull(new Float32Array(pts)).setDensity(MUSH_DENSITY).setRestitution(1.3)
                .setRestitutionCombineRule(R.CoefficientCombineRule.Max).setFriction(0.2)
                .setCollisionGroups(hit), body);
        const stem = world.createCollider(
            R.ColliderDesc.cuboid(0.14, capY / 2).setTranslation(0, capY / 2).setDensity(MUSH_DENSITY).setRestitution(0.5)
                .setCollisionGroups(hit), body);
        s.owner[cap.handle] = { t: 'prop', id };
        s.owner[stem.handle] = { t: 'prop', id };
        const rel = dir - hostBody.rotation();
        const joint = world.createImpulseJoint(R.JointData.revolute(
            { x: host ? lx * k : 0, y: host ? ly * k : 0 }, { x: 0, y: 0 }), hostBody, body, true);
        joint.setContactsEnabled(false);
        joint.configureMotorPosition(rel, MUSH_K, MUSH_C);
        const bodies = host ? [body.handle] : [body.handle, hostBody.handle];
        s.props[id] = { id, kind: 'mushroom', x, y, bodies, cols: [cap.handle, stem.handle], r, capY,
            body: body.handle, joint: joint.handle, host: host?.id ?? null, lx, ly, k, rel, falling: 0 };
    }

    // Mushrooms keep hold of their block as it shrinks, and fall when it pops.
    updateMushrooms() {
        const { world, s } = this;
        for (const id in s.props) {
            const pr = s.props[id];
            if (pr.kind !== 'mushroom') continue;
            const body = world.getRigidBody(pr.body);
            if (pr.falling) {
                pr.falling += 1;
                const v = body.linvel();
                if (body.translation().y < -H - 2 || pr.falling > MUSH_FALL_MAX ||
                    (pr.falling > 60 && Math.abs(v.x) + Math.abs(v.y) < 0.1)) this.removeProp(pr);
                continue;
            }
            if (pr.host == null) continue;
            const host = s.blocks[pr.host];
            if (!host) {
                // The block popped (its joint went with it): the mushroom drops.
                pr.falling = 1;
                body.setGravityScale(BLOCK_FALL, true);
                body.setAngularDamping(0.15);
                for (const h of pr.cols) world.getCollider(h).setCollisionGroups(groups(G.LOOSE, G.BALL | G.BLOCK | G.LOOSE | G.WALL | G.PROP));
                this.events.push({ t: 'mushfall', id: pr.id });
                continue;
            }
            if (host.scale !== pr.k) {
                pr.k = host.scale;
                world.getImpulseJoint(pr.joint).setAnchor1({ x: pr.lx * pr.k, y: pr.ly * pr.k });
            }
        }
    }

    removeProp(pr) {
        const { world, s } = this;
        for (const h of pr.bodies) world.removeRigidBody(world.getRigidBody(h));
        for (const h of pr.cols) delete s.owner[h];
        delete s.props[pr.id];
    }

    // A tidy-up every few zones, so nothing left over from earlier play can pile up over a long
    // run: lookup entries for colliders that are gone, old hit timers, and vines with nothing left.
    tidy() {
        const { world, s } = this;
        for (const h in s.owner) if (!world.getCollider(Number(h))) delete s.owner[h];
        s.cool = {};
        for (const id in s.props) {
            const pr = s.props[id];
            if (pr.kind === 'vine' && !pr.links.length && !pr.debris.length) this.removeProp(pr);
        }
    }

    // ---------- balls ----------

    // A bonus shot is a single ball: where you aim is what counts.
    fire(angle, count = this.s.bonus ? (this.s.bonus.shots > 0 ? (STAGES[this.s.bonus.kind]?.balls ?? 1) : 0) : this.s.supply > 0 ? this.s.volley : 0) {
        if (count > 0 && this.s.bonus) this.s.bonus.shots -= 1;                   // a bonus shot is free
        else if (count > 0) {
            if (!this.s.relaxed) this.s.supply -= 1;
            this.s.zoneShots = (this.s.zoneShots ?? 0) + 1;   // one shot, however many balls it fires
            this.catchUp();
        }
        this.s.shots = { left: count, angle, timer: 0, fired: 0 };
        this.s.turnSteps = 0;
    }

    // See WALL_DONE.
    catchUp() {
        const s = this.s;
        if (s.stretch || !s.par || s.bonus || !s.zoneHp0) return;
        const done = 1 - this.hpLeft() / s.zoneHp0;
        if (!WALL_DONE.some(([k, d]) => s.zoneShots >= s.par * k && done < d)) return;
        s.stretch = true;
        this.events.push({ t: 'stretch' });
    }

    launcher() { return { x: this.s.launchX ?? LAUNCHER.x, y: LAUNCHER.y }; }
    moveLauncher(x) { this.s.launchX = clampLaunch(x); }

    // Bonus balls are the extra ones from a multishot upgrade.
    spawnBall(angle, bonus = false) {
        const { R, world, s } = this;
        const L = this.launcher();
        const drop = STAGES[s.bonus?.kind]?.ball;               // a surprise stage's falling ball
        if (drop?.spread && bonus) angle += (this.rand() - 0.5) * drop.spread;     // each ball of a drop goes its own way
        const speed = drop ? drop.speed : BALL_SPEED;
        const body = world.createRigidBody(
            R.RigidBodyDesc.dynamic().setTranslation(L.x, L.y)
                .setLinvel(Math.cos(angle) * speed, Math.sin(angle) * speed)
                .setGravityScale(drop ? drop.gravity : 1)
                .setCcdEnabled(true).setCanSleep(false));
        const c = world.createCollider(
            R.ColliderDesc.ball(BALL_R).setDensity(1)
                .setRestitution(drop ? drop.rest : 0.9).setRestitutionCombineRule(R.CoefficientCombineRule.Max)
                .setFriction(0.35)
                .setCollisionGroups(groups(G.BALL, BALL_FILTER))
                .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
        s.owner[c.handle] = { t: 'ball', body: body.handle };
        s.balls.push({
            body: body.handle, col: c.handle, still: 0, age: 0, jello: [], bonus,
            pv: [Math.cos(angle) * speed, Math.sin(angle) * speed],
            home: [L.x, L.y], homeT: 0, idle: 0,
        });
    }

    // The zone is cleared mid-shot: balls still flying (and any not yet fired) are done.
    endShots() {
        if (this.s.shots) this.s.shots.left = 0;
        for (const b of [...this.s.balls]) this.removeBall(b.body);
    }

    removeBall(handle) {
        const { world, s } = this;
        const i = s.balls.findIndex((b) => b.body === handle);
        if (i < 0) return;
        world.removeRigidBody(world.getRigidBody(handle));
        delete s.owner[s.balls[i].col];
        s.balls.splice(i, 1);
    }

    // Balls are done. Loose blocks may still be tumbling; the caller waits for settled().
    turnDone() {
        const s = this.s;
        return !(s.shots && s.shots.left > 0) && s.balls.length === 0;
    }

    step() {
        const { world, s } = this;
        const shots = s.shots;
        if (shots && shots.left > 0) {
            if (shots.timer <= 0) {
                this.spawnBall(shots.angle, shots.fired > 0);
                shots.fired = (shots.fired ?? 0) + 1;
                shots.left -= 1;
                shots.timer = SHOT_GAP;
            }
            shots.timer -= 1;
        }
        this.applySprings();
        for (const ball of s.balls) {
            if (!ball.jello.length) continue;
            const body = world.getRigidBody(ball.body);
            // Still really inside? A hit shrinks a jelly a little, which can leave a ball at its
            // edge outside it without the engine ever saying it left. Check, and let it go.
            const bp = body.translation();
            ball.jello = ball.jello.filter((id) => this.insideJelly(bp, s.blocks[id]));
            if (!ball.jello.length) {
                if (ball.jdir) { body.setLinvel({ x: ball.jdir[0] * BALL_SPEED, y: ball.jdir[1] * BALL_SPEED }, true); ball.jdir = null; }
                continue;
            }
            const v = body.linvel();
            const sp = Math.hypot(v.x, v.y);
            const k = sp * JELLO_DRAG < JELLO_MIN_SPEED ? Math.min(1, JELLO_MIN_SPEED / (sp || 1)) : JELLO_DRAG;
            if (ball.jdir) {
                // Hold the way in, sagging only a touch.
                let [dx, dy] = ball.jdir;
                dy -= JELLO_SAG;
                const l = Math.hypot(dx, dy) || 1;
                ball.jdir = [dx / l, dy / l];
                const next = Math.max(JELLO_MIN_SPEED, sp * k);
                body.setLinvel({ x: ball.jdir[0] * next, y: ball.jdir[1] * next }, true);
            } else body.setLinvel({ x: v.x * k, y: v.y * k }, true);
            body.setAngvel(body.angvel() * JELLO_DRAG, true);
        }
        const falling = !!STAGES[s.bonus?.kind]?.ball;     // a surprise stage's balls just fall
        if (s.bonus?.kind === 'tower') this.checkTowers();
        for (const ball of s.balls) {
            const body = world.getRigidBody(ball.body);
            let v = body.linvel();
            const sp = Math.hypot(v.x, v.y);
            if (!ball.jello.length && !falling) {
                if (sp < 0.01) v = { x: 0, y: -BALL_SPEED };
                else {
                    const next = Math.abs(sp - BALL_SPEED) < 0.05 ? BALL_SPEED : sp + (BALL_SPEED - sp) * SPEED_EASE;
                    v = { x: v.x * next / sp, y: v.y * next / sp };
                }
                body.setLinvel(v, true);
            }
            ball.pv = [v.x, v.y];               // velocity going into this step, to measure impacts
        }
        world.step(this.queue);
        this.queryStale = false;
        this.keepInside();
        s.step += 1;

        const contacts = [];
        this.queue.drainCollisionEvents((h1, h2, started) => { contacts.push([h1, h2, started]); });
        for (const [h1, h2, started] of contacts) this.onContact(h1, h2, started);
        this.updateBalls();
        this.updateBlocks();
        this.updateMushrooms();
        this.updateBombs();
        this.updateVines();

        if (s.balls.length && ++s.turnSteps > TURN_CAP) {
            // Safety net: a turn that won't end just ends. The shot was spent; no refund.
            for (const b of [...s.balls]) this.removeBall(b.body);
        }
        if (s.step % 240 === 0) {
            for (const k in s.cool) if (s.cool[k] < s.step) delete s.cool[k];
        }
        if (s.bonus?.kind === 'pachinko') {
            // A drop is over when its last ball is gone (checked last, after this step's balls are
            // done): the pockets shift for the next one.
            if (s.balls.length || s.shots?.left > 0) s.bonus.dropLive = true;
            else if (s.bonus.dropLive) {
                s.bonus.dropLive = false;
                const pr = Object.values(s.props).find((x) => x.kind === 'pachinko');
                if (pr && s.bonus.shots > 0) this.shiftPockets(pr);
            }
        }
    }

    cooled(key) {
        const s = this.s;
        if ((s.cool[key] ?? -1) > s.step) return false;
        s.cool[key] = s.step + HIT_COOLDOWN;
        return true;
    }

    onContact(h1, h2, started) {
        const { world, s } = this;
        let a = s.owner[h1], b = s.owner[h2];
        if (!a || !b) return;
        if (b.t === 'ball') [a, b] = [b, a];

        // A loose block landing on (or knocking into) another one.
        if (a.t === 'block' && b.t === 'block') {
            if (!started || s.quiet) return;
            const A = s.blocks[a.id], B = s.blocks[b.id];
            if (!A || !B) return;
            const va = world.getRigidBody(A.body).linvel(), vb = world.getRigidBody(B.body).linvel();
            const speed = Math.hypot(va.x - vb.x, va.y - vb.y);
            if (speed < MIN_SMASH_SPEED || !this.cooled(Math.min(A.id, B.id) + ':' + Math.max(A.id, B.id))) return;
            const [hitter, target] = Math.hypot(va.x, va.y) >= Math.hypot(vb.x, vb.y) ? [A, B] : [B, A];
            const p = world.getRigidBody(target.body).translation();
            // A dropped bomb bursts as it lands; bombs don't smash blocks themselves.
            const bomb = A.bomb ? A : B.bomb ? B : null;
            if (bomb) {
                if (bomb.hung == null && bomb.lit > HANGBOMB_LAND_FUSE) bomb.lit = HANGBOMB_LAND_FUSE;
                return;
            }
            this.events.push({ t: 'smash', x: p.x, y: p.y, speed });
            this.damageBlock(target.id, Math.min(10, Math.round(speed * 1.1)));
            this.damageBlock(hitter.id, 1);
            return;
        }
        if (a.t !== 'ball') return;
        const body = world.getRigidBody(a.body);
        if (!body) return;
        const ball = s.balls.find((x) => x.body === a.body);
        const p = body.translation();

        if (b.t === 'block' && s.blocks[b.id]?.jello) {
            if (!ball) return;
            // Jiggles on the way in and the way out.
            const v = body.linvel();
            this.events.push({ t: 'jelly', id: b.id, x: p.x, y: p.y, dir: Math.atan2(v.y, v.x) });
            if (started) {
                if (!ball.jello.length) {
                    const sp = Math.hypot(v.x, v.y) || 1;
                    ball.jdir = [v.x / sp, v.y / sp];        // the line it holds inside
                }
                if (!ball.jello.includes(b.id)) ball.jello.push(b.id);
                if (this.cooled(a.body + ':' + b.id)) {
                    const n = s.stretch ? 2 : 1, blk = s.blocks[b.id];
                    this.damageBlock(b.id, n);
                    if (s.blocks[b.id]) this.hitNail(blk, p, n);
                    this.scored(ball);
                }
            } else {
                ball.jello = ball.jello.filter((j) => j !== b.id);
                if (!ball.jello.length && ball.jdir) {
                    // Out the far side: full speed again, along the way it came in.
                    body.setLinvel({ x: ball.jdir[0] * BALL_SPEED, y: ball.jdir[1] * BALL_SPEED }, true);
                    ball.jdir = null;
                }
            }
            return;
        }
        if (!started) return;
        if (b.t === 'ball') { this.events.push({ t: 'clack', x: p.x, y: p.y }); return; }
        if (b.t === 'pickup') { this.collectPickup(b.id); return; }
        if (b.t === 'peg' && b.pid != null) {
            const pr = s.props[b.id];
            if (pr) { const [x, y] = pr.pegs[b.pid]; this.lightPeg(pr, b.pid, x, y); }
            return;
        }
        if (b.t === 'bumper') {
            const pr = s.props[b.id];
            if (pr && this.cooled(a.body + ':bump' + b.bid)) { const [x, y] = pr.bumpers[b.bid]; this.events.push({ t: 'bump', id: b.id, bid: b.bid, x, y }); }
            return;
        }
        if (b.t === 'pocket') {
            this.events.push({ t: 'pocket', n: b.n, i: b.i, x: p.x, y: p.y });
            if (b.n > 0) this.gain(b.n, b.i + 0.5, -H + 1.2);
            this.removeBall(a.body);
            return;
        }
        if (b.t === 'hole') {
            // Golf: in the hole. Pays by try, and the stage is done; the ball sits in the pocket, then fades.
            if (ball) { ball.sunk = b.y; body.setLinvel({ x: 0, y: Math.min(0, body.linvel().y) * 0.3 }, true); }    // it stays down (sunk: the hole's top)
            if (s.bonus && !s.bonus.sunk) {
                const tries = (s.bonus.tries ?? STAGES.golf.shots) - s.bonus.shots;
                const n = GOLF_PAYS[Math.max(0, Math.min(GOLF_PAYS.length - 1, tries - 1))];
                s.bonus.sunk = true;
                s.bonus.shots = 0;
                this.events.push({ t: 'sunk', n, x: b.x, y: b.y });
                this.gain(n, b.x, b.y + 2.1);         // above the flag
            }
            return;
        }
        if (b.t === 'water') {
            // In the water: it splashes, floats up to the surface, bobs a moment and fades (updateBalls).
            if (ball && !ball.floating) {
                ball.floating = 1;
                body.setGravityScale(0, true);
                this.events.push({ t: 'splash', x: p.x, y: -H + GOLF_WATER_H });
            }
            return;
        }
        if (b.t === 'hoop') {
            // Hoops: through the basket from above, once per ball.
            const v = body.linvel();
            if (ball && !(ball.hooped ??= []).includes(b.id) && v.y < 0) {
                ball.hooped.push(b.id);
                const pr = s.props[b.id], hp = pr ? world.getRigidBody(pr.body).translation() : p;
                this.events.push({ t: 'swish', id: b.id, x: hp.x, y: hp.y });
                this.gain(2, hp.x, hp.y + 0.8);
            }
            return;
        }
        if (b.t === 'bomb') {
            this.events.push({ t: 'contact', ball: a.body, x: p.x, y: p.y, with: 'bomb', id: b.id });
            const pr = s.props[b.id];
            // It takes a couple of hits to light: the first gives it a jolt, the second lights it.
            if (pr && ball && !pr.lit && this.cooled(a.body + ':bomb' + b.id)) {
                pr.taps = (pr.taps ?? 0) + 1;
                if (pr.taps >= BOMB_HITS) this.lightBomb(pr);
                else this.events.push({ t: 'bombtap', id: pr.id, x: pr.x, y: pr.y });
            }
            return;
        }
        if (b.t === 'vine') {
            this.events.push({ t: 'contact', ball: a.body, x: p.x, y: p.y, with: 'vine', id: b.id });
            if (ball && this.cooled(a.body + ':v' + b.id + ':' + b.lid)) { this.hitVine(b.id, b.lid, ballPower(ball) * (s.stretch ? 2 : 1)); this.scored(ball); }
            return;
        }
        this.events.push({ t: 'contact', ball: a.body, x: p.x, y: p.y, with: b.t, id: b.id });
        if (b.t === 'block') {
            // Little hops on top of a block don't count; only a real bounce does.
            const v = body.linvel();
            const impact = ball ? Math.hypot(v.x - ball.pv[0], v.y - ball.pv[1]) : 0;
            if (impact < MIN_IMPACT) return;
            const blk = s.blocks[b.id];
            if (blk && !blk.jello) {
                // Push along the ball's incoming direction.
                const bb = world.getRigidBody(blk.body);
                const sp = Math.hypot(ball.pv[0], ball.pv[1]) || 1;
                const dv = Math.min(KNOCK_MAX, impact * KNOCK) * bb.mass() * (blk.loose || blk.hanging || blk.seesaw ? 1 : PINNED_KNOCK);
                // A seesaw is pushed where it was hit, so it rocks; anything else through its centre.
                if (blk.tower) bb.applyImpulseAtPoint({ x: ball.pv[0] / sp * dv * TOWER_KNOCK, y: ball.pv[1] / sp * dv * TOWER_KNOCK }, { x: p.x, y: p.y }, true);
                else if (blk.seesaw) bb.applyImpulseAtPoint({ x: ball.pv[0] / sp * dv, y: ball.pv[1] / sp * dv }, { x: p.x, y: p.y }, true);
                else bb.applyImpulse({ x: ball.pv[0] / sp * dv, y: ball.pv[1] / sp * dv }, true);
            }
            // A hanging bomb: two hits light it, like any bomb.
            if (blk?.bomb) {
                if (!blk.lit && this.cooled(a.body + ':bomb' + b.id)) {
                    blk.taps = (blk.taps ?? 0) + 1;
                    if (blk.taps >= BOMB_HITS) this.lightBlockBomb(blk);
                    else this.events.push({ t: 'bombtap', id: blk.id, block: true, x: p.x, y: p.y });
                }
                return;
            }
            // Grey blocks can't be damaged, so bouncing off them doesn't keep a ball alive either.
            if (blk?.neutral && this.cooled(a.body + ':' + b.id)) this.hitNail(blk, p, 1);
            else if (blk && !blk.neutral && !blk.tower && this.cooled(a.body + ':' + b.id)) {    // (tower blocks don't wear down, and don't keep a ball going)
                const n = ballPower(ball) * (s.stretch ? 2 : 1);
                this.damageBlock(b.id, n);
                if (s.blocks[b.id]) this.hitNail(blk, p, n);
                this.scored(ball);
            }
        }
    }

    // Is a ball at p moving along v aimed at a block (not a grey one) within GRACE_RANGE cells?
    headingAtBlock(p, v) {
        const sp = Math.hypot(v.x, v.y);
        if (sp < 0.01) return false;
        const dx = v.x / sp, dy = v.y / sp;
        for (const id in this.s.blocks) {
            const b = this.s.blocks[id];
            if (b.neutral) continue;
            const c = this.world.getRigidBody(b.body).translation();
            for (const [x, y] of b.cells) {
                // Each cell as a circle: is it in front of the ball, within range, close to the line?
                const cx = c.x + x * b.scale - p.x, cy = c.y + y * b.scale - p.y;
                const along = cx * dx + cy * dy;
                if (along <= 0 || along > GRACE_RANGE) continue;
                const off = Math.abs(cx * dy - cy * dx);
                if (off < 0.5 * b.scale + 0.2) return true;
            }
        }
        return false;
    }

    scored(ball) {
        if (!ball || ball.age >= BALL_LIFE) return;   // past its life, hits no longer keep it going
        ball.grace = 0;
        ball.idle = 0;
    }

    updateBalls() {
        const { world, s } = this;
        for (let i = s.balls.length - 1; i >= 0; i--) {
            const ball = s.balls[i];
            const body = world.getRigidBody(ball.body);
            const p = body.translation();
            if (p.y < -H - 1) {                  // shouldn't happen with the floor, but just in case
                this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y });
                this.removeBall(ball.body);
                continue;
            }
            ball.age += 1;
            ball.idle += 1;
            const drop = STAGES[s.bonus?.kind]?.ball;
            if (ball.floating) {
                // Afloat: drawn up to just under the surface, bobbing, drifting to a stop, then gone.
                ball.floating += 1;
                const v = body.linvel(), surface = -H + GOLF_WATER_H + 0.02 * Math.sin(ball.floating * 0.09);   // sitting in it, about half under
                body.setLinvel({ x: v.x * 0.94, y: (surface - p.y) * 6 }, true);
                body.setAngvel(body.angvel() * 0.9, true);
                if (ball.floating > FLOAT_STEPS) { this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y, faded: true }); this.removeBall(ball.body); }
                continue;
            }
            if (ball.sunk) {
                // In the hole: it doesn't bounce back out, and once it's down in it, it's gone from view.
                const v = body.linvel();
                body.setLinvel({ x: v.x * 0.85, y: Math.min(v.y, 0) * 0.9 + (v.y < 0 ? 0 : -0.5) }, true);
                if (p.y < ball.sunk - 0.12) { this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y }); this.removeBall(ball.body); continue; }
            }
            if (drop) {
                ball.idle = 0;                   // no fade: a falling ball ends in a pocket, a hole, or at rest
                if (ball.age > (drop?.life ?? 30) * 120) { this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y, faded: true }); this.removeBall(ball.body); continue; }
                if (drop.settle) {
                    // Golf and hoops: a ball that has come to rest (or nearly) is done. No kicks.
                    const v = body.linvel();
                    ball.rest = Math.hypot(v.x, v.y) < 0.6 ? (ball.rest ?? 0) + 1 : 0;
                    if (ball.rest > (ball.sunk ? 120 : 60) || (s.bonus.kind === 'hoops' && p.y < -H + 0.4)) {
                        this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y, faded: true });
                        this.removeBall(ball.body);
                    }
                    continue;
                }
            }
            // Grace: a ball about to time out that's heading straight at a block nearby gets
            // a little longer to get there (never more than GRACE_MAX in a row).
            if (ball.idle > idleLimit(ball) && (ball.grace ?? 0) < GRACE_MAX && this.headingAtBlock(p, body.linvel())) {
                ball.grace = (ball.grace ?? 0) + 1;
                continue;
            }
            if (ball.idle > idleLimit(ball)) {
                this.events.push({ t: 'out', ball: ball.body, x: p.x, y: p.y, faded: true });
                this.removeBall(ball.body);
                continue;
            }
            const v = body.linvel();
            ball.still = Math.hypot(v.x, v.y) < STUCK_SPEED && !ball.jello.length ? ball.still + 1 : 0;
            if (ball.still > STUCK_STEPS) {
                // A ball resting on a ledge gets a small random kick.
                const ang = Math.PI * (0.15 + 0.7 * this.rand());
                const m = body.mass();
                body.applyImpulse({ x: Math.cos(ang) * m * 5, y: Math.sin(ang) * m * 5 }, true);
                ball.still = 0;
            }
            // A ball bouncing in place (on a block top, in a pocket) gets knocked sideways.
            if (Math.hypot(p.x - ball.home[0], p.y - ball.home[1]) > BOXED_RADIUS) {
                ball.home = [p.x, p.y];
                ball.homeT = 0;
            } else if (++ball.homeT > BOXED_STEPS && ball.idle > 60 && !ball.jello.length) {
                const side = p.x < W / 2 ? 1 : -1;
                body.setLinvel({ x: side * (4 + 3 * this.rand()), y: 3 }, true);
                ball.homeT = 0;
            }
        }
    }
}

// Play one ball forward in a copy of the world and return its path, with each bounce and
// the surface normal there (worked out from how the ball's direction changed).
export function predict(sim, angle, maxContacts = 3, maxSteps = 300) {
    const p = sim.clone();
    p.s.supply = Math.max(1, p.s.supply);
    p.fire(angle, 1);
    const L = sim.launcher();
    const path = [[L.x, L.y]];
    const hits = [];            // path index right after each bounce
    let stopAt = maxSteps;
    for (let i = 0; i < maxSteps && path.length <= stopAt; i++) {
        p.step();
        const ball = p.s.balls[0];
        if (!ball) break;
        const t = p.world.getRigidBody(ball.body).translation();
        path.push([t.x, t.y]);
        for (const e of p.events) {
            if (e.t === 'contact' && hits.length < maxContacts) hits.push(path.length - 1);
        }
        p.events.length = 0;
        // Run two steps past the last bounce so its normal can be measured.
        if (hits.length >= maxContacts && stopAt === maxSteps) stopAt = path.length + 1;
    }
    p.free();
    const contacts = hits.map((i) => {
        const a = path[Math.max(0, i - 2)], b = path[i - 1], c = path[i], d = path[Math.min(path.length - 1, i + 1)];
        let nx = (d[0] - c[0]) - (b[0] - a[0]), ny = (d[1] - c[1]) - (b[1] - a[1]);
        const len = Math.hypot(nx, ny) || 1;
        nx /= len; ny /= len;
        return { x: c[0], y: c[1], nx, ny };
    });
    // Trim the extra steps so the dotted line ends at the last bounce.
    if (hits.length >= maxContacts) path.length = hits[maxContacts - 1] + 1;
    return { path, contacts };
}
