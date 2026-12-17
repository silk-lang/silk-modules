bench(3000, function (n) { var f = new Intl.DurationFormat('en', {style: 'long'}); for (var i = 0; i < n; i++) mix(f.format({hours: i % 24, minutes: i % 60, seconds: (i * 7) % 60})); });
