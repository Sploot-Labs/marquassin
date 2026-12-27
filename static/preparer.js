/* Avant le premier affichage : thème choisi, et place réservée aux parties en
   cours pour que l'accueil ne bouge pas quand elles s'affichent. */
(function () {
	try {
		var h = document.documentElement;
		var t = localStorage.getItem('theme');
		if (t === 'clair' || t === 'sombre') h.dataset.theme = t;
		/* Une partie rechargée retrouve ses couleurs sans clignoter. */
		if (/\/partie\/?$/.test(location.pathname)) {
			h.dataset.ambiance = localStorage.getItem('ambiance') || 'table';
			var j = localStorage.getItem('jeu');
			if (j) h.dataset.jeu = j;
		}
		/* Une feuille libre n'a pas de vidéo de règles : aucune place à garder. */
		if (/\/nouvelle\/?$/.test(location.pathname) && /^(feuille-libre|$)/.test(new URLSearchParams(location.search).get('jeu') || ''))
			h.dataset.sansVideo = '';
		h.dataset.accueil = localStorage.getItem('accueil') || '';
	} catch (e) {
		/* Stockage bloqué : le thème du système s'applique. */
	}
})();

/* Installer sur l'écran d'accueil : la proposition n'apparaît que si ce navigateur sait le faire,
   et sa place est connue avant le premier affichage. */
(function () {
	var h = document.documentElement;
	var u = navigator.userAgent;
	var firefox = /Firefox\//.test(u);
	var mode = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'ios'
		: /Android/.test(u) ? (firefox ? 'firefox-android' : 'chrome-android')
		: firefox ? (/Windows/.test(u) ? 'firefox-windows' : '')
		: /Chrome\//.test(u) ? 'chrome'
		: /Macintosh.*Safari\//.test(u) ? 'safari-mac' : '';
	if (!mode || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return;
	h.dataset.installer = mode;
	try {
		if (localStorage.getItem('installer') === 'non') h.dataset.installerMasque = '';
	} catch (e) {
		/* Stockage bloqué : la proposition reste. */
	}
	/* Chrome et Edge peuvent l'envoyer avant que l'application soit prête. */
	addEventListener('beforeinstallprompt', function (e) {
		e.preventDefault();
		self.invitation = e;
	});
	addEventListener('appinstalled', function () {
		delete h.dataset.installer;
	});
})();

/* Avec un pack d'images : les fonds de chaque jeu avant le premier affichage, et les images
   du haut de l'écran sans attendre l'application. */
(function () {
	var jeux = Object.keys(self.visuels || {});
	if (!jeux.length) return;
	try {
		var dossier = new URL('visuels/', document.currentScript.src).href;
		var css = jeux.map(function (id) {
			var s = "[data-jeu='" + id + "']";
			var image = "url('" + dossier + id + "-fond.webp')";
			/* 74% et 0.1 : outils/ambiances.ts calcule les contrastes avec ces valeurs. */
			return (
				s + s + s + '{--image:' + image +
				';--fond-ardoise:linear-gradient(color-mix(in srgb,var(--ardoise) 74%,transparent) 0 0),' + image + ' 50% 35%/cover' +
				';--masque:none;--motif-page:none;--fond-page:' + image + ' 50% 30%/cover' +
				';--masque-page:linear-gradient(to top,#000 35%,transparent);--opacite-page:0.1;--haut-page:70vh}'
			);
		});
		var feuille = new CSSStyleSheet();
		feuille.replaceSync('@supports (color:light-dark(#000,#fff)){' + css.join('') + '}');
		document.adoptedStyleSheets = [feuille];

		var charger = function (id, sorte) {
			if (jeux.indexOf(id) >= 0) new Image().src = dossier + id + '-' + sorte + '.webp';
		};
		var jeu = new URLSearchParams(location.search).get('jeu');
		if (jeu && self.visuels[jeu] && self.visuels[jeu].logo) charger(jeu, 'logo');
		document.addEventListener('DOMContentLoaded', function () {
			var boites = document.querySelectorAll('[data-couverture]');
			for (var i = 0; i < boites.length && i < 4; i++) charger(boites[i].dataset.couverture, 'couverture');
		});
	} catch (e) {
		/* Navigateur ancien : le jeu garde les couleurs de son ambiance. */
	}
})();
