'use strict';
// An unhandled rejection ends the process with Node's fatal report.
Promise.reject(new Error('must fail'));
