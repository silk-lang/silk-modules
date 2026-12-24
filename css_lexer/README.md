# CSS tokenizer

`tokenize(input, Limits.make(), storage, tokens)` produces a normalized UTF-8
source, decoded escapes and CSS Syntax 3 tokens in caller-provided slices.
Both slices must outlive the result. Token text ranges refer to the normalized
source or the escape arena immediately after it. The token limit includes EOF.
Each opener points to its matching close, or to EOF for an unclosed block.

Tokenization skips one leading UTF-8 BOM. The CSS encoding selection algorithm
is available separately in `web_encoding`. For predecoded input whose leading
BOM has already been consumed, use `tokenizeDecoded`.

See `css/lexer_tests.silk` for the upstream cases and resource limit examples.
