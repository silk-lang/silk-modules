bench(5, function (n) {
  var text = ''; for (var i = 0; i < 300; i++) text += 'Hello, world! Ça va? 42 times. ';
  var s = new Intl.Segmenter('en', {granularity: 'word'});
  for (var r = 0; r < n; r++) { var it = s.segment(text)[Symbol.iterator](), x; while (!(x = it.next()).done) if (x.value.isWordLike) mix(x.value.index); }
});
