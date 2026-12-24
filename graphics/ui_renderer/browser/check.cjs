// The upstream ui_renderer fixture index is repeated with BGRA at offset 16.
process.env.SILK_RENDERER_FIXTURES = '1';
process.argv[3] ??= '32';
require('./test.cjs');
