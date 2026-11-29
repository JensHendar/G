# Plattifiera.se

Ladda upp en bild, välj utsnitt och storlek, och få ett pärlmönster för plattan. Långsmala bilder kan antingen fylla plattan (beskärs) eller visas hela med tomma piggar runt om. Välj mellan två paket:

- **Litet:** 29 × 29 pärlor på 1 platta (ca 15 × 15 cm), 199 kr
- **Stort:** 58 × 58 pärlor på 4 ihopsatta plattor (ca 30 × 30 cm), 349 kr
- **Har redan plattor:** −25 kr per paket (`NO_PLATES_DISCOUNT`). Föreslås automatiskt för fler motiv i samma storlek, så att man kan beställa flera motiv men bara få plattor en gång.

Allt ingår: plattor, pärlor till varje pigg plus 10 % extra, utskrivet mönster i skala 1:1 och strykpapper. Frakt 49 kr per beställning, fri frakt över 499 kr. Varukorgen sparas i webbläsaren; någon kassa finns inte än. Priser och frakt står i `PACKS`, `SHIPPING` och `FREE_SHIPPING_OVER` överst i skriptet i `index.html`.

Ren HTML, CSS och JavaScript utan byggsteg. Öppna `index.html` i en webbläsare.

- `index.html` – själva sidan
- `logo.svg` – loggan, används även som flikikon
- `exempel/` – exempelmönster (isometrisk fotbollsarena) och en exempelutskrift för stora paketet (4 × A4, 58 × 58)

Knappen "Utskrift A4, en per platta" gör en PDF i skala 1:1 (5 mm per pigg) med ett A4 per platta, platsmarkering, räknelinjer var 5:e pigg, en 10 cm kontrollinje och färglista per platta. Skriv ut i 100 %. För flera plattor ligger mönstret mot de kanter som möter en annan platta, med en streckad viklinje exakt i plattans kant: vik bakåt längs linjerna och lägg arken kant i kant. Text och siffror ligger bara på sidorna som inte viks.


## Kassa, ordrar och admin

- **Kassa:** kunden fyller i namn, adress, e-post och mobil, godkänner köpvillkoren och bekräftar att ångerrätten inte gäller (personligt tillverkad vara). Ordern sparas och kunden får ett ordernummer (PL-1001 …) och en Swish-QR med förifyllt nummer, belopp och meddelande. På mobil visas uppgifterna med kopieringsknappar.
- **Orderlagring:** Google Kalkylark + Apps Script, se [`backend/README.md`](backend/README.md). Utan `apiUrl` i `config.js` körs kassan i demoläge och inget sparas.
- **Admin:** `admin.html`. Logga in med `ADMIN_KEY`. Ordrar med status, sök och filter, markera betald/packad/skickad (kunden får mejl), fraktnummer, anteckningar, packlista per paket, A4-utskrift och en samlad plocklista för betalda ordrar.
- **Juridik:** `villkor.html` (köpvillkor, företagsuppgifter, ångerrätt, reklamation) och `integritet.html` (GDPR). Låt någon som kan konsumenträtt läsa igenom dem innan lansering.

### Innan ni tar emot riktiga ordrar
1. Swish-numret 123 097 64 80 ligger i `config.js`. Sätt samma nummer (1230976480) som `SWISH_NUMBER` i Apps Scripts skriptegenskaper.
2. Testa att QR-koden öppnar Swish med rätt belopp och meddelande, med en riktig telefon och en liten testorder.
3. Se till att e-postadressen hej@plattifiera.se finns, eller byt den i villkor.html och integritet.html.

## Friläggning med AI
Knappen "Frilägg motivet med AI" hittar huvudmotivet (djur, person, sak) och tar bort resten av bilden. Det körs helt i webbläsaren med ONNX Runtime Web och modellen Silueta (en mindre U²-Net-modell från rembg). Modellen (44 MB) och ONNX Runtime laddas från jsDelivr första gången man klickar, sedan finns de i webbläsarens cache. Vill du ha filerna på egen server kan du sätta `segmentation: { ort, model, parts, bytes }` i `config.js`.

## Bokföring
I admin finns under "Bokföring" per månad (räknat på betalningsdatum):
- **Kvitto (PDF)** per order och **Alla kvitton (PDF)** för månaden. Kunden får dessutom kvittot som PDF i mejlet "Betalning mottagen".
- **CSV** med en rad per kvitto: varor, frakt, försäljning exkl. moms (3001), utgående moms 25 % (2611) och totalt (1930).
- **Momsunderlag (PDF)** med summor för momsdeklarationen.
Betalningsdatumet sparas i kolumnen "Betald" när ordern markeras som betald första gången.

## Publicera med GitHub Pages

Settings → Pages → Deploy from a branch → välj gren och `/ (root)`. För egen domän: skriv `plattifiera.se` under Custom domain och lägg A-poster mot 185.199.108.153–185.199.111.153 hos domänleverantören.
