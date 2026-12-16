/*
 * Vis/skjul sidemenyen på dokumentasjonssidene.
 *
 * Skriptet lastes i <head> slik at lagret tilstand settes før siden tegnes.
 * Valget lagres separat for desktop og mobil. Uten JavaScript er menyen alltid
 * synlig og vis/skjul-knappen skjult.
 */
(function () {
    var root = document.documentElement;
    var mobileQuery = window.matchMedia('(max-width: 767.98px)');
    var closedClass = 'docs-nav-closed';

    function storageKey() {
        return 'toll-docs-nav-' + (mobileQuery.matches ? 'mobile' : 'desktop');
    }

    function readPreference() {
        try {
            return window.localStorage.getItem(storageKey());
        } catch (error) {
            return null;
        }
    }

    function savePreference(open) {
        try {
            window.localStorage.setItem(storageKey(), open ? 'open' : 'closed');
        } catch (error) {
            // Lagring kan være blokkert; valget gjelder da bare denne sidevisningen.
        }
    }

    function preferredOpen() {
        var preference = readPreference();
        if (preference === null) {
            return !mobileQuery.matches;
        }
        return preference === 'open';
    }

    root.classList.toggle(closedClass, !preferredOpen());

    document.addEventListener('DOMContentLoaded', function () {
        var toggle = document.querySelector('.docs-nav-toggle');
        var nav = document.getElementById('docs-nav');
        if (!toggle || !nav) {
            root.classList.remove(closedClass);
            return;
        }

        var icon = toggle.querySelector('.docs-nav-toggle__icon');
        var label = toggle.querySelector('.docs-nav-toggle__label');

        function render(open) {
            root.classList.toggle(closedClass, !open);
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            icon.textContent = open ? '\u2715' : '\u2630';
            label.textContent = toggle.getAttribute(open ? 'data-label-close' : 'data-label-open');
        }

        function onBreakpointChange() {
            render(preferredOpen());
        }

        toggle.addEventListener('click', function () {
            var open = root.classList.contains(closedClass);
            savePreference(open);
            render(open);
        });

        if (mobileQuery.addEventListener) {
            mobileQuery.addEventListener('change', onBreakpointChange);
        } else {
            mobileQuery.addListener(onBreakpointChange);
        }

        render(preferredOpen());
        toggle.hidden = false;

        // Vis aktiv side når menyen er høyere enn skjermen (desktop).
        var current = nav.querySelector('[aria-current="page"]');
        if (current && nav.scrollHeight > nav.clientHeight) {
            nav.scrollTop = current.offsetTop - nav.clientHeight / 3;
        }
    });
})();
