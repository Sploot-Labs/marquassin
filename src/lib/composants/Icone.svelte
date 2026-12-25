<script lang="ts" module>
	/* Dessins originaux, sur une grille de 24. */
	const traits: Record<string, string> = {
		retour: 'M15 5l-7 7 7 7',
		annuler: 'M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
		retablir: 'M16 5l4.5 4.5L16 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3',
		tableau: 'M4 5h16v14H4zM4 10h16M10 5v14',
		options: 'M4 7h16M4 12h16M4 17h16',
		photo: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
		plus: 'M12 5v14M5 12h14',
		moins: 'M5 12h14',
		fermer: 'M6 6l12 12M18 6L6 18',
		effacer: 'M9 6h11v12H9l-5-6zM12.5 10l4 4M16.5 10l-4 4',
		loupe: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L20 20',
		jouer: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
		historique: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4.5l3 2',
		stats: 'M5 20v-7M12 20V4M19 20v-11',
		joueurs: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 5.5a3 3 0 0 1 0 5.500M17 14.300c2.100.5 3.500 2.300 3.500 4.700',
		reglages: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.500v5M9 13.500v5',
		imprimer: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
		haut: 'M6 14l6-6 6 6',
		bas: 'M6 10l6 6 6-6',
		crayon: 'M5 19l1-4L16.500 4.500l3 3L9 18z',
		feuille: 'M5 19C5 9 11 5 20 4c0 9-4 15-13 14M5 20l8-9',
		grille: 'M5 4h4v5H5zM10 4h4v5h-4zM15 4h4v5h-4zM5 10h4v5H5zM10 10h4v5h-4zM15 10h4v5h-4zM5 16h14v4H5z',
		de: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
		ancre: 'M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M12 7v14M8 10.500h8M4.500 13c0 5 3.500 8 7.500 8s7.500-3 7.500-8',
		temple: 'M3.500 9L12 4l8.500 5zM6 9v8M10 9v8M14 9v8M18 9v8M3.500 20h17M5 17h14',
		equipe: 'M7 5a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M17 5a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M3 18c0-3 1.500-5 4-5s4 2 4 5M13 18c0-3 1.500-5 4-5s4 2 4 5',
		couronne: 'M4 18L3 7l5 4 4-7 4 7 5-4-1 11z',
		luciole: 'M12 11c3 0 4 2.500 4 5s-2 5-4 5-4-2.500-4-5 1-5 4-5M9.500 8a2.500 2.500 0 1 0 5 0 2.500 2.500 0 0 0-5 0M9 11C5 6 2 8 2.500 11S6 14 8 13M15 11c4-5 7-3 6.500 0S18 14 16 13',
		immeuble: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
		train: 'M3 6h6v10H3zM9 9h11v7H9M15 9V5h4M6 19h.01M12 19h.01M17 19h.01M20 16l2 3',
		dino: 'M2 18c3-5 6-6 10-5 2-3 2-8 6-9 3 0 4 3 1 4-2 1-1 6-3 9v4h-3v-3H8v3H5v-4',
		patte: 'M12 12c3.500 0 6 3 6 5.500S15 20 12 19c-3 1-6 .500-6-1.500S8.500 12 12 12M5 10h.01M9 5.500h.01M15 5.500h.01M19 10h.01',
		epi: 'M12 21V9M12 9c-2.500-2-2.500-4 0-7 2.500 3 2.500 5 0 7M12 14c-3 0-5-1.500-5-4.500M12 14c3 0 5-1.500 5-4.500M12 18c-3 0-5-1.500-5-4.500M12 18c3 0 5-1.500 5-4.500',
		cartes: 'M4 7l7-3 5 13-7 3zM14 5h6v14h-4',
		bombe: 'M10 8a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M14.500 9.500l2-2c1.500-2 4 0 3 2M20 3v.01',
		avion: 'M12 2c1.500 0 2 2 2 4v3l7 4v2.500L14 13.500V18l2.500 2v1.500L12 20.500l-4.500 1V20L10 18v-4.500l-7 2V13l7-4V6c0-2 .500-4 2-4z',
		tour: 'M5 21V5h3v3h2.500V5h3v3H16V5h3v16zM10 21v-5h4v5',
		poisson: 'M3 12c4-6 10-6 14 0-4 6-10 6-14 0M17 12l4-4v8zM7 11.500h.01',
		enveloppe: 'M3 5h18v14H3zM3 6l9 7 9-7',
		robot: 'M5 9h14v11H5zM12 9V4M9 14h.01M15 14h.01M9.500 17h5',
		ballon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8l4 3-1.500 4.500h-5L8 11z',
		plante: 'M12 15V9M12 12C8 12 5 9 5 4c4 0 7 3 7 8M12 10c0-4 3-6 7-6 0 4-3 6-7 6M7 15h10l-1.500 6h-7z',
		piece: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
		epee: 'M20 4l-1 5L9 19l-4-4L15 5zM4 11l9 9M6.500 17.500L3 21',
		compte: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.500 20c0-4 3.500-6 7.500-6s7.500 2 7.500 6'
	};
	const pleins: Record<string, string> = {
		triangle: 'M12 4l9 16H3z',
		rond: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
		carre: 'M5 5h14v14H5z',
		losange: 'M12 2.500l8 9.500-8 9.500L4 12z',
		etoile: 'M12 2.500l2.900 6.300 6.800.800-5 4.700 1.300 6.800L12 17.700l-6 3.400 1.300-6.800-5-4.700 6.800-.800z',
		coeur: 'M12 20.500C5 15.500 3 12 3 8.700 3 6 5 4 7.500 4 9.500 4 11 5 12 6.700 13 5 14.500 4 16.500 4 19 4 21 6 21 8.700c0 3.300-2 6.800-9 11.800z',
		trefle: 'M12 3a4 4 0 0 1 3.700 5.500A4 4 0 1 1 13.300 15l1.700 6H9l1.700-6a4 4 0 1 1-2.400-6.500A4 4 0 0 1 12 3z',
		lune: 'M15 3a9 9 0 1 0 6 13.500A8 8 0 0 1 15 3z',
		goutte: 'M12 2.500c4 5 6.500 8 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10.500 8 7.500 12 2.500z',
		eclair: 'M14 2L5 13.500h5.500L9 22l10-12.500h-6z',
		croix: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
		hexagone: 'M7 3.500h10l5 8.500-5 8.500H7L2 12z'
	};
	export const SYMBOLES = Object.keys(pleins);
</script>

<script lang="ts">
	let { nom, taille = 1.5 }: { nom: string; taille?: number } = $props();
	const plein = $derived(pleins[nom]);
</script>

<svg
	viewBox="0 0 24 24"
	width="{taille}em"
	height="{taille}em"
	aria-hidden="true"
	focusable="false"
	fill={plein ? 'currentColor' : 'none'}
	stroke={plein ? 'none' : 'currentColor'}
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"><path d={plein ?? traits[nom] ?? traits.crayon} /></svg
>

<style>
	svg {
		flex: none;
		display: block;
	}
</style>
