<script lang="ts">
	import { resolve } from '$app/paths';
	import type { EntreeCatalogue } from '#lib/jeux/index.ts';
	import { app } from '#lib/etat/app.svelte.ts';
	import Icone from './Icone.svelte';

	let { jeu }: { jeu: EntreeCatalogue } = $props();
	const favori = $derived(app.favoris.includes(jeu.id));
	const joueurs = $derived(
		jeu.joueurs.min === jeu.joueurs.max
			? `${jeu.joueurs.min} joueurs`
			: `${jeu.joueurs.min} à ${jeu.joueurs.max} joueurs`
	);
</script>

<li>
	<a href={resolve(`/nouvelle?jeu=${jeu.id}`)}>
		<span class="dessin"><Icone nom={jeu.symbole} /></span>
		<span><strong>{jeu.nom}</strong><span class="discret">{joueurs}</span></span>
	</a>
	<button
		type="button"
		aria-pressed={favori}
		aria-label="{jeu.nom} en favori"
		onclick={() => app.basculerFavori(jeu.id)}
	>
		<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" class={{ favori }}>
			<path
				d="M12 2.500l2.900 6.300 6.800.800-5 4.700 1.300 6.800L12 17.700l-6 3.400 1.300-6.800-5-4.700 6.800-.800z"
			/>
		</svg>
	</button>
</li>

<style>
	li {
		display: flex;
		background: var(--papier);
		border-radius: 0.375rem;
	}
	a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 4rem;
		padding: 0.5rem 0.25rem 0.5rem 0.5rem;
		text-decoration: none;
	}
	a:hover strong {
		text-decoration: underline;
	}
	a > span:last-child {
		display: grid;
		min-width: 0;
		line-height: 1.25;
	}
	.dessin {
		display: grid;
		place-items: center;
		flex: none;
		width: 3rem;
		height: 3rem;
		background: var(--ardoise);
		color: var(--craie);
		border-radius: 0.25rem;
	}
	button {
		flex: none;
		width: 3.25rem;
		background: none;
		border: 0;
		display: grid;
		place-items: center;
	}
	svg {
		fill: none;
		stroke: var(--encre);
		stroke-width: 1.75;
		stroke-linejoin: round;
	}
	svg.favori {
		fill: var(--bois);
		stroke: var(--bois);
	}
</style>
