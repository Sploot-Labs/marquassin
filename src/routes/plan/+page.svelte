<script lang="ts">
	import { resolve } from '$app/paths';
	const pages = [
		['/', 'Jouer', 'parties en cours et bibliothèque de jeux'],
		['/tirage', 'Tirer au sort', 'le premier joueur ou des groupes, avec les doigts'],
		['/historique', 'Historique', 'toutes les parties'],
		['/statistiques', 'Statistiques', 'records et classement'],
		['/joueurs', 'Joueurs', 'noms, couleurs et avatars'],
		['/feuilles', 'Mes feuilles', 'vos propres décomptes'],
		['/feuilles/creer', 'Créer une feuille', 'sans code'],
		['/demander', 'Demander un jeu', 'quand il manque à la bibliothèque'],
		['/imprimer', 'Imprimer', 'feuilles vierges à la taille de la boîte, en A4 ou en A5'],
		['/plus', 'Plus', 'tous les autres écrans'],
		['/reglages', 'Réglages', 'thème, export et import'],
		['/compte', 'Compte', 'synchronisation facultative'],
		['/groupes', 'Famille et amis', 'groupes et classements'],
		['/confidentialite', 'Confidentialité', 'ce qui est enregistré, et où'],
		['/accessibilite', 'Accessibilité', 'déclaration et contact']
	] as const;
</script>

<svelte:head><title>Plan du site, Marquassin</title></svelte:head>
<div class="stack">
	<h1>Plan du site</h1>
	<ul>
		{#each pages as [route, name, what] (route)}<li><a href={resolve(route)}>{name}</a> : {what}</li>{/each}
	</ul>
</div>

<style>
	li {
		min-height: 2.75rem;
		align-content: center;
	}
</style>
