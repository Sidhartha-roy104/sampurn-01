import { existsSync } from 'node:fs';

if (!existsSync('src/js/runtime-config.js')) {
	throw new Error('Missing src/js/runtime-config.js. Restore the checked-in browser-safe runtime configuration.');
}

console.log('Using checked-in src/js/runtime-config.js');
