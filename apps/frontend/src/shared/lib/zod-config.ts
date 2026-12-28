import { z } from 'zod';

// Zod otherwise tests on start whether it may compile code, which the CSP blocks and browsers report.
z.config({ jitless: true });
