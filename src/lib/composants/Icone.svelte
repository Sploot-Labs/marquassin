<script lang="ts" module>
	/* Dessins originaux, sur une grille de 24. */
	const traits: Record<string, string> = {
		retour: 'M15 5l-7 7 7 7',
		annuler: 'M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
		retablir: 'M16 5l4.5 4.5L16 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3',
		tableau: 'M4 5h16v14H4zM4 10h16M10 5v14',
		options: 'M4 7h16M4 12h16M4 17h16',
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
