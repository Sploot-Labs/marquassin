import type { Account } from '#lib/domains/accounts/model/account.ts';
import type { Group } from '#lib/domains/groups/model/group.ts';
import type { Links } from '#lib/domains/players/model/links.ts';
import type { Share } from '../model/document.ts';
import { openStore } from '../storage/indexeddb.ts';
import { localSetting } from '../storage/local.ts';
import { restoreDrafts } from '../storage/rescue.ts';
import type { Store } from '../storage/store.ts';

export type Theme = 'auto' | 'light' | 'dark';

/** Properties of `app` kept in the database, under the same names. */
type Setting = 'keepAwake' | 'colorBlind' | 'favorites' | 'account' | 'groups' | 'links' | 'defaultShare';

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
	defaultShare = $state.raw<Share>({ type: 'device' });
	offline = $state(false);
	updated = $state(false);
	failure = $state<string | null>(null);

	/** Runs before the database is opened for the first time. */
	beforeOpening: () => Promise<void> = async () => {};

	#store: Promise<Store> | null = null;

	/** Opens the database when first needed and loads the settings. */
	store(): Promise<Store> {
		this.#store ??= this.beforeOpening().then(() => openStore()).then(
			async (d) => {
				await restoreDrafts(d);
				this.keepAwake = (await d.getSetting<boolean>('keepAwake')) ?? true;
				this.colorBlind = (await d.getSetting<boolean>('colorBlind')) ?? false;
				this.favorites = (await d.getSetting<string[]>('favorites')) ?? [];
				this.account = (await d.getSetting<Account>('account')) ?? null;
				this.groups = (await d.getSetting<Group[]>('groups')) ?? [];
				this.links = (await d.getSetting<Links>('links')) ?? null;
				this.defaultShare = (await d.getSetting<Share>('defaultShare')) ?? { type: 'device' };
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

	async setSetting(name: Setting, value: unknown): Promise<void> {
		Object.assign(this, { [name]: value });
		await (await this.store()).setSetting(name, $state.snapshot(value));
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
