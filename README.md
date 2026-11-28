# Plattifiera.se

Ladda upp en bild och få ett pärlplattemönster. Bilden krymps till vald bredd, bakgrunden tas bort och färgerna byts mot närmaste pärlfärg. Sedan kan du beställa ett pärlpaket: exakt de pärlor som behövs (10 öre styck, med 10 % extra om du vill) och en platta i rätt storlek. Sidan föreslår den minsta standardplattan motivet får plats på: liten 15 × 15, stor 29 × 29 eller flera stora ihopsatta. Ett utskrivet mönster att lägga under plattan finns som tillval. Varukorgen sparas i webbläsaren; någon kassa finns inte än.

Ren HTML, CSS och JavaScript utan byggsteg. Öppna `index.html` i en webbläsare.

- `index.html` – själva sidan
- `logo.svg` – loggan, används även som flikikon
- `exempel/` – exempelmönster (isometrisk fotbollsarena, 58 × 58)

Priserna står i `PRICE` överst i skriptet i `index.html`.

## Publicera med GitHub Pages

Settings → Pages → Deploy from a branch → välj gren och `/ (root)`. För egen domän: skriv `plattifiera.se` under Custom domain och lägg A-poster mot 185.199.108.153–185.199.111.153 hos domänleverantören.
