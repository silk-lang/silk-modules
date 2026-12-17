bench(3000, function (n) { for (var i = 0; i < n; i++) mix(new Date(1.5e12 + i * 999999999).toLocaleString('en-GB', {timeZone: 'UTC'})); });
