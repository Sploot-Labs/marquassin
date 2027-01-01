<script lang="ts">
	import Token from '#lib/domains/players/components/Token.svelte';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import { joinNames } from '#lib/shared/model/text.ts';

	let {
		offered,
		chosen,
		lastPlayers,
		onChoose
	}: {
		offered: Player[];
		/** Ids, in the order of the turn. */
		chosen: string[];
		/** Ids of those who played last time. Empty when there is nothing to offer. */
		lastPlayers: string[];
		onChoose: (chosen: string[]) => void;
	} = $props();

	const nameOf = (id: string) => offered.find((j) => j.id === id)?.nom ?? '';
	const toggle = (id: string) => onChoose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
</script>

<fieldset>
	<legend><h2>Qui joue ?</h2></legend>
	{#if lastPlayers.length}
		<button class="btn same-table" type="button" onclick={() => onChoose(lastPlayers)}><Icon name="rejouer" /><span>Comme la dernière fois : {joinNames(lastPlayers.map(nameOf))}</span></button>
	{/if}
	{#if offered.length}
		<ul class="players">
			{#each offered as j (j.id)}
				<li>
					<label class="toggle tile" data-color={j.couleur}>
						<input
							type="checkbox"
							checked={chosen.includes(j.id)}
							onchange={() => toggle(j.id)}
						/>
						<span>
							<Token {...j} large />
							<span class="name">{j.nom}</span>
							{#if chosen.includes(j.id)}<b class="turn digits" aria-hidden="true">{chosen.indexOf(j.id) + 1}</b>{/if}
						</span>
					</label>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="quiet">Écrivez le nom des joueurs ci-dessous. Ils seront proposés la prochaine fois.</p>
	{/if}
</fieldset>

<style>
	legend {
		display: flex;
		align-items: center;
		min-height: calc(var(--touch-size) + var(--close));
	}
	/* A chosen player lights up in their colour, with their place in the turn. */
	.players {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(6.25rem, 100%), 1fr));
		gap: 0.625rem;
	}
	.players li {
		display: grid;
	}
	.tile > span {
		position: relative;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.5rem;
		padding: 1rem 0.4rem 0.75rem;
		background: var(--paper);
		border-radius: var(--r2);
		transition: transform 140ms ease-out;
	}
	.tile input:active + span {
		transform: scale(0.96);
	}
	.tile input:checked + span {
		background: var(--player);
		color: #fff;
		--token-background: transparent;
	}
	.name {
		max-width: 100%;
		font-size: 0.95rem;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 11 4 4;
	}
	.turn {
		position: absolute;
		top: 0.4rem;
		right: 0.6rem;
		font-size: 1.05rem;
		font-weight: 800;
	}
	.same-table {
		width: 100%;
		max-width: 34rem;
		justify-content: flex-start;
		margin-bottom: 0.625rem;
		background: var(--paper);
		text-align: left;
	}
	@media (min-width: 48rem) {
		.players {
			grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		}
	}
</style>
