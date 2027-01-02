/* Réglages d'avant les noms en anglais : traduits avant le premier affichage, pour garder le thème choisi. */
(function () {
	try {
		var s = localStorage;
		var renommer = function (ancien, nom, traduire) {
			var v = s.getItem(ancien);
			if (v === null) return;
			s.removeItem(ancien);
			v = traduire(v);
			if (v && s.getItem(nom) === null) s.setItem(nom, v);
		};
		var mots = function (liste) {
			return function (v) {
				return v.split(' ').map(function (m) { return liste[m] || m; }).join(' ');
			};
		};
		var non = mots({ non: 'no' });
		var etape = function (v) {
			var d = JSON.parse(v || 'null');
			return d && JSON.stringify({ request: d.demande, proof: d.preuve, email: d.email, sentAt: d.envoyeLe, expiresAt: d.expireLe });
		};
		var t = { clair: 'light', sombre: 'dark' }[s.getItem('theme')];
		if (t) s.setItem('theme', t);
		if (s.getItem('invite-email') === 'non') s.setItem('invite-email', 'no');
		renommer('installer', 'install', non);
		renommer('jeu', 'game', String);
		renommer('accueil', 'home', mots({ reprise: 'resume', rejouer: 'replay', jeux1: 'games1', jeux2: 'games2' }));
		renommer('ambiance', 'mood', function () { return ''; });
		renommer('entree:/entrer', 'step:/email-sign-in', etape);
		renommer('entree:/acces/email', 'step:/access/email', etape);
		renommer('entree:preuve', 'step:proof', etape);
	} catch (e) {
		/* Stockage bloqué : rien à traduire. */
	}
})();

/* Avant le premier affichage : thème choisi, et place réservée aux parties en
   cours pour que l'accueil ne bouge pas quand elles s'affichent. */
(function () {
	try {
		var h = document.documentElement;
		var t = localStorage.getItem('theme');
		if (t === 'light' || t === 'dark') h.dataset.theme = t;
		/* Une partie rechargée retrouve ses couleurs sans clignoter. */
		if (/\/partie\/?$/.test(location.pathname)) {
			h.dataset.mood = localStorage.getItem('mood') || 'table';
			var j = localStorage.getItem('game');
			if (j) h.dataset.game = j;
			var c = localStorage.getItem('colors');
			if (j && c && c.indexOf("[data-game='" + j + "']") === 0) {
				var couleurs = new CSSStyleSheet();
				couleurs.replaceSync(c);
				document.adoptedStyleSheets = [couleurs];
			}
		}
		/* Une feuille libre n'a pas de vidéo de règles : aucune place à garder. */
		if (/\/nouvelle\/?$/.test(location.pathname) && /^(feuille-libre|$)/.test(new URLSearchParams(location.search).get('jeu') || ''))
			h.dataset.noVideo = '';
		h.dataset.home = localStorage.getItem('home') || '';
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
	h.dataset.install = mode;
	try {
		if (localStorage.getItem('install') === 'no') h.dataset.installHidden = '';
	} catch (e) {
		/* Stockage bloqué : la proposition reste. */
	}
	/* Chrome et Edge peuvent l'envoyer avant que l'application soit prête. */
	addEventListener('beforeinstallprompt', function (e) {
		e.preventDefault();
		self.invitation = e;
	});
	addEventListener('appinstalled', function () {
		delete h.dataset.install;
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
			var s = "[data-game='" + id + "']";
			var image = "url('" + dossier + id + "-fond.webp')";
			/* 74% et 0.1 : scripts/themes.ts calcule les contrastes avec ces valeurs. */
			return (
				s + s + s + '{--image:' + image +
				';--slate-background:linear-gradient(color-mix(in srgb,var(--slate) 74%,transparent) 0 0),' + image + ' 50% 35%/cover' +
				';--mask:none;--page-pattern:none;--page-background:' + image + ' 50% 30%/cover' +
				';--page-mask:linear-gradient(to top,#000 35%,transparent);--page-opacity:0.1;--page-height:70vh}'
			);
		});
		var feuille = new CSSStyleSheet();
		feuille.replaceSync('@supports (color:light-dark(#000,#fff)){' + css.join('') + '}');
		document.adoptedStyleSheets = [].concat(Array.from(document.adoptedStyleSheets), feuille);

		var charger = function (id, sorte) {
			if (jeux.indexOf(id) >= 0) new Image().src = dossier + id + '-' + sorte + '.webp';
		};
		var jeu = new URLSearchParams(location.search).get('jeu');
		if (jeu && self.visuels[jeu] && self.visuels[jeu].logo) charger(jeu, 'logo');
		document.addEventListener('DOMContentLoaded', function () {
			var boites = document.querySelectorAll('[data-cover]');
			for (var i = 0; i < boites.length && i < 4; i++) charger(boites[i].dataset.cover, 'couverture');
		});
	} catch (e) {
		/* Navigateur ancien : le jeu garde les couleurs de son ambiance. */
	}
})();
