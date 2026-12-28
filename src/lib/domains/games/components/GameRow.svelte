<script lang="ts">
	import { resolve } from '$app/paths';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import type { CatalogEntry } from '../model/catalog-entry.ts';
	import Cover from './Cover.svelte';

	let { game }: { game: CatalogEntry } = $props();
	const favorite = $derived(app.favorites.includes(game.id));
	const playerCount = $derived(
		game.joueurs.min === game.joueurs.max
			? `${game.joueurs.min} joueurs`
			: `${game.joueurs.min} à ${game.joueurs.max} joueurs`
	);
</script>

<li>
	<a href={resolve(`/nouvelle?jeu=${game.id}`)}>
		<span class="boite" data-ambiance={game.ambiance ?? 'table'} data-jeu={game.id}><Cover game={game.id} symbol={game.symbole} /></span>
		<strong>{game.nom}</strong>
		<span class="discret">{playerCount}</span>
	</a>
	<button
		type="button"
		aria-pressed={favorite}
		aria-label="{game.nom} en favori"
		onclick={() => app.toggleFavorite(game.id)}
	>
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" class={{ favori: favorite }}>
			<path
				d="M11.48 3.19q.52-1.19 1.04 0l1.9 4.37q.52 1.19 1.81 1.32l4.75.46q1.29.12.32.98l-3.57 3.16q-.97.87-.69 2.13l1.03 4.66q.28 1.27-.84.61l-4.11-2.42q-1.12-.66-2.24 0l-4.11 2.42q-1.12.66-.84-.61l1.03-4.66q.28-1.26-.69-2.13l-3.57-3.16q-.97-.86.32-.98l4.75-.46q1.29-.13 1.81-1.32z"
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
	/* A 48 px target, a smaller disc: the artwork stays visible. */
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
		fill: #f2b33d;
		stroke: #f2b33d;
	}
</style>
