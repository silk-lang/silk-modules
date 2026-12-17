bench(30000, function (n) { var p = new Intl.PluralRules('ru'), q = new Intl.PluralRules('en', {type: 'ordinal'}); for (var i = 0; i < n; i++) { mix(p.select(i)); mix(q.select(i)); } });
