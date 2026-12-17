bench(5, function (n) {
  var text = ''; for (var i = 0; i < 300; i++) text += 'añb👍🏽c\u0301d한 ';
  var s = new Intl.Segmenter('en');
  for (var r = 0; r < n; r++) { var it = s.segment(text)[Symbol.iterator](), x; while (!(x = it.next()).done) mix(x.value.index); }
});
