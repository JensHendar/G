# Orderlagring: Google Kalkylark + Apps Script

Butiken sparar ordrar i ett Google Kalkylark via ett litet Apps Script. Ingen server och ingen Swish-integration behövs: kunden betalar till ert Swish-nummer med ordernumret som meddelande, och du markerar ordern som betald i admin.

## Installera (cirka 10 minuter)

1. **Skapa kalkylarket.** Gå till sheets.new och döp arket till till exempel "Plattifiera ordrar".
2. **Lägg in skriptet.** I kalkylarket: Tillägg → Apps Script. Ta bort det som står där och klistra in hela `Code.gs`. Spara.
3. **Ställ in hemligheter.** I Apps Script: Projektinställningar (kugghjulet) → Skriptegenskaper → Lägg till:
   | Egenskap | Värde |
   |---|---|
   | `ADMIN_KEY` | En lång slumpad nyckel, minst 24 tecken. Du loggar in i admin med den. |
   | `OWNER_EMAIL` | Adressen som ska få en kopia av varje ny order |
   | `SWISH_NUMBER` | Ert Swish-nummer för handel, bara siffror, till exempel 1231234567 |
4. **Distribuera.** Distribuera → Ny distribution → Typ: Webbapp.
   - Kör som: **Jag**
   - Vem har åtkomst: **Alla**
   - Klicka Distribuera och godkänn behörigheterna (kalkylark och e-post).
5. **Koppla butiken.** Kopiera webbappens adress (slutar på `/exec`) och klistra in den som `apiUrl` i `config.js` i roten av repot. Byt också `swishNumber` till samma nummer som i steg 3.
6. **Testa.** Lägg en beställning på sajten med din egen e-post. Kontrollera att en rad dyker upp i fliken "Ordrar", att du får orderbekräftelsen och att ordern syns på `/admin.html`.

När du ändrar `Code.gs` senare: Distribuera → Hantera distributioner → Redigera → Version: Ny version. Adressen blir densamma.

## Hur det fungerar

- `createOrder` tar emot kunduppgifter och mönster, **räknar om priset själv** (199 / 349 kr, frakt 49 kr, fri frakt över 499 kr), ger ett ordernummer (PL-1001, PL-1002 …), sparar en rad och skickar orderbekräftelse till kunden och en kopia till `OWNER_EMAIL`.
- `adminList` och `adminUpdate` kräver `ADMIN_KEY`. När du markerar en order som **Betald** eller **Skickad** får kunden ett mejl.
- Kolumnen "Mönster (JSON)" är dold. Den innehåller mönstret som admin använder för packlista och A4-utskrift.

## Begränsningar att känna till

- Betalningen stäms av för hand: jämför Swish Handelscentrum (meddelandet = ordernumret) med ordrarna i admin.
- Gmail via Apps Script får skicka ungefär 100 mejl per dag med ett vanligt Google-konto och 1 500 med Google Workspace.
- Webbappen är öppen för alla att skicka ordrar till, precis som vilket beställningsformulär som helst. Priset kan inte manipuleras, men falska ordrar kan förekomma. De betalas aldrig och kan makuleras.
