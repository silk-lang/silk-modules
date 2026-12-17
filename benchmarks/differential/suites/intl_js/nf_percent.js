bench(20000, function (n) { var f = new Intl.NumberFormat('fr', {style: 'percent', minimumFractionDigits: 1}); for (var i = 0; i < n; i++) mix(f.format(i / 997)); });
