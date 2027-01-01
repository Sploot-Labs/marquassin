<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/shared/components/Icon.svelte';

	const matches = [
		['Pour jouer', [
			['/feuilles', 'Mes feuilles', 'Créer le décompte d\'un jeu qui manque', 'crayon'],
			['/demander', 'Demander un jeu', 'Pour qu\'il rejoigne la bibliothèque', 'enveloppe'],
			['/tirage', 'Tirer au sort', 'Un premier joueur, ou des groupes', 'de'],
			['/imprimer', 'Imprimer', 'Des feuilles vierges à la taille de la boîte', 'imprimer']
		]],
		['Vous et l\'application', [
			['/reglages', 'Réglages', 'Thème, écran allumé, sauvegarde', 'reglages'],
			['/compte', 'Compte', 'Facultatif, pour plusieurs appareils', 'compte'],
			['/groupes', 'Famille et amis', 'Groupes et classements', 'equipe']
		]]
	] as const;
</script>

<svelte:head><title>Plus, Marquassin</title></svelte:head>
<div class="stack screen">
	<h1>Plus</h1>
	{#each matches as [title, links] (title)}
		<section class="stack tight">
			<h2>{title}</h2>
			<ul class="paper">
				{#each links as [route, name, what, icon] (route)}
					<li><a href={resolve(route)}><span class="circle"><Icon name={icon} /></span><span><strong>{name}</strong> <span class="quiet">{what}</span></span><span class="arrow"><Icon name="retour" size={1.1} /></span></a></li>
				{/each}
			</ul>
		</section>
	{/each}
	{#if __APP_VERSION__}<p class="quiet">Marquassin, version {__APP_VERSION__}</p>{/if}
</div>

<style>
	section {
		max-width: 46rem;
	}
	ul {
		padding: 0.25rem 1rem;
	}
	li + li {
		border-top: 1px solid var(--stroke-soft);
	}
	a {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.75rem;
		min-height: 4rem;
		padding-block: 0.5rem;
		line-height: 1.3;
		text-decoration: none;
	}
	a:hover strong {
		text-decoration: underline;
	}
	strong,
	.quiet {
		display: block;
	}
	.quiet {
		font-size: 0.9rem;
	}
	.circle {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: var(--r1);
		background: var(--mat-inset);
	}
	.arrow {
		rotate: 180deg;
		color: var(--ink-2);
	}
</style>
