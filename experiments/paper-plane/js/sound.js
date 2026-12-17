// The game's one music and sound player. Use music.effect('hit') from anywhere.
import { SONG } from './song.js';
import { makeMusic } from './music.js';

export const music = makeMusic(SONG);
