'use strict';
// stdout and stderr reach a shared pipe in program order, before the process exits.
console.log('a'); process.stderr.write('b\n'); console.error('c'); process.stdout.write('d\n');
