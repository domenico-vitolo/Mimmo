import { setGlobalOptions } from 'firebase-functions/v2';
import { config } from '@mimmo/shared/config';

// Side-effect module: index.ts imports it FIRST so the options apply before
// any function is defined (ES module imports run before the importing file's body).
// Region and scale-to-zero defaults for every function (TDD §3.2).
setGlobalOptions({ region: config.region, minInstances: 0, maxInstances: 10 });
