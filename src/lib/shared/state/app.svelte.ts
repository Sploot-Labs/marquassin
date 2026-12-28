import type { Account } from '#lib/domains/accounts/model/account.ts';
import type { Group } from '#lib/domains/groups/model/group.ts';
import type { Links } from '#lib/domains/players/model/links.ts';
import type { Share } from '../model/document.ts';
import { openStore } from '../storage/indexeddb.ts';
import { localSetting } from '../storage/local.ts';
import { restoreDrafts } from '../storage/rescue.ts';
import type { Store } from '../storage/store.ts';

export type Theme = 'auto' | 'clair' | 'sombre';

/** Properties of `app` kept in the database, with the key already used on phones. */
const SAVED_KEYS = {
	keepAwake: 'ecranAllume',
	colorBlind: 'daltonien',
	favorites: 'favoris',
	account: 'compte',
	groups: 'groupes',
	links: 'liens',
	defaultShare: 'partage'
} as const;

class App {
	theme = $state<Theme>('auto');
	/** The sheet stays on the table: the screen would turn off between two turns. */
	keepAwake = $state(true);
	/** A symbol doubles the colour of each player. */
	colorBlind = $state(false);
	favorites = $state.raw<string[]>([]);
	account = $state.raw<Account | null>(null);
	groups = $state.raw<Group[]>([]);
	links = $state.raw<Links | null>(null);
	/** Share offered by default for new matches. */
	defaultShare = $state.raw<Share>({ type: 'appareil' });
	offline = $state(false);
	updated = $state(false);
	failure = $state<string | null>(null);

	#store: Promise<Store> | null = null;

	/** Opens the database when first needed and loads the settings. */
	store(): Promise<Store> {
		this.#store ??= openStore().then(
			async (d) => {
				await restoreDrafts(d);
				this.keepAwake = (await d.getSetting<boolean>(SAVED_KEYS.keepAwake)) ?? true;
				this.colorBlind = (await d.getSetting<boolean>(SAVED_KEYS.colorBlind)) ?? false;
				this.favorites = (await d.getSetting<string[]>(SAVED_KEYS.favorites)) ?? [];
				this.account = (await d.getSetting<Account>(SAVED_KEYS.account)) ?? null;
				this.groups = (await d.getSetting<Group[]>(SAVED_KEYS.groups)) ?? [];
				this.links = (await d.getSetting<Links>(SAVED_KEYS.links)) ?? null;
				this.defaultShare = (await d.getSetting<Share>(SAVED_KEYS.defaultShare)) ?? { type: 'appareil' };
				return d;
			},
			(e) => {
				this.failure =
					"Ce navigateur bloque l'enregistrement. Quittez la navigation privée ou autorisez le stockage pour ce site, puis rechargez la page.";
				throw e;
			}
		);
		return this.#store;
	}

	async setSetting(name: keyof typeof SAVED_KEYS, value: unknown): Promise<void> {
		Object.assign(this, { [name]: value });
		await (await this.store()).setSetting(SAVED_KEYS[name], $state.snapshot(value));
	}

	chooseTheme(theme: Theme) {
		this.theme = theme;
		localSetting('theme', theme);
		if (theme === 'auto') delete document.documentElement.dataset.theme;
		else document.documentElement.dataset.theme = theme;
	}

	toggleFavorite(id: string) {
		const f = this.favorites;
		return this.setSetting('favorites', f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);
	}

	group(id: string): Group | undefined {
		return this.groups.find((g) => g.id === id);
	}
}
export const app = new App();
