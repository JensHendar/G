# Plattifiera.se

Ladda upp en bild, välj utsnitt och zoom, och få ett pärlmönster som fyller hela plattan. Välj mellan två paket:

- **Litet:** 30 × 30 pärlor på 1 platta (15 × 15 cm), 199 kr
- **Stort:** 60 × 60 pärlor på 4 ihopsatta plattor (30 × 30 cm), 349 kr

Allt ingår: plattor, pärlor till varje pigg plus 10 % extra, utskrivet mönster i skala 1:1 och strykpapper. Frakt 49 kr per beställning, fri frakt över 499 kr. Varukorgen sparas i webbläsaren; någon kassa finns inte än. Priser och frakt står i `PACKS`, `SHIPPING` och `FREE_SHIPPING_OVER` överst i skriptet i `index.html`.

Ren HTML, CSS och JavaScript utan byggsteg. Öppna `index.html` i en webbläsare.

- `index.html` – själva sidan
- `logo.svg` – loggan, används även som flikikon
- `exempel/` – exempelmönster (isometrisk fotbollsarena) och en exempelutskrift för stora paketet (4 × A4)

Knappen "Utskrift A4, en per platta" gör en PDF i skala 1:1 (5 mm per pigg) med ett A4 per platta, platsmarkering, räknelinjer var 5:e pigg, en 10 cm kontrollinje och färglista per platta. Skriv ut i 100 %.


## Publicera med GitHub Pages

Settings → Pages → Deploy from a branch → välj gren och `/ (root)`. För egen domän: skriv `plattifiera.se` under Custom domain och lägg A-poster mot 185.199.108.153–185.199.111.153 hos domänleverantören.
