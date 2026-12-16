#!/usr/bin/env node
/**
 * generate-navigation.js
 *
 * Skriver sidemenyen fra menu.json inn i alle HTML-sidene under /api.
 * Menyen ligger som statisk HTML i hver side, slik at den fungerer på
 * GitHub Pages uten byggesteg og uten JavaScript.
 *
 * Bruk (fra rotmappen i repoet):
 *   node tools/navigation/generate-navigation.js          oppdaterer sidene
 *   node tools/navigation/generate-navigation.js --check  feiler hvis en side ikke er oppdatert
 *
 * MENU.JSON
 * ---------
 * Hvert menypunkt har en "label" med norsk ("no") og engelsk ("en") tekst,
 * og kan ha "href" og/eller "children".
 *
 *   - "href" er stien til den norske siden, relativt til rotmappen. Den
 *     engelske menyen lenker til tvillingen med -EN foran .html når den
 *     finnes, ellers til samme side. Eksterne adresser (https://...) brukes
 *     som de er.
 *   - Et punkt med "children" blir en sammenleggbar kategori. Har det også
 *     "href", får kategorien en egen "Oversikt"-lenke til siden.
 *
 * Er målsiden på et annet språk enn menyen (ifølge <html lang>), merkes
 * lenken med f.eks. "(engelsk)". Merkingen forsvinner av seg selv når det
 * finnes en side på riktig språk.
 *
 * Generert HTML ligger mellom markørkommentarer (sidenav:...) i sidene og
 * skal ikke redigeres manuelt. Omdirigeringssider (meta refresh) hoppes over.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const API_DIR = path.join(ROOT, 'api');
const MENU_FILE = path.join(__dirname, 'menu.json');
const SCRIPT_FILE = 'js/sidenav.js';

const TEXT = {
    no: {
        navLabel: 'Dokumentasjon',
        overview: 'Oversikt',
        openMenu: 'Meny',
        closeMenu: 'Lukk meny',
        otherLanguage: { en: 'engelsk' },
    },
    en: {
        navLabel: 'Documentation',
        overview: 'Overview',
        openMenu: 'Menu',
        closeMenu: 'Close menu',
        otherLanguage: { no: 'Norwegian' },
    },
};

const GENERATED_NOTE = 'generert av tools/navigation/generate-navigation.js fra menu.json, ikke rediger manuelt';

const BLOCKS = {
    script: { start: `<!-- sidenav-script:start (${GENERATED_NOTE}) -->`, end: '<!-- sidenav-script:end -->' },
    toggle: { start: `<!-- sidenav-toggle:start (${GENERATED_NOTE}) -->`, end: '<!-- sidenav-toggle:end -->' },
    nav: { start: `<!-- sidenav:start (${GENERATED_NOTE}) -->`, end: '<!-- sidenav:end -->' },
};

const checkOnly = process.argv.includes('--check');

const langCache = new Map();

function readLang(relPath) {
    if (!langCache.has(relPath)) {
        const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
        const match = html.match(/<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i);
        langCache.set(relPath, match ? match[1].toLowerCase() : null);
    }
    return langCache.get(relPath);
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function isExternal(href) {
    return /^[a-z][a-z0-9+.-]*:/i.test(href);
}

function fileExists(relPath) {
    return fs.existsSync(path.join(ROOT, relPath));
}

function listHtmlFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) return listHtmlFiles(fullPath);
        return entry.name.endsWith('.html') ? [fullPath] : [];
    });
}

/** Finner målsiden for et menypunkt i gitt språk. */
function resolveTarget(href, lang) {
    if (isExternal(href)) return { external: true, url: href };

    if (!fileExists(href)) {
        throw new Error(`menu.json peker til en side som ikke finnes: ${href}`);
    }

    let target = href;
    if (lang === 'en') {
        const english = href.replace(/\.html$/, '-EN.html');
        if (english !== href && fileExists(english)) target = english;
    }
    return { external: false, path: target, lang: readLang(target) };
}

function validateMenu(items, trail = []) {
    items.forEach((item, index) => {
        const where = [...trail, item.label && item.label.no ? item.label.no : `#${index}`].join(' > ');
        if (!item.label || !item.label.no || !item.label.en) {
            throw new Error(`Menypunktet "${where}" mangler label.no eller label.en`);
        }
        if (!item.href && !(item.children && item.children.length)) {
            throw new Error(`Menypunktet "${where}" må ha href eller children`);
        }
        if (item.href) resolveTarget(item.href, 'no');
        if (item.children) validateMenu(item.children, [...trail, item.label.no]);
    });
}

/** Returnerer stien (liste av menypunkter) ned til første punkt som lenker til siden. */
function findTrail(items, lang, pagePath, trail = []) {
    for (const item of items) {
        const current = [...trail, item];
        if (item.href) {
            const target = resolveTarget(item.href, lang);
            if (!target.external && target.path === pagePath) return current;
        }
        if (item.children) {
            const found = findTrail(item.children, lang, pagePath, current);
            if (found) return found;
        }
    }
    return null;
}

function renderLink(item, label, ctx, indent) {
    const target = resolveTarget(item.href, ctx.lang);
    const attributes = [];
    let text = escapeHtml(label);

    if (target.external) {
        attributes.push(`href="${escapeHtml(target.url)}"`);
    } else {
        const relative = path.posix.relative(path.posix.dirname(ctx.pagePath), target.path);
        attributes.push(`href="${escapeHtml(relative)}"`);
        if (target.lang && target.lang !== ctx.lang) {
            attributes.push(`hreflang="${escapeHtml(target.lang)}"`);
            const languageName = TEXT[ctx.lang].otherLanguage[target.lang];
            if (languageName) text += ` (${escapeHtml(languageName)})`;
        }
    }

    if (item === ctx.activeItem) attributes.push('aria-current="page"');
    return `${indent}<li><a ${attributes.join(' ')}>${text}</a></li>`;
}

function renderItems(items, ctx, depth, groupName) {
    const indent = '    '.repeat(depth);
    const lines = [];

    items.forEach((item, index) => {
        const label = item.label[ctx.lang];

        if (!item.children || item.children.length === 0) {
            lines.push(renderLink(item, label, ctx, indent));
            return;
        }

        const isOpen = ctx.trail.includes(item);
        const childGroup = `${groupName}-${index + 1}`;
        lines.push(`${indent}<li>`);
        lines.push(`${indent}    <details name="${groupName}"${isOpen ? ' open' : ''}>`);
        lines.push(`${indent}        <summary>${escapeHtml(label)}</summary>`);
        lines.push(`${indent}        <ul>`);
        if (item.href) {
            lines.push(renderLink(item, TEXT[ctx.lang].overview, ctx, `${indent}            `));
        }
        lines.push(...renderItems(item.children, ctx, depth + 3, childGroup));
        lines.push(`${indent}        </ul>`);
        lines.push(`${indent}    </details>`);
        lines.push(`${indent}</li>`);
    });

    return lines;
}

function renderNav(menu, ctx) {
    return [
        BLOCKS.nav.start,
        `<nav id="sidenav" class="sidenav" aria-label="${escapeHtml(TEXT[ctx.lang].navLabel)}">`,
        '    <ul class="sidenav-list">',
        ...renderItems(menu.items, ctx, 2, 'sidenav'),
        '    </ul>',
        '</nav>',
        BLOCKS.nav.end,
        '',
        '',
    ].join('\n');
}

function renderToggle(ctx) {
    const text = TEXT[ctx.lang];
    return [
        `    ${BLOCKS.toggle.start}`,
        '    <button type="button" class="sidenav-toggle" aria-controls="sidenav" aria-expanded="true" hidden>',
        `        <span class="sidenav-toggle-open"><span aria-hidden="true">☰</span> ${escapeHtml(text.openMenu)}</span>`,
        `        <span class="sidenav-toggle-close"><span aria-hidden="true">✕</span> ${escapeHtml(text.closeMenu)}</span>`,
        '    </button>',
        `    ${BLOCKS.toggle.end}`,
        '',
    ].join('\n');
}

function renderScript(ctx) {
    const src = path.posix.relative(path.posix.dirname(ctx.pagePath), SCRIPT_FILE);
    return [
        `    ${BLOCKS.script.start}`,
        `    <script src="${escapeHtml(src)}"></script>`,
        `    ${BLOCKS.script.end}`,
        '',
    ].join('\n');
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeBlock(html, block) {
    const startPrefix = block.start.slice(0, block.start.indexOf(' ('));
    const pattern = new RegExp(
        `[ \\t]*${escapeRegExp(startPrefix)}[\\s\\S]*?${escapeRegExp(block.end)}[^\\S\\n]*\\n(?:[^\\S\\n]*\\n)?`,
        'g',
    );
    return html.replace(pattern, '');
}

function insertBefore(html, pattern, content, pagePath) {
    const match = html.match(pattern);
    if (!match) throw new Error(`Fant ikke ${pattern} i ${pagePath}`);
    return html.slice(0, match.index) + content + html.slice(match.index);
}

function updatePage(html, menu, ctx) {
    let result = html;
    for (const block of Object.values(BLOCKS)) result = removeBlock(result, block);

    result = insertBefore(result, /^[ \t]*<\/head>/m, renderScript(ctx), ctx.pagePath);
    result = insertBefore(result, /^[ \t]*<\/header>/m, renderToggle(ctx), ctx.pagePath);
    result = insertBefore(result, /^<main\b/m, renderNav(menu, ctx), ctx.pagePath);
    return result;
}

function main() {
    const menu = JSON.parse(fs.readFileSync(MENU_FILE, 'utf8'));
    validateMenu(menu.items);

    const changed = [];
    const notInMenu = [];
    let updated = 0;

    const pages = listHtmlFiles(API_DIR)
        .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
        .sort();

    for (const pagePath of pages) {
        const html = fs.readFileSync(path.join(ROOT, pagePath), 'utf8');
        if (/<meta\b[^>]*http-equiv\s*=\s*["']refresh["']/i.test(html)) continue;

        const lang = readLang(pagePath);
        if (!TEXT[lang]) throw new Error(`Ukjent eller manglende <html lang> i ${pagePath}`);

        const trail = findTrail(menu.items, lang, pagePath) || [];
        if (trail.length === 0) notInMenu.push(pagePath);

        const ctx = { lang, pagePath, trail, activeItem: trail[trail.length - 1] };
        const output = updatePage(html, menu, ctx);
        updated += 1;

        if (output !== html) {
            changed.push(pagePath);
            if (!checkOnly) fs.writeFileSync(path.join(ROOT, pagePath), output);
        }
    }

    if (notInMenu.length > 0) {
        console.log(`Sider med sidemeny som ikke selv er et menypunkt (${notInMenu.length}):`);
        notInMenu.forEach((page) => console.log(`  ${page}`));
    }

    if (checkOnly) {
        if (changed.length > 0) {
            console.error(`Sidemenyen er ikke oppdatert i ${changed.length} side(r):`);
            changed.forEach((page) => console.error(`  ${page}`));
            console.error('Kjør: node tools/navigation/generate-navigation.js');
            process.exitCode = 1;
        } else {
            console.log(`Sidemenyen er oppdatert i alle ${updated} sider.`);
        }
        return;
    }

    console.log(`Sidemeny generert for ${updated} sider (${changed.length} endret).`);
}

main();
