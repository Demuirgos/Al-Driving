// Every diorama by id: [stage options, (stage) => build it].

import a from './lessons-a.js';
import b from './lessons-b.js';
import c from './lessons-c.js';
import { SIGN_SCENES } from './signs.js';

export const SCENES = { ...a, ...b, ...c, ...SIGN_SCENES };
