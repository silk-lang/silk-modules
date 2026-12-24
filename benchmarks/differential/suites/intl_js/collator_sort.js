bench(5, function (n) {
  var words = [], seed = 1;
  for (var i = 0; i < 4000; i++) { var w = ''; for (var k = 0; k < 6; k++) { seed = (Math.imul(seed, 1103515245) + 12345) | 0; w += 'aAbBcCéÉdeèfgzZöÖ'[(seed >>> 16) % 18]; } words.push(w); }
  for (var r = 0; r < n; r++) { var c = new Intl.Collator('de').compare; var s = words.slice().sort(c); for (var j = 0; j < s.length; j += 7) mix(s[j]); }
});
