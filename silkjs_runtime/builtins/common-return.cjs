'use strict'
const assert = require('node:assert/strict')
assert.equal(require('./common-child.cjs'), 'from child')
console.log('return from entry')
return
throw new Error('unreachable')
