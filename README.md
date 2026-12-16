# toll.github.io
Kilden til Tolletatens offentlige API-sider på toll.github.io

HTML-sidene med tilhørende innholdspesifikke spesifikke media-filer ligger under `/api` (og `/api/media`).
Bruk en eksisterende side i den aktuelle delen av `/api` som utgangspunkt for nye sider.

Styling ligger utrolig nok på `/style`.

Utgangspunktet for det som vises på https://toll.github.io er i `/index.html`. 

Norske sider har en engelsk tvilling med '-EN' foran .html, men resten av navnet likt, selv om det ser litt språkforvirret ut. ID-er på tagger i filene tas også med fra norsk til engelsk versjon, slik at alle lenker blir like, med/uten -EN i.

## Dokumentasjonssider og sidemeny

GitHub Pages bygger nettstedet med Jekyll. Dokumentasjonssidene under `/api` bruker den felles layouten `_layouts/api.html`, som legger på `<head>`, toppfeltet, sidemenyen og bunnteksten. `index.html`, `index-EN.html` og videresendingssidene til Swagger har ikke front matter og publiseres uendret.

En dokumentasjonsside starter med front matter og deretter sidens eget `<main>`-element med brødsmulesti og innhold:

```html
---
layout: api
lang: "no"
title: "Melde og opplysning"
description: "Tolletatens API for melde- og opplysning"
alternate_url: "melde-og-opplysning-EN.html"
---
<main class="melde-og-opplysning">
    ...
</main>
```

- `lang` er `"no"` eller `"en"` og styrer språket i toppfeltet, menyen og bunnteksten. Skriv `"no"` i anførselstegn, ellers tolker YAML verdien som `false`.
- `alternate_url` er lenken til siden på det andre språket (språkknappen i toppfeltet).

Menyen vedlikeholdes ett sted: `_data/docs_nav.yml`. Hvert punkt har `title_no`/`title_en` og `url_no`/`url_en`. Mangler en side på ett språk, lenker menyen til siden på det andre språket og merker den med «(engelsk)» eller «(Norwegian)». Punkter med `children` blir sammenleggbare kategorier, og har kategorien en egen side, vises den som «Oversikt». Aktiv side og riktig gren markeres automatisk. Tekster i layouten ligger i `_data/docs_i18n.yml`.

Komponentene ligger i `_includes/` (`docs-header.html`, `docs-nav.html`, `docs-nav-items.html`, `docs-nav-link.html`, `docs-footer.html`). Stilene ligger i `style/api.css`, og vis/skjul-knappen styres av `js/docs-nav.js`.

### Forhåndsvisning og kontroll

For lokal forhåndsvisning trenger du Ruby og Bundler. Jekyll og GitHub Pages-pluginene installeres fra `Gemfile` med Bundler. Python 3 trengs for å kjøre lenke- og meny-kontrollen; den bruker bare standardbiblioteket. Node.js trengs ikke for disse stegene.

#### macOS-oppsett med Homebrew og rbenv

Ruby 3.3.10 fungerte med dette oppsettet. Installer rbenv og ruby-build:

```sh
brew install rbenv ruby-build
```

Initialiser rbenv i den aktive terminalen. Bruk kommandoen som passer til skallet ditt:

```sh
# zsh
eval "$(rbenv init - zsh)"

# bash (bruk denne i stedet for zsh-kommandoen)
eval "$(rbenv init - bash)"
```


Installer og aktiver Ruby, installer Bundler, og installer prosjektets gems:

```sh
RUBY_BUILD_HTTP_CLIENT=curl rbenv install 3.3.10 # Ved behov kan du tvinge ruby-build til å bruke `curl` ved installasjon av Ruby. Dette unngår problemet med en inkompatibel `aria2c`-binærfil på Mac  
rbenv shell 3.3.10
ruby --version
gem install bundler
rbenv rehash
bundle install
```

`rbenv shell 3.3.10` aktiverer Ruby bare i gjeldende terminaløkt. Kjør kommandoen på nytt i en ny terminal. Kontroller at `ruby --version` viser Ruby 3.3.10 før du kjører Bundler.

#### Forhåndsvisning

Kjør Jekyll lokalt:

```sh
bundle exec jekyll serve --livereload
```

Åpne adressen Jekyll skriver ut, vanligvis <http://127.0.0.1:4000>. Serveren bygger nettstedet til `_site` og oppdaterer forhåndsvisningen når filer endres.

#### Bygg og kontroller

Workflowen `.github/workflows/validate-site.yml` bygger nettstedet med GitHub Pages-byggeren på pull requests og på `master`, og kjører `tools/check_site.py`. Workflowen publiserer ingenting. Kjør tilsvarende bygg og kontroll lokalt:

```sh
bundle exec jekyll build
python3 tools/check_site.py _site
```

Kontrollen sjekker lokale lenker, anker og sidemenyen i det ferdigbygde nettstedet. Eksterne lenker sjekkes ikke.
