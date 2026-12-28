<script lang="ts">
	import '../app.css';
	import sansita from '../polices/sansita-700.woff2?url';
	import atkinson from '../polices/atkinson-next.woff2?url';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/shared/components/Icon.svelte';
	import { app, type Theme } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';

	let { children } = $props();

	const links = [
		{ route: '/', name: 'Jouer', icon: 'jouer' },
		{ route: '/historique', name: 'Historique', icon: 'historique' },
		{ route: '/statistiques', name: 'Stats', icon: 'stats' },
		{ route: '/joueurs', name: 'Joueurs', icon: 'joueurs' },
		{ route: '/plus', name: 'Plus', icon: 'options' }
	] as const;
	/** The tab of each screen: « Plus » stays lit on those it contains. */
	const IN_MORE = ['/reglages', '/compte', '/groupes', '/feuilles', '/feuilles/creer', '/imprimer', '/demander', '/plan', '/confidentialite', '/accessibilite'];
	const isCurrent = (route: string) =>
		page.route.id === route ? 'page' : route === '/plus' && IN_MORE.includes(page.route.id ?? '') ? 'true' : undefined;
	const fullScreen = $derived(page.route.id === '/partie' || page.route.id === '/tirage');

	let waitingWorker = $state.raw<ServiceWorker | null>(null);

	/* After a change of screen, focus starts from the title of the page. */
	afterNavigate((n) => {
		if (n.type === 'enter' || n.from?.route.id === n.to?.route.id) return;
		const title = document.querySelector<HTMLElement>('main h1');
		title?.setAttribute('tabindex', '-1');
		title?.focus({ preventScroll: true });
	});

	onMount(() => {
		app.theme = (localSetting('theme') as Theme | null) ?? 'auto';
		const updateOnline = () => (app.offline = !navigator.onLine);
		updateOnline();
		addEventListener('online', updateOnline);
		addEventListener('offline', updateOnline);
		app
			.store()
			.then(async () => {
				if (app.account) (await import('#lib/shared/sync/sync.svelte.ts')).sync.start();
			})
			.catch(console.error);

		void navigator.serviceWorker?.ready.then((registration) => {
			const showUpdate = () => {
				waitingWorker = registration.waiting;
			};
			showUpdate();
			registration.addEventListener('updatefound', () => {
				registration.installing?.addEventListener('statechange', showUpdate);
			});
		});
		return () => {
			removeEventListener('online', updateOnline);
			removeEventListener('offline', updateOnline);
		};
	});

	function update() {
		navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
			once: true
		});
		waitingWorker?.postMessage('activer');
	}
</script>

<svelte:head>
	<link rel="preload" as="font" type="font/woff2" href={atkinson} crossorigin="anonymous" />
	<link rel="preload" as="font" type="font/woff2" href={sansita} crossorigin="anonymous" />
</svelte:head>

<a class="evitement" href="#contenu">Aller au contenu</a>

<div class={['cadre', { partie: fullScreen }]}>
	{#if !fullScreen}
		<header>
			<a class="marque" href={resolve('/')}><img src={asset('favicon.svg')} alt="" width="32" height="32" />Marquassin</a>
			<nav aria-label="Principale">
				<ul>
					{#each links as l (l.route)}
						<li>
							<a href={resolve(l.route)} aria-current={isCurrent(l.route)}>
								<span class="pastille"><Icon name={l.icon} /></span>
								{l.name}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</header>
	{/if}

	<main id="contenu" tabindex="-1">
		{#if app.failure}<p class="papier erreur" role="alert">{app.failure}</p>{/if}
		{#if waitingWorker && !fullScreen}
			<div class="papier rang maj">
				<p>Une nouvelle version du site est prête.</p>
				<button class="btn" type="button" onclick={update}>Mettre à jour</button>
			</div>
		{/if}
		{@render children()}
	</main>

	{#if !fullScreen}
		<footer>
			<ul class="rang">
				<li><a href={resolve('/plan')}>Plan du site</a></li>
				<li><a href={resolve('/confidentialite')}>Confidentialité</a></li>
				<li><a href={resolve('/accessibilite')}>Accessibilité</a></li>
				<li><a href="https://marquassin.fr/" rel="noreferrer">Le projet</a></li>
			</ul>
		</footer>
	{/if}
</div>

<div class="messages" role="status">
	{#each messages.list as m (m.id)}
		<div class="message">
			<p>{m.text}</p>
			{#if m.action}
				<button
					type="button"
					onclick={() => {
						m.action?.run();
						messages.close(m.id);
					}}>{m.action.label}</button
				>
				<button type="button" aria-label="Fermer le message" onclick={() => messages.close(m.id)}>
					<Icon name="fermer" />
				</button>
			{/if}
		</div>
	{/each}
</div>

<style>
	.evitement {
		position: absolute;
		left: 0.5rem;
		top: -10rem;
		z-index: 30;
		background: var(--ardoise);
		color: var(--craie);
		padding: 0.75rem 1rem;
	}
	.evitement:focus {
		top: 0.5rem;
	}
	.cadre {
		min-height: 100dvh;
		display: grid;
		grid-template-rows: auto 1fr auto;
		grid-template-columns: minmax(0, 1fr);
	}
	header {
		padding: max(0.5rem, env(safe-area-inset-top)) var(--gouttiere) 0;
	}
	.marque {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		font-family: var(--titre);
		font-size: 1.5rem;
		text-decoration: none;
	}
	main {
		width: 100%;
		max-width: 72rem;
		margin-inline: auto;
		padding: 0.5rem var(--gouttiere) var(--large);
		outline: none;
	}
	.maj {
		justify-content: space-between;
		margin-bottom: 1rem;
	}
	nav ul {
		display: flex;
	}
	nav a {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.1rem;
		min-height: var(--barre);
		font-size: 0.8125rem;
		text-decoration: none;
	}
	nav a[aria-current] {
		font-weight: 750;
	}
	/* The open screen: its icon in a disc. */
	.pastille {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 1.9rem;
		border-radius: 1rem;
	}
	[aria-current] .pastille {
		background: var(--choisi);
		color: var(--sur-choisi);
	}
	footer {
		padding: 1rem var(--gouttiere);
	}
	footer ul {
		max-width: calc(72rem - 2 * var(--gouttiere));
		margin-inline: auto;
		column-gap: 1.25rem;
		row-gap: 0;
		color: var(--encre-2);
	}
	footer a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
	}
	.partie {
		grid-template-rows: 1fr;
	}
	.partie main {
		max-width: none;
		padding: 0;
	}

	@media (max-width: 47.99rem) {
		/* The header sits on the artwork of the game. */
		.cadre:has(:global(.enseigne)) .marque {
			position: relative;
			z-index: 2;
			color: var(--craie);
		}
		.cadre:has(:global(.enseigne)) .marque:focus-visible {
			outline-color: var(--focus-ardoise);
		}
		nav {
			position: fixed;
			inset: auto 0 0;
			z-index: 10;
			background: var(--papier);
			box-shadow: 0 -1px 0 var(--trait-doux);
			padding-bottom: env(safe-area-inset-bottom);
		}
		nav li {
			flex: 1 1 0;
			min-width: 0;
		}
		nav a:focus-visible {
			outline-offset: -4px;
		}
		.cadre:not(.partie) {
			padding-bottom: calc(var(--barre) + env(safe-area-inset-bottom));
		}
	}
	/* Very large text or very low screen: the bar joins the flow. */
	@media (max-width: 18rem), (max-width: 47.99rem) and (max-height: 26rem) {
		nav {
			position: static;
		}
		nav ul {
			flex-wrap: wrap;
		}
		nav li {
			flex-basis: 5rem;
		}
		.cadre:not(.partie) {
			padding-bottom: 0;
		}
	}
	@media (min-width: 48rem) {
		header {
			display: flex;
			justify-content: space-between;
			align-items: center;
			gap: 2rem;
			width: 100%;
			max-width: 72rem;
			margin-inline: auto;
		}
		nav ul {
			gap: 0.25rem;
		}
		nav a {
			font-size: 1rem;
			min-height: 3rem;
			grid-auto-flow: column;
			gap: 0.4rem;
			align-items: center;
			padding-inline: 0.9rem;
			border-radius: var(--r1);
		}
		nav a:hover {
			background: var(--tapis-creux);
		}
		nav a[aria-current] {
			background: var(--choisi);
			color: var(--sur-choisi);
		}
		.pastille {
			width: auto;
			height: auto;
		}
	}

	.messages {
		position: fixed;
		inset: auto 0 calc(var(--barre) + 0.75rem + env(safe-area-inset-bottom));
		z-index: 20;
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		padding-inline: 0.75rem;
		pointer-events: none;
	}
	.message {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		max-width: 34rem;
		padding: 0.25rem 0.5rem 0.25rem 1rem;
		min-height: var(--geste);
		background: var(--ardoise);
		color: var(--craie);
		border-radius: var(--r1);
		box-shadow: 0 0.5rem 1.5rem rgb(8 14 20 / 0.35);
		animation: poser 160ms ease-out;
	}
	.message button {
		display: inline-grid;
		place-items: center;
		min-width: 2.75rem;
		min-height: 2.75rem;
		background: none;
		border: 0;
		color: inherit;
		font-weight: 700;
		text-decoration: underline;
	}
	.message button:focus-visible {
		outline-color: var(--focus-ardoise);
	}
	@keyframes poser {
		from {
			opacity: 0;
			transform: translateY(0.5rem);
		}
	}
	@media print {
		header,
		footer,
		.messages,
		.evitement {
			display: none;
		}
		main {
			max-width: none;
			padding: 0;
		}
	}
</style>
