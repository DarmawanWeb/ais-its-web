import { z } from 'zod';

/**
 * zod 4 probes whether it may JIT-compile object parsers by running `Function('')` on the first
 * parse. Under the production CSP (`script-src 'self'`, no `'unsafe-eval'`) that probe raises a
 * `securitypolicyviolation` on every page load (zod then falls back, so it only pollutes CSP
 * reports). `jitless` skips the probe. It must run before the first object parse: imported
 * first by `src/main.tsx` and by every module that parses a schema at load time
 * (`src/shared/config/env.ts`) — bundled chunks are evaluated before the entry's own code.
 */
z.config({ jitless: true });
