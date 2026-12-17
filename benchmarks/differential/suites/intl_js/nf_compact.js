bench(20000, function (n) { var f = new Intl.NumberFormat('en', {notation: 'compact'}); for (var i = 0; i < n; i++) mix(f.format(i * i * 37)); });
