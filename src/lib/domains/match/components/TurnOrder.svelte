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

<section class="pile serre" aria-labelledby="ordre">
	<h2 id="ordre">{mode === 'equipes' ? 'Équipes' : 'Ordre du tour'}</h2>
	{#if mode === 'equipes'}
		<div class="rang">
			<label for="nb">Nombre d'équipes</label>
			<select id="nb" class="btn" bind:value={teams.count}>
				{#each [2, 3, 4] as n (n)}<option value={n}>{n}</option>{/each}
			</select>
		</div>
	{/if}
	<ol class="ordre papier">
		{#each players as j, i (j.id)}
			<li>
				<span class="place"><span class="chiffres discret">{i + 1}</span><Token {...j} /><span>{j.nom}</span></span>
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
	.ordre {
		max-width: 34rem;
		padding-block: 0.25rem;
	}
	.ordre li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.75rem;
		overflow-wrap: anywhere;
	}
	.ordre li + li {
		border-top: 1px solid var(--trait-doux);
	}
	.place {
		display: grid;
		grid-template-columns: 1rem auto minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
		font-weight: 600;
	}
</style>
