(function () {
    'use strict';

    var root = document.documentElement;
    var mobileQuery = window.matchMedia('(max-width: 768px)');

    function storageKey() {
        return 'toll.sidenav.' + (mobileQuery.matches ? 'mobile' : 'desktop');
    }

    function storedState() {
        try {
            return window.localStorage.getItem(storageKey());
        } catch (e) {
            return null;
        }
    }

    function storeState(state) {
        try {
            window.localStorage.setItem(storageKey(), state);
        } catch (e) {
            // Uten tilgang til localStorage huskes ikke valget, men menyen virker.
        }
    }

    function preferredState() {
        var state = storedState();
        if (state === 'open' || state === 'closed') return state;
        return mobileQuery.matches ? 'closed' : 'open';
    }

    function applyState(state) {
        root.setAttribute('data-sidenav', state);
        var toggle = document.querySelector('.sidenav-toggle');
        if (toggle) toggle.setAttribute('aria-expanded', String(state === 'open'));
    }

    // Kjøres i <head> før siden tegnes, slik at menyen ikke blinker på mobil.
    applyState(preferredState());

    document.addEventListener('DOMContentLoaded', function () {
        var nav = document.getElementById('sidenav');
        var toggle = document.querySelector('.sidenav-toggle');
        if (!nav || !toggle) {
            root.removeAttribute('data-sidenav');
            return;
        }

        applyState(root.getAttribute('data-sidenav'));
        toggle.hidden = false;

        toggle.addEventListener('click', function () {
            var next = root.getAttribute('data-sidenav') === 'open' ? 'closed' : 'open';
            applyState(next);
            storeState(next);
        });

        var onViewportChange = function () {
            applyState(preferredState());
        };
        if (mobileQuery.addEventListener) {
            mobileQuery.addEventListener('change', onViewportChange);
        } else {
            mobileQuery.addListener(onViewportChange);
        }
    });
})();
