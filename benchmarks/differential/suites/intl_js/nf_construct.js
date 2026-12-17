bench(3000, function (n) { for (var i = 0; i < n; i++) mix(new Intl.NumberFormat(i % 2 ? 'en' : 'de', {minimumFractionDigits: i % 3}).format(i)); });
