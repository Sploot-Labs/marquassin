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
		h.dataset.accueil = localStorage.getItem('accueil') || '';
	} catch (e) {
		/* Stockage bloqué : le thème du système s'applique. */
	}
})();
