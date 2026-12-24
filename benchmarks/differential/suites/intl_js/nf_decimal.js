bench(20000, function (n) { var f = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2}); for (var i = 0; i < n; i++) mix(f.format(i * 1234.5678 - 50000)); });
