# toll.github.io
Kilden til Tolletatens offentlige API-sider på toll.github.io

HTML-sidene med tilhørende innholdspesifikke spesifikke media-filer ligger under `/api` (og `/api/media`).
Bruk en eksisterende side i den aktuelle delen av `/api` som utgangspunkt for nye sider.

Styling ligger utrolig nok på `/style`.

Utgangspunktet for det som vises på https://toll.github.io er i `/index.html`. 

Norske sider har en engelsk tvilling med '-EN' foran .html, men resten av navnet likt, selv om det ser litt språkforvirret ut. ID-er på tagger i filene tas også med fra norsk til engelsk versjon, slik at alle lenker blir like, med/uten -EN i.

## Sidemeny

Sidemenyen på sidene under `/api` vedlikeholdes ett sted: `tools/navigation/menu.json`.
Etter endringer i menyen, eller når en ny side legges til under `/api`, kjør:

```
node tools/navigation/generate-navigation.js
```

Skriptet skriver menyen som statisk HTML inn i hver side (mellom `sidenav`-kommentarene), markerer aktiv side og åpner riktig gren.
Ikke rediger den genererte menyen direkte i sidene. Med `--check` kontrollerer skriptet at alle sider er oppdatert, uten å endre dem.

I `menu.json` angis den norske siden i `href`; den engelske menyen bruker automatisk `-EN`-tvillingen når den finnes.
Lenker til sider på et annet språk enn menyen merkes automatisk, for eksempel «(engelsk)».
