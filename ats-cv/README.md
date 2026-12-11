# ATS-anpassa ditt CV

En statisk webbsida utan server. Du drar in ett CV (PDF, .docx eller .txt) och får tillbaka samma CV i en layout som rekryteringssystem (ATS) kan läsa. Texten skrivs aldrig om, bara layouten ändras.

## Använda

Öppna `ats-cv/index.html` i en webbläsare. Det går att dubbelklicka på filen, eller lägga mappen på valfri statisk hosting (t.ex. GitHub Pages). Allt körs i webbläsaren och ingen fil laddas upp någonstans.

## Vad som görs

- Flerkolumnslayouter (sidopaneler) i PDF:er läses om till en kolumn i läsordning.
- Tabeller, textrutor och sidhuvud/sidfot i Word blir vanlig löptext.
- Ikoner (Font Awesome, emoji) tas bort. Egna punkttecken (➢ ● ✓ …) blir riktiga punktlistor.
- Sektionsrubriker (Profil, Erfarenhet, Utbildning, Skills …) blir riktiga rubriker.
- Radbrytningar mitt i meningar (från PDF) slås ihop.
- Datum och ort till höger hamnar på en högertabb i stället för i en tabell.
- Ett typsnitt (Calibri/Carlito), svart text, inga bilder, färger eller grafik.

Efteråt jämförs alla ord i originalet med resultatet, och sidan visar om något saknas eller har tillkommit.

## Export

- **Word (.docx)**: det format ATS läser bäst.
- **PDF**: med inbäddat typsnitt och sökbar text.
- **Text (.txt)**

## Begränsningar

- Inskannade PDF:er (bilder) innehåller ingen text och kan inte läsas.
- Gamla `.doc`-filer stöds inte. Spara om dem som `.docx`.
- Punkttecken som en PDF ritat som grafik i stället för text känns inte igen som punkter.

## Bibliotek (i `vendor/`)

pdf.js 3.11, mammoth 1.13, docx 9.16, jsPDF 4.2, typsnittet Carlito (SIL OFL 1.1).
