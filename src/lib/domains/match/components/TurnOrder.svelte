<script lang="ts">
	import type { GameMode } from '#lib/domains/games/model/sheet.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import { teamOf, type Teams } from '../model/setup.ts';

	let {
		mode,
		players,
		teams = $bindable(),
		onMoveUp
	}: {
		mode: GameMode;
		/** In the order of the turn. */
		players: Player[];
		teams: Teams;
		onMoveUp: (rank: number) => void;
	} = $props();
</script>

<section class="stack tight" aria-labelledby="ordre">
	<h2 id="ordre">{mode === 'equipes' ? 'Équipes' : 'Ordre du tour'}</h2>
	{#if mode === 'equipes'}
		<div class="line">
			<label for="nb">Nombre d'équipes</label>
			<select id="nb" class="btn" bind:value={teams.count}>
				{#each [2, 3, 4] as n (n)}<option value={n}>{n}</option>{/each}
			</select>
		</div>
	{/if}
	<ol class="order paper">
		{#each players as j, i (j.id)}
			<li>
				<span class="place"><span class="digits quiet">{i + 1}</span><Token {...j} /><span>{j.nom}</span></span>
				{#if mode === 'equipes'}
					<select
						class="btn"
						aria-label="Équipe de {j.nom}"
						value={teamOf(teams, j.id, i)}
						onchange={(e) => (teams.choices[j.id] = Number(e.currentTarget.value))}
					>
						{#each { length: teams.count }, n}<option value={n}>Équipe {n + 1}</option>{/each}
					</select>
				{:else if i > 0}
					<button class="btn" type="button" aria-label="Avancer {j.nom} d'une place" onclick={() => onMoveUp(i)}>
						<Icon name="haut" />
					</button>
				{/if}
			</li>
		{/each}
	</ol>
</section>

<style>
	.order {
		max-width: 34rem;
		padding-block: 0.25rem;
	}
	.order li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.75rem;
		overflow-wrap: anywhere;
	}
	.order li + li {
		border-top: 1px solid var(--stroke-soft);
	}
	.place {
		display: grid;
		grid-template-columns: 1rem auto minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
		font-weight: 600;
	}
</style>
