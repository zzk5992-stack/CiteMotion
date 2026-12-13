import { z } from 'zod';

// Load before creating any browser schemas, including lazy chunks and the portable player.
// Skip Zod's runtime Function probe under a strict script policy.
if (typeof window !== 'undefined') z.config({ jitless: true });
export { z };
