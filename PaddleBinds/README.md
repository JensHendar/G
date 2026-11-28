# PaddleBinds

WoW-addon för att binda de två bakknapparna på t.ex. 8BitDo Ultimate 2C.

## Installation
Kopiera mappen `PaddleBinds` till
`World of Warcraft\_<version>_\Interface\AddOns\` (t.ex. `_retail_` eller `_classic_era_`).

## Snabbstart
1. `/pb enable` och sedan `/reload` (slår på WoW:s inbyggda handkontrollstöd).
2. `/pb detect` och tryck på en bakknapp – du ser vad WoW kallar den (t.ex. `PADPADDLE1`).
3. `/pb set spell Frost Nova` och tryck sedan på bakknappen.

Övriga kommandon: `/pb bind <KNAPP> <typ> <namn>`, `/pb unbind <KNAPP>`, `/pb list`, `/pb status`.
Typer: `spell`, `macro`, `item`, `command` (t.ex. `JUMP`, `ACTIONBUTTON1`), `click`.

## Om bakknapparna inte syns som egna knappar
I XInput-läge (standard på PC) skickar Ultimate 2C bakknapparna som en kopia av en
vanlig knapp, eftersom XInput inte har några extra knappar. Om `/pb detect` visar t.ex.
`PAD1` i stället för något eget:
- Mappa bakknapparna i Steam Input (eller DS4Windows/reWASD/JoyToKey) till en
  tangentbordstangent, t.ex. `F13`/`F14` eller `CTRL-F1`. `/pb detect` fångar även
  tangentbordstryck, så du kan binda dem på samma sätt.
