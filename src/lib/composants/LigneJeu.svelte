<script lang="ts">
	import { resolve } from '$app/paths';
	import type { EntreeCatalogue } from '#lib/jeux/index.ts';
	import { app } from '#lib/etat/app.svelte.ts';
	import Couverture from './Couverture.svelte';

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
		<span class="boite" data-ambiance={jeu.ambiance ?? 'table'} data-jeu={jeu.id}><Couverture jeu={jeu.id} symbole={jeu.symbole} /></span>
		<strong>{jeu.nom}</strong>
		<span class="discret">{joueurs}</span>
	</a>
	<button
		type="button"
		aria-pressed={favori}
		aria-label="{jeu.nom} en favori"
		onclick={() => app.basculerFavori(jeu.id)}
	>
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" class={{ favori }}>
			<path
				d="M12 2.500l2.900 6.300 6.800.800-5 4.700 1.300 6.800L12 17.700l-6 3.400 1.300-6.800-5-4.700 6.800-.800z"
			/>
		</svg>
	</button>
</li>

<style>
	li {
		position: relative;
		min-width: 0;
	}
	a {
		display: grid;
		line-height: 1.25;
		text-decoration: none;
		border-radius: var(--r2);
	}
	.boite {
		margin-bottom: 0.5rem;
		transition: transform 160ms ease-out;
	}
	a:hover .boite {
		transform: translateY(-0.25rem);
	}
	a:active .boite {
		transform: scale(0.97);
	}
	strong {
		font-weight: 700;
	}
	.discret {
		font-size: 0.9rem;
	}
	/* Zone de 48 px, pastille plus petite : l'illustration reste visible. */
	button {
		position: absolute;
		top: 0;
		right: 0;
		width: 3rem;
		height: 3rem;
		padding: 0;
		display: grid;
		place-items: center;
		background: radial-gradient(circle, rgb(11 17 22 / 0.78) 1.05rem, transparent 1.1rem);
		border: 0;
	}
	button:focus-visible {
		outline-offset: -4px;
		border-radius: 50%;
	}
	svg {
		fill: none;
		stroke: #fff;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	svg.favori {
		fill: #ffcf4a;
		stroke: #ffcf4a;
	}
</style>
