bench(2000, function (n) {
  var text = ''; for (var i = 0; i < 200; i++) text += 'word salad here. ';
  var seg = new Intl.Segmenter('en', {granularity: 'word'}).segment(text);
  for (var i = 0; i < n; i++) mix(seg.containing((i * 37) % text.length).index);
});
