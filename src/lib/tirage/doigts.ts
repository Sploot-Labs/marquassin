import { entier, repartir } from '../moteur/tirage.ts';
import { animer, CREME, disque, ENCRE, entre, rebond, TOUR, vibrer, VIVES } from './dessin.ts';

export interface Etat {
	phase: 'repos' | 'attente' | 'tirage' | 'premier' | 'groupes';
	message: string;
	aide?: string;
	/** Le doigt gagnant est en bas : le texte va en haut. */
	enHaut?: boolean;
}
interface Doigt {
	x: number;
	y: number;
	couleur: string;
	pose: number;
	lueur: number;
	groupe: number;
}

/** Personne ne bouge pendant ce temps, puis l'anneau se remplit. En millisecondes. */
const CALME = 900;
const COMPTE = 2100;
/** Le cœur bat de plus en plus vite pendant que l'anneau se remplit. En millisecondes depuis son départ. */
const BATTEMENTS = [0, 480, 880, 1210, 1480, 1700, 1880];
/** Un coup par étape du tirage, plus fort à mesure que l'image ralentit. `part` va de 0 à 1. */
const coup = (part: number) => vibrer(Math.round(15 + 30 * part));
const FOND = '#2a170e';
const NOMBRES = ['deux', 'trois', 'quatre'];
export const REPOS: Etat = {
	phase: 'repos',
	message: 'Posez chacun un doigt',
	aide: 'Gardez-le posé. Le tirage part tout seul dès que personne ne bouge plus.'
};

/** Suit les doigts posés sur `surface` et dessine le tirage. `groupes` vaut 0 pour un premier joueur. */
export function suivreDoigts(
	toile: HTMLCanvasElement,
	surface: HTMLElement,
	{ groupes, sobre, dire }: { groupes: () => number; sobre: boolean; dire: (e: Etat) => void }
) {
	const doigts = new Map<string, Doigt>();
	let phase: Etat['phase'] = 'repos';
	let depuis = 0;
	let gagnant: Doigt | null = null;
	let ordre: Doigt[] = [];
	let instants: number[] = [];
	let etape = -1;
	let eclats: { x: number; y: number; vx: number; vy: number; r: number; a: number; s: number; couleur: string }[] = [];
	let taille = { l: 0, h: 0 };
	const minimum = () => Math.max(2, groupes());

	function passer(e: Etat) {
		phase = e.phase;
		depuis = performance.now();
		dire(e);
	}
	function recommencer(aide = REPOS.aide) {
		vibrer(0);
		doigts.clear();
		gagnant = null;
		eclats = [];
		passer({ ...REPOS, aide });
	}
	const fini = () => phase === 'premier' || phase === 'groupes';
	/** Un doigt de plus ou de moins : tout repart. */
	function change() {
		if (!doigts.size) return recommencer();
		const n = minimum();
		etape = -1;
		passer({ phase: 'attente', message: doigts.size < n ? `Il en faut au moins ${NOMBRES[n - 2]}` : 'On ne bouge plus' });
	}
	function poser(id: string, x: number, y: number) {
		if (fini()) {
			/* Laisse le temps de lire le résultat. */
			if (performance.now() - depuis < 1500) return;
			recommencer();
		}
		const prises = new Set([...doigts.values()].map((d) => d.couleur));
		const couleur = VIVES.find((v) => !prises.has(v)) ?? VIVES[doigts.size % VIVES.length]!;
		doigts.set(id, { x, y, couleur, pose: performance.now(), lueur: 0, groupe: 0 });
		change();
		vibrer(35);
	}
	function lever(id: string) {
		if (fini() || !doigts.delete(id)) return;
		vibrer(0);
		change();
	}

	function tirer() {
		const tous = [...doigts.values()];
		etape = -1;
		if (groupes()) {
			repartir(tous.length, groupes()).forEach((g, i) => (tous[i]!.groupe = g));
			passer({ phase: 'tirage', message: 'Et les groupes sont…' });
			return;
		}
		/* La lumière tourne autour de l'écran et ralentit jusqu'au doigt déjà tiré. */
		const [cx, cy] = [taille.l / 2, taille.h / 2];
		tous.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
		const g = entier(tous.length);
		const pas = sobre ? 1 : 15;
		gagnant = tous[g]!;
		ordre = Array.from({ length: pas }, (_, k) => tous[(((g - (pas - 1 - k)) % tous.length) + tous.length) % tous.length]!);
		let t = 0;
		instants = ordre.map((_, k) => {
			const debut = t;
			t += 60 * 1.16 ** k;
			return debut;
		});
		instants.push(sobre ? 0 : t + 350);
		passer({ phase: 'tirage', message: 'Et c\'est…' });
	}
	function eclater(x: number, y: number, n: number, force: number, couleurs: string[]) {
		if (sobre) return;
		for (let i = 0; i < n; i++) {
			const a = Math.random() * TOUR;
			const v = force * entre(0.25, 1);
			eclats.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - force / 4, r: entre(3, 10), a, s: entre(-7, 7), couleur: couleurs[i % couleurs.length]! });
		}
	}
	function reveler() {
		if (gagnant) {
			vibrer([40, 50, 400]);
			eclater(gagnant.x, gagnant.y, 90, 1000, [CREME, ...VIVES]);
			passer({
				phase: 'premier',
				message: 'À toi de commencer !',
				aide: 'Levez les doigts, puis reposez-les pour recommencer.',
				enHaut: gagnant.y > taille.h / 2
			});
			return;
		}
		/* Autant de coups que de groupes. */
		vibrer(Array.from({ length: groupes() * 2 - 1 }, () => 90));
		for (const d of doigts.values()) {
			d.couleur = VIVES[d.groupe]!;
			eclater(d.x, d.y, 14, 500, [d.couleur]);
		}
		passer({ phase: 'groupes', message: 'Les groupes sont faits' });
	}

	const arreterImage = animer(toile, (c, l, h, t, dt) => {
		taille = { l, h };
		const e = Math.max(0, t - depuis);
		const R = Math.min(58, Math.min(l, h) * 0.15);
		if (phase === 'attente' && doigts.size >= minimum() && e > CALME + (sobre ? 600 : COMPTE)) tirer();
		else if (phase === 'attente' && doigts.size >= minimum() && !sobre) {
			const k = BATTEMENTS.findLastIndex((b) => b <= e - CALME);
			if (k > etape) {
				etape = k;
				vibrer([18, 50, 28]);
			}
		} else if (phase === 'tirage' && gagnant) {
			let k = Math.max(0, etape);
			while (k < ordre.length - 1 && instants[k + 1]! <= e) k++;
			if (k !== etape) {
				etape = k;
				ordre[k]!.lueur = 1;
				if (!sobre) coup(k / (ordre.length - 1));
			}
			if (e >= instants.at(-1)!) reveler();
		} else if (phase === 'tirage') {
			const u = sobre ? 1 : Math.min(1, e / 2200);
			const k = Math.floor((1 - (1 - u) ** 2) * 16);
			if (k !== etape) {
				etape = k;
				if (!sobre) coup(k / 16);
				for (const d of doigts.values()) d.couleur = VIVES[(d.groupe + k) % groupes()]!;
			}
			if (u === 1 && (sobre || e > 2400)) reveler();
		}

		const anneau = (d: { x: number; y: number }, r: number, trait: number, couleur: string, part = 1) => {
			c.beginPath();
			c.arc(d.x, d.y, Math.max(0, r), -TOUR / 4, -TOUR / 4 + TOUR * part);
			c.lineWidth = trait;
			c.lineCap = 'round';
			c.strokeStyle = couleur;
			c.stroke();
		};
		c.fillStyle = FOND;
		c.fillRect(0, 0, l, h);
		const ici = performance.now() - depuis;
		const souffle = sobre ? 0 : Math.sin(t / 260) * 4;

		if (phase === 'premier' && gagnant) {
			const q = sobre ? 1 : 1 - (1 - Math.min(1, ici / 650)) ** 3;
			disque(c, gagnant.x, gagnant.y, q * Math.hypot(l, h) * 1.05, gagnant.couleur);
			if (!sobre) {
				c.save();
				c.translate(gagnant.x, gagnant.y);
				c.rotate(t / 5000);
				c.globalAlpha = 0.2 * q;
				c.fillStyle = '#fff';
				for (let i = 0; i < 12; i++) {
					c.rotate(TOUR / 12);
					c.beginPath();
					c.moveTo(0, 0);
					c.lineTo(2400 * q, -270 * q);
					c.lineTo(2400 * q, 270 * q);
					c.fill();
				}
				c.restore();
			}
			disque(c, gagnant.x, gagnant.y, R * (1.05 + 0.35 * (sobre ? 1 : rebond(ici / 700))) + souffle, ENCRE);
			disque(c, gagnant.x, gagnant.y, R * 0.95 + souffle, gagnant.couleur);
		} else if (phase === 'groupes') {
			const tous = [...doigts.values()];
			const q = sobre ? 1 : Math.min(1, ici / 450);
			for (const g of new Set(tous.map((d) => d.groupe))) {
				const membres = tous.filter((d) => d.groupe === g);
				const mx = membres.reduce((s, d) => s + d.x, 0) / membres.length;
				const my = membres.reduce((s, d) => s + d.y, 0) / membres.length;
				c.lineWidth = 14;
				c.lineCap = 'round';
				c.strokeStyle = `${VIVES[g]}99`;
				for (const d of membres) {
					c.beginPath();
					c.moveTo(d.x, d.y);
					c.lineTo(d.x + (mx - d.x) * q, d.y + (my - d.y) * q);
					c.stroke();
				}
			}
			c.textAlign = 'center';
			c.textBaseline = 'middle';
			c.font = `700 ${Math.round(R)}px Sansita, 'Trebuchet MS', sans-serif`;
			for (const d of tous) {
				disque(c, d.x, d.y, R * (1 + 0.25 * (sobre ? 1 : rebond(ici / 700))) + souffle, d.couleur);
				anneau(d, R * 1.5 + souffle, 6, CREME);
				c.fillStyle = ENCRE;
				c.fillText(String(d.groupe + 1), d.x, d.y + 2);
			}
		} else {
			const tirage = phase === 'tirage' && !!gagnant;
			const compte = phase === 'attente' && doigts.size >= minimum() ? Math.max(0, Math.min(1, (e - CALME) / (sobre ? 600 : COMPTE))) : 0;
			for (const d of doigts.values()) {
				const age = Math.max(0, t - d.pose) / 600;
				if (tirage && ordre[etape] !== d) d.lueur *= Math.exp(-dt * 9);
				const lueur = tirage ? d.lueur : 0;
				const tremble = sobre ? 0 : 3 * compte * compte;
				const p = { x: d.x + entre(-0.5, 0.5) * tremble, y: d.y + entre(-0.5, 0.5) * tremble };
				if (!sobre && age < 1.2) {
					c.globalAlpha = 0.8 * (1 - age / 1.2);
					anneau(p, R * (1 + age * 1.6), 3, d.couleur);
				}
				c.globalAlpha = tirage ? 0.3 + 0.7 * lueur : 1;
				disque(c, p.x, p.y, R * (sobre ? 1 : rebond(age)) * (1 + 0.28 * lueur) + souffle / 2, d.couleur);
				if (compte) anneau(p, R * (1.75 - 0.42 * compte), 7, CREME, compte);
				if (lueur > 0.05) anneau(p, R * (1.45 + 0.2 * lueur), 6 * lueur, CREME);
				c.globalAlpha = 1;
			}
		}
		for (const p of eclats) {
			p.vy += 900 * dt;
			p.vx *= 1 - dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.a += p.s * dt;
			c.save();
			c.translate(p.x, p.y);
			c.rotate(p.a);
			c.fillStyle = p.couleur;
			c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
			c.restore();
		}
		eclats = eclats.filter((p) => p.y < h + 40);
	});

	const fil = new AbortController();
	const { signal } = fil;
	const ici = (e: PointerEvent) => {
		const b = surface.getBoundingClientRect();
		return [e.clientX - b.left, e.clientY - b.top] as const;
	};
	let clics = 0;
	surface.addEventListener('pointerdown', (e) => {
		const [x, y] = ici(e);
		if (e.pointerType !== 'mouse') return poser(`d${e.pointerId}`, x, y);
		/* À la souris, chaque clic laisse un doigt, et un clic dessus l'enlève. */
		const dessus = !fini() && [...doigts].find(([, d]) => Math.hypot(d.x - x, d.y - y) < 50);
		if (dessus) lever(dessus[0]);
		else poser(`s${clics++}`, x, y);
	}, { signal });
	addEventListener('pointermove', (e) => {
		const d = doigts.get(`d${e.pointerId}`);
		if (d && !fini()) [d.x, d.y] = ici(e);
	}, { signal });
	addEventListener('pointerup', (e) => lever(`d${e.pointerId}`), { signal });
	addEventListener('pointercancel', (e) => {
		if (fini() || !doigts.has(`d${e.pointerId}`)) return;
		recommencer('Le téléphone a lâché les doigts. Certains, comme l\'iPhone, n\'en suivent que cinq à la fois.');
	}, { signal });
	/* Sans cela, le navigateur prend plusieurs doigts pour un zoom. */
	surface.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false, signal });
	surface.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
	document.addEventListener('visibilitychange', () => document.hidden && !fini() && recommencer(), { signal });

	return {
		recommencer: () => recommencer(),
		arreter() {
			vibrer(0);
			fil.abort();
			arreterImage();
		}
	};
}
