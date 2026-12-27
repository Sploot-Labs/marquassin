import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { sansDebordement, suivant, total } from './aides.ts';
import { adresse, appareil, demander, inscrire, recopier, test } from './aides-email.ts';

const image = (p: Page, n: string) => (process.env.CAPTURES ? p.screenshot({ path: `${process.env.CAPTURES}/${n}-${test.info().project.name}.png`, fullPage: true }) : null);
async function verifier(page: Page) {
	/* Un message en plein fondu fausserait le contraste. */
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await sansDebordement(page);
	expect((await new AxeBuilder({ page }).analyze()).violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.html}`))).toEqual([]);
}
async function synchroniser(page: Page) {
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Synchroniser maintenant' }).click();
	await expect(page.getByText(/Tout est à jour, /)).toBeVisible();
}
const marquer = (page: Page, n: number) => page.locator('.pave').getByRole('button', { name: String(n), exact: true }).click();
async function jouer(page: Page, scores: Record<string, number>, connus: string[] = []) {
	const noms = Object.keys(scores);
	await page.goto('nouvelle/?jeu=feuille-libre');
	for (const nom of noms) {
		const ligne = page.getByRole('checkbox', { name: nom, exact: true });
		/* `setChecked` attend la liste, lue après l'ouverture de la page. */
		if (connus.includes(nom)) await ligne.setChecked(true, { force: true });
		else {
			await page.getByLabel('Ajouter un joueur').fill(nom);
			await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
		}
		await expect(ligne).toBeChecked();
	}
	await page.getByRole('button', { name: `Commencer à ${noms.length}` }).click();
	for (const [i, nom] of noms.entries()) {
		if (i) await suivant(page).click();
		await expect(page.locator('#joueur-actif')).toContainText(nom);
		await marquer(page, scores[nom]!);
	}
	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await expect(page.getByText(/^Victoire de/)).toBeVisible();
}

test('ma sœur, maman et moi : un lien, puis chaque partie arrive toute seule', async ({ page: lea, browser }) => {
	test.setTimeout(90_000);
	/* Léa a déjà joué avec Julien et Maman avant tout lien. */
	await inscrire(lea, 'Léa');
	await jouer(lea, { Léa: 5, Julien: 9 });
	await jouer(lea, { Léa: 4, Maman: 8 }, ['Léa']);

	await lea.goto('joueurs/');
	await lea.getByRole('button', { name: 'Fiche de Julien' }).click();
	await expect(lea.getByRole('radio', { name: 'Un proche' })).toBeChecked();
	await image(lea, 'fiche-proche');
	await verifier(lea);
	await lea.getByRole('button', { name: 'Inviter Julien' }).click();
	/* Léa se reconnaît à son nom ; Maman n'a pas joué avec Julien, on ne la propose pas d'office. */
	await expect(lea.getByLabel('Et vous, qui êtes-vous dans cette liste ?')).toHaveCount(0);
	await expect(lea.getByRole('checkbox', { name: 'Maman' })).not.toBeChecked();
	await lea.getByRole('checkbox', { name: 'Maman' }).check();
	await lea.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
	await lea.getByRole('button', { name: 'Envoyer par message' }).click();
	const lien = (await lea.locator('.lien').textContent())!;
	await expect(lea.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent(`Retrouvons nos parties sur Marquassin : ${lien}`)}`);
	/* Le code à scanner porte le même lien. */
	await lea.getByRole('button', { name: 'À côté de vous ? Montrer un code' }).click();
	await expect(lea.getByRole('img', { name: 'Code à scanner pour Julien' })).toBeVisible();
	expect(await lea.locator('.lien').textContent()).toBe(lien);
	await image(lea, 'inviter');
	await verifier(lea);

	/* Julien n'a pas de compte : il en crée un et revient à l'invitation. */
	const julien = await appareil(browser);
	await julien.goto(lien);
	await julien.getByRole('link', { name: 'Ouvrir un compte' }).click();
	const email = adresse('julien');
	await demander(julien, email);
	await recopier(julien, email);
	await julien.getByLabel('Nom ou pseudonyme').fill('Julien');
	await julien.getByRole('button', { name: 'Créer mon compte' }).click();
	await expect(julien.getByRole('heading', { level: 1, name: 'Invitation' })).toBeVisible();
	await expect(julien.getByRole('heading', { name: 'Léa vous invite' })).toBeVisible();
	await expect(julien.getByText('Vous êtes Julien. Vous suivrez Maman ensemble.')).toBeVisible();
	await image(julien, 'accepter');
	await verifier(julien);
	await julien.getByRole('button', { name: "C'est bon" }).click();
	await expect(julien).toHaveURL(/joueurs/);
	await expect(julien.getByRole('button', { name: 'Fiche de Julien' })).toContainText("1 victoire sur 1 partie C'est vous");
	await expect(julien.getByRole('button', { name: 'Fiche de Léa' })).toContainText('0 victoire sur 2 parties Relié');
	await expect(julien.getByRole('button', { name: 'Fiche de Maman' })).toContainText('1 victoire sur 1 partie Avec Léa');
	await verifier(julien);
	await julien.goto('historique/');
	await expect(julien.getByText('1 partie', { exact: true })).toBeVisible();
	await expect(julien.getByText('Victoire de Julien avec 9 points.')).toBeVisible();
	await expect(julien.getByText(/Saisie par Léa/)).toBeVisible();

	/* Léa commence une partie : Julien la suit et corrige son score. */
	await synchroniser(lea);
	await lea.goto('nouvelle/?jeu=feuille-libre');
	for (const n of ['Léa', 'Julien', 'Maman']) await lea.getByRole('checkbox', { name: n, exact: true }).setChecked(true, { force: true });
	await lea.getByRole('button', { name: 'Commencer à 3' }).click();
	await expect(lea).toHaveURL(/partie\/\?id=/);
	const partie = lea.url();
	await marquer(lea, 6);
	await synchroniser(lea);
	await synchroniser(julien);
	await julien.goto(partie);
	await expect(total(julien)).toHaveText('6');
	await suivant(julien).click();
	await marquer(julien, 7);
	await synchroniser(julien);
	await synchroniser(lea);
	await lea.goto(partie);
	await expect(lea.locator('.ratelier li').nth(1)).toContainText('7');

	/* Rejouer depuis la partie de Léa : elle est à Julien, avec ses joueurs. */
	await julien.goto(partie);
	await julien.getByRole('button', { name: /^Terminer|Terminer la partie maintenant/ }).first().click();
	/* Maman n'a pas marqué : la page le rappelle avant le résultat. */
	await julien.getByRole('button', { name: 'Voir le résultat quand même' }).click();
	await julien.getByRole('button', { name: 'Rejouer' }).click();
	await expect(julien).not.toHaveURL(partie);
	await marquer(julien, 1);
	await synchroniser(julien);
	await expect(julien.getByText(/élément/)).toHaveCount(0);
	await julien.goto('historique/');
	await expect(julien.getByText(/Mon compte/)).toBeVisible();
	await julien.context().close();
});

test('un identifiant dicté, une demande, puis la fin du partage', async ({ page: ana, browser }) => {
	test.setTimeout(60_000);
	await inscrire(ana, 'Ana');
	const bob = await appareil(browser);
	await inscrire(bob, 'Bob');
	await bob.goto('compte/');
	const identifiant = (await bob.locator('#proches ~ p .identifiant').textContent())!;
	expect(identifiant).toMatch(/^Bob#\d{4,}$/);

	await jouer(ana, { Ana: 3, Bob: 5 });
	await ana.goto('joueurs/');
	await ana.getByRole('button', { name: 'Fiche de Bob' }).click();
	await ana.getByRole('button', { name: 'Inviter Bob' }).click();
	await ana.getByText("J'ai son identifiant").click();
	await ana.getByLabel('Son identifiant').fill('bob');
	await ana.getByRole('button', { name: 'Envoyer la demande' }).click();
	await expect(ana.getByRole('alert')).toContainText('ressemble à Léa#2075');
	await ana.getByLabel('Son identifiant').fill(identifiant.toLowerCase());
	await ana.getByRole('button', { name: 'Envoyer la demande' }).click();
	await expect(ana.getByText('Si cet identifiant existe, la demande est partie.')).toBeVisible();

	await synchroniser(bob);
	await bob.goto('joueurs/');
	await bob.getByRole('button', { name: 'Répondre à Ana' }).click();
	await expect(bob.getByText('Vous êtes Bob.')).toBeVisible();
	await bob.getByRole('button', { name: "Ce n'est pas ça, corriger" }).click();
	await expect(bob.getByLabel('Vous êtes')).toBeVisible();
	await verifier(bob);
	await bob.getByRole('button', { name: "C'est bon" }).click();
	await expect(bob.getByRole('button', { name: 'Fiche de Bob' })).toContainText('1 victoire sur 1 partie');

	await bob.getByRole('button', { name: 'Fiche de Ana' }).click();
	await bob.getByText("Plus d'options").click();
	await bob.getByRole('button', { name: 'Ne plus partager' }).click();
	await bob.getByRole('button', { name: 'Arrêter', exact: true }).click();
	await expect(bob.getByRole('heading', { name: 'Qui est-ce ?' })).toBeVisible();
	await bob.goto('historique/');
	await expect(bob.getByText('Victoire de Bob avec 5 points.')).toBeVisible();
	await bob.context().close();
});

test('une famille : je dis qui je suis, et chaque personne garde une seule carte', async ({ page: lea, browser }) => {
	test.setTimeout(90_000);
	await inscrire(lea, 'Léa');
	await jouer(lea, { Léa: 5, Maman: 9 });
	await lea.goto('groupes/');
	await lea.getByLabel('Nom du groupe').fill('Durand');
	await lea.getByRole('button', { name: 'Créer le groupe' }).click();
	await expect(lea.getByRole('heading', { name: 'Qui êtes-vous dans ce groupe ?' })).toBeVisible();
	await lea.getByRole('button', { name: "M'ajouter" }).click();
	await expect(lea.getByRole('heading', { name: 'Qui êtes-vous dans ce groupe ?' })).toHaveCount(0);
	await lea.getByRole('button', { name: "Inviter quelqu'un" }).click();
	const code = (await lea.locator('.code').textContent())!;

	/* Maman vient de sa liste, Julien est nouveau : personne n'est recréé. */
	await lea.goto('nouvelle/?jeu=feuille-libre');
	await lea.getByLabel('Enregistrer la partie dans').selectOption({ label: 'Groupe Durand' });
	await lea.getByLabel('Ajouter un joueur').fill('Julien');
	await lea.getByRole('button', { name: 'Ajouter', exact: true }).click();
	/* Son arrivée décale les tuiles. */
	await expect(lea.getByRole('checkbox', { name: 'Julien', exact: true })).toBeChecked();
	await lea.getByRole('checkbox', { name: 'Maman', exact: true }).setChecked(true, { force: true });
	await lea.getByRole('button', { name: 'Commencer à 2' }).click();
	await marquer(lea, 8);
	await suivant(lea).click();
	await marquer(lea, 3);
	await lea.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await synchroniser(lea);
	await lea.goto('joueurs/');
	/* Son compte s'appelle Léa, comme la carte qu'elle avait déjà. */
	await lea.getByRole('heading', { name: 'Léa a deux cartes' }).waitFor();
	await image(lea, 'double');
	await verifier(lea);
	await lea.getByRole('button', { name: "C'est la même personne" }).click();
	await expect(lea.getByRole('button', { name: /^Fiche de/ })).toHaveCount(3);
	await expect(lea.getByRole('button', { name: 'Fiche de Léa' })).toContainText("0 victoire sur 1 partie C'est vous");
	await expect(lea.getByRole('button', { name: 'Fiche de Maman' })).toContainText('sur 2 parties');

	const julien = await appareil(browser);
	await inscrire(julien, 'Julien');
	await julien.goto(`groupes/#code=${code}`);
	await julien.getByRole('button', { name: 'Accepter' }).click();
	await expect(julien.getByRole('button', { name: 'Je suis Julien' })).toBeVisible();
	await expect(julien.getByRole('button', { name: 'Je suis Léa' })).toHaveCount(0);
	await image(julien, 'qui');
	await verifier(julien);
	await julien.getByRole('button', { name: 'Je suis Julien' }).click();
	await expect(julien.getByRole('heading', { name: 'Qui êtes-vous dans ce groupe ?' })).toHaveCount(0);
	await julien.goto('joueurs/');
	await expect(julien.getByRole('link', { name: 'Voir le classement de Durand' })).toBeVisible();
	await image(julien, 'joueurs');
	await verifier(julien);
	await expect(julien.getByRole('button', { name: /^Fiche de/ })).toHaveCount(3);
	await expect(julien.getByRole('button', { name: 'Fiche de Julien' })).toContainText("sur 1 partie C'est vous");
	await expect(julien.getByRole('button', { name: 'Fiche de Léa' })).toContainText('sur 1 partie Relié');

	/* « C'est moi » se défait, et se retrouve depuis la fiche. */
	await julien.getByRole('button', { name: 'Fiche de Julien' }).click();
	await julien.getByText("Plus d'options").click();
	await julien.getByRole('button', { name: "Ce n'est pas moi" }).click();
	await julien.getByRole('radio', { name: "C'est moi" }).check();
	await image(julien, 'fiche');
	await verifier(julien);
	await julien.getByRole('button', { name: "Oui, c'est moi" }).click();
	await expect(julien.getByRole('button', { name: 'Fiche de Julien' })).toContainText("C'est vous");
	await julien.context().close();
});
