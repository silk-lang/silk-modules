bench(20000, function (n) { var f = new Intl.NumberFormat('de-DE', {style: 'currency', currency: 'EUR'}); for (var i = 0; i < n; i++) mix(f.format(i * 17.31)); });
