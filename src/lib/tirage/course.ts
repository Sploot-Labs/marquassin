import { avance, DUREE, type Scenario } from '../moteur/tirage.ts';
import { animer, CREME, disque, ENCRE, entre, TOUR } from './dessin.ts';

/** « Prêts ? Partez ! », en secondes, avant que les coureurs s'élancent. */
const DEPART = 1.8;
/** Au-delà, plusieurs coureurs partagent une piste. */
const PISTES = 8;

/* La silhouette de la mascotte, sur une grille de 64, tournée vers la droite. */
const CORPS = 'M4 50C4 31 13 20 26 19Q25 12 28 9 38 14 41 22 46 31 55 36L59 35Q61 42 59 49 52 49 46 53H7Q4 53 4 50z';
const RAIES = 'M11 41Q16 30 28 28.5M16 48.5Q21 39 32 37.5';
const QUEUE = 'M5 42Q-2 40-1 33';
const PATTES = [[12, 50, 0], [22, 50, 2.4], [37, 50, 3.1], [46, 48, 5.5]] as const;

export interface Inscrit {
	nom: string;
	couleur: string;
}

/** Dessine la course sur `toile`. `bas` donne la hauteur prise par le résultat, pour ne pas dessiner dessous. */
export function courir(
	toile: HTMLCanvasElement,
	inscrits: Inscrit[],
	{ gagnant, coureurs }: Scenario,
	{ sobre, police, bas, crier, finir }: { sobre: boolean; police: string; bas: () => number; crier: (mot: string) => void; finir: () => void }
) {
	const formes = { corps: new Path2D(CORPS), raies: new Path2D(RAIES), queue: new Path2D(QUEUE) };
	const n = coureurs.length;
	const parPiste = Math.ceil(n / PISTES);
	const pistes = Math.ceil(n / parPiste);
	const derniere = Math.max(...coureurs.map((c) => c.arrivee));
	let debut = performance.now();
	let fini = false;
	let mot = '';
	let grains: { x: number; y: number; vx: number; vy: number; r: number; vie: number; couleur: string; fixe?: boolean }[] = [];

	function terminer() {
		if (fini) return;
		fini = true;
		/* Passer la course place chacun à l'arrivée. */
		debut = Math.min(debut, performance.now() - 1000 * (DEPART + derniere + 3));
		crier('');
		finir();
		if (sobre) return;
		for (let i = 0; i < 110; i++)
			grains.push({
				fixe: true, x: entre(0, toile.clientWidth), y: entre(-toile.clientHeight / 2, 0), vx: entre(-40, 40), vy: entre(0, 120),
				r: entre(3, 7), vie: 3, couleur: inscrits[i % n]!.couleur
			});
	}

	function sanglier(
		c: CanvasRenderingContext2D, x: number, y: number, h: number, couleur: string,
		p: { foulee: number; saut: number; penche: number; sonne: boolean; couronne: boolean }
	) {
		c.save();
		c.translate(x, y - p.saut);
		c.rotate(p.penche);
		c.scale(h / 62, h / 62);
		c.translate(-32, -62);
		c.lineCap = c.lineJoin = 'round';
		for (const [trait, epaisseur] of [[ENCRE, 11], [couleur, 6]] as const) {
			c.strokeStyle = trait;
			c.lineWidth = epaisseur;
			c.beginPath();
			for (const [px, py, decalage] of PATTES) {
				const a = p.saut > 2 ? 0.9 * Math.sign(px - 28) : Math.sin(p.foulee + decalage) * 0.75;
				c.moveTo(px, py);
				c.lineTo(px + Math.sin(a) * 11, py + Math.cos(a) * 10);
			}
			c.stroke();
		}
		c.strokeStyle = ENCRE;
		c.lineWidth = 7;
		c.stroke(formes.queue);
		c.lineWidth = 6;
		c.stroke(formes.corps);
		c.fillStyle = couleur;
		c.fill(formes.corps);
		c.strokeStyle = 'rgb(255 255 255 / 0.65)';
		c.lineWidth = 3.6;
		c.stroke(formes.raies);
		disque(c, 43, 34, 5, '#fff');
		if (p.sonne) {
			c.strokeStyle = ENCRE;
			c.lineWidth = 2;
			c.stroke(new Path2D('M40 31L46 37M46 31L40 37'));
		} else disque(c, 44.5, 34, 2.6, ENCRE);
		if (p.couronne) {
			const couronne = new Path2D('M24 10L22 -5 29 1 34 -8 39 1 46 -5 44 10z');
			c.fillStyle = '#ffd23f';
			c.fill(couronne);
			c.strokeStyle = ENCRE;
			c.lineWidth = 2.5;
			c.stroke(couronne);
		}
		c.restore();
	}
	function obstacle(c: CanvasRenderingContext2D, x: number, y: number, u: number, sorte: number) {
		c.strokeStyle = ENCRE;
		c.lineWidth = 2.5;
		c.lineJoin = 'round';
		c.beginPath();
		if (sorte === 0) {
			c.fillStyle = '#b9743a';
			c.roundRect(x - u * 0.6, y - u * 0.8, u * 1.2, u * 0.8, 4);
			c.fill();
			c.moveTo(x - u * 0.6, y - u * 0.4);
			c.lineTo(x + u * 0.6, y - u * 0.4);
			c.stroke();
		} else if (sorte === 1) {
			c.fillStyle = CREME;
			c.rect(x - u * 0.22, y - u * 0.5, u * 0.44, u * 0.5);
			c.fill();
			c.stroke();
			c.fillStyle = '#e5484d';
			c.beginPath();
			c.arc(x, y - u * 0.42, u * 0.55, Math.PI, 0);
			c.closePath();
			c.fill();
			c.stroke();
			disque(c, x - u * 0.2, y - u * 0.65, u * 0.1, '#fff');
			disque(c, x + u * 0.2, y - u * 0.6, u * 0.12, '#fff');
		} else {
			c.fillStyle = '#8b949b';
			c.moveTo(x - u * 0.7, y);
			c.quadraticCurveTo(x - u * 0.5, y - u * 0.9, x, y - u * 0.8);
			c.quadraticCurveTo(x + u * 0.65, y - u * 0.7, x + u * 0.7, y);
			c.closePath();
			c.fill();
			c.stroke();
		}
	}
	function paysage(c: CanvasRenderingContext2D, l: number, h: number, vue: number) {
		const ciel = c.createLinearGradient(0, 0, 0, h);
		ciel.addColorStop(0, '#5bb8ee');
		ciel.addColorStop(1, '#cdeffc');
		c.fillStyle = ciel;
		c.fillRect(0, 0, l, h);
		const boucle = l + 260;
		c.fillStyle = 'rgb(255 255 255 / 0.85)';
		for (let i = 0; i < 7; i++) {
			const x = ((((i * 173 - vue * 0.12) % boucle) + boucle) % boucle) - 130;
			const y = h * (0.06 + ((i * 0.37) % 1) * 0.5);
			c.beginPath();
			for (const [a, b, r] of [[0, 0, 24], [26, -9, 30], [56, 0, 22]] as const) {
				c.moveTo(x + a + r, y + b);
				c.arc(x + a, y + b, r, 0, TOUR);
			}
			c.fill();
		}
		for (const [vitesse, couleur, r] of [[0.25, '#9ad9a0', 170], [0.45, '#6cc27a', 120]] as const) {
			const pas = r * 1.3;
			const premier = Math.floor((vue * vitesse) / pas) - 1;
			for (let i = premier; i * pas - vue * vitesse < l + r * 1.2; i++)
				disque(c, i * pas - vue * vitesse, h + r * 0.25, r * (1 + 0.18 * Math.sin(i * 2.1)), couleur);
		}
	}

	const arreter = animer(toile, (c, l, h, maintenant, dt) => {
		const t = (maintenant - debut) / 1000 - DEPART;
		const echelle = Math.min(1.8, Math.max(1, l / 390));
		const long = 2600 * echelle;
		const [haut, pied] = [64, fini ? bas() : 16];
		const pas = Math.min(150, (h - haut - pied) / pistes);
		const sol = pas * (parPiste > 1 ? 0.34 : 0.18);
		const rang = parPiste > 1 ? sol / parPiste : 0;
		const corps = pas * (parPiste > 1 ? 0.42 : 0.5);

		/* Après la ligne, ceux d'une même piste s'arrêtent l'un devant l'autre. */
		const repos = (i: number) => 80 + 75 * (i % parPiste);
		const places = coureurs.map((r, i) => avance(r, t) * long + (t > r.arrivee ? repos(i) * echelle * (1 - Math.exp(-(t - r.arrivee) * 2)) : 0));
		const devant = Math.max(...places);
		const tete = t < DUREE ? places.indexOf(devant) : gagnant;
		/* Suit la tête, et recule un peu pour garder le dernier à l'écran quand il y a la place. */
		const vue = Math.min(
			long + (50 + repos(parPiste - 1)) * echelle - l * 0.86,
			Math.max(-l * 0.25, devant - l * 0.86, Math.min(devant - l * 0.64, Math.min(...places) - l * 0.25))
		);
		paysage(c, l, h, vue);

		const y0 = haut + Math.max(0, (h - haut - pied - pas * pistes) / 2);
		for (let p = 0; p < pistes; p++) {
			const y = y0 + pas * (p + 1) - sol;
			c.fillStyle = '#8a5230';
			c.fillRect(0, y, l, sol);
			c.fillStyle = '#74421f';
			for (let x = -(((vue % 48) + 48) % 48); x < l; x += 48) c.fillRect(x, y + sol * 0.75, 24, sol * 0.25);
			c.fillStyle = '#3fa34d';
			c.fillRect(0, y - 1, l, parPiste > 1 ? sol * 0.75 : sol * 0.36);
			for (const [x, colonnes] of [[-vue, 1], [long - vue, 2]] as const) {
				if (x < -20 || x > l + 20) continue;
				for (let k = 0; k * 7 < pas * 0.8 - 7; k++)
					for (let j = 0; j < colonnes; j++) {
						c.fillStyle = (k + j) % 2 ? '#fff' : ENCRE;
						c.fillRect(x + j * 7, y - (k + 1) * 7, 7, 7);
					}
			}
		}

		const noms: { nom: string; x: number; y: number; w: number }[] = [];
		const lettres = Math.max(13, Math.min(17, corps * 0.34));
		c.font = `700 ${lettres}px ${police}`;
		coureurs.forEach((r, i) => {
			const y = y0 + pas * (Math.floor(i / parPiste) + 1) - sol + rang * ((i % parPiste) + 0.5);
			const x = places[i]!;
			const { couleur, nom } = inscrits[i]!;
			const visible = (z: number) => z - vue > -80 && z - vue < l + 80;
			for (const b of r.boue)
				if (visible(b * long)) {
					c.fillStyle = '#4a2817';
					c.beginPath();
					c.ellipse(b * long - vue, y + 2, corps * 0.7, corps * 0.11, 0, 0, TOUR);
					c.fill();
				}
			for (const b of r.glands) {
				if (x > b * long - 6 || !visible(b * long)) continue;
				const [gx, gy] = [b * long - vue, y - corps * 0.55 + Math.sin(maintenant / 200) * 3];
				disque(c, gx, gy + 3, corps * 0.17, ENCRE);
				disque(c, gx, gy + 3, corps * 0.13, '#f2b33d');
				c.fillStyle = '#74421f';
				c.fillRect(gx - corps * 0.16, gy - corps * 0.1, corps * 0.32, corps * 0.1);
			}
			let saut = 0;
			let penche = 0;
			for (const o of r.obstacles) {
				if (visible(o.x * long)) obstacle(c, o.x * long - vue, y, corps * 0.42, o.sorte);
				const d = (x - o.x * long) / (corps * 1.25);
				if (Math.abs(d) < 1) {
					saut = (1 - d * d) * corps * 0.62;
					penche = d * 0.3;
				}
			}
			const court = t > 0 && t < r.arrivee;
			const embourbe = court && r.boue.some((b) => x > b * long - 10 && x < b * long + 110 * echelle);
			const lance = court && !embourbe && r.glands.some((b) => x > b * long && x < b * long + 230 * echelle);
			if (court && !sobre && Math.random() < (embourbe || lance ? 0.6 : 0.12))
				grains.push({
					x: x - corps * 0.4, y: y - saut - 2, vx: entre(-90, -20), vy: entre(embourbe ? -150 : -60, -20),
					r: entre(2, embourbe ? 5 : 4), vie: 0.5, couleur: embourbe ? '#4a2817' : lance ? '#ffd23f' : '#e8d3b0'
				});
			if (lance) {
				c.strokeStyle = 'rgb(255 255 255 / 0.9)';
				c.lineWidth = 3;
				c.beginPath();
				for (let j = 0; j < 3; j++) {
					const z = y - saut - corps * (0.25 + j * 0.25);
					c.moveTo(x - vue - corps * 0.65, z);
					c.lineTo(x - vue - corps * entre(1.1, 1.6), z);
				}
				c.stroke();
			}
			if (t > r.arrivee && i === gagnant && !sobre) saut = Math.abs(Math.sin(maintenant / 170)) * corps * 0.4;
			sanglier(c, x - vue, y, corps, couleur, {
				foulee: court ? x / (9 * echelle) : t < 0 ? maintenant / 70 : 0,
				saut,
				penche: embourbe ? Math.sin(maintenant / 60) * 0.12 : penche,
				sonne: embourbe,
				couronne: i === tete && t > 0.6
			});
			/* Un nom très long cacherait la course : on le coupe. */
			const affiche = nom.length > 12 ? `${nom.slice(0, 11)}…` : nom;
			const w = c.measureText(affiche).width + 14;
			noms.push({ nom: affiche, x: Math.max(4, x - vue - corps * 0.6 - w), y: y - corps * 0.55, w });
		});
		for (const g of grains) {
			g.vy += 400 * dt;
			g.x += g.vx * dt;
			g.y += g.vy * dt;
			g.vie -= dt;
			disque(c, g.fixe ? g.x : g.x - vue, g.y, g.r, g.couleur);
		}
		grains = grains.filter((g) => g.vie > 0);
		/* Les noms passent devant tout le reste. */
		c.textBaseline = 'middle';
		c.textAlign = 'left';
		for (const e of noms) {
			c.fillStyle = '#fff8e8';
			c.beginPath();
			c.roundRect(e.x, e.y - lettres * 0.7, e.w, lettres * 1.4, 7);
			c.fill();
			c.fillStyle = ENCRE;
			c.fillText(e.nom, e.x + 7, e.y + 1);
		}

		if (fini) return;
		const cri = t < -0.7 ? 'Prêts ?' : t < 0.6 ? 'Partez !' : '';
		if (cri !== mot) crier((mot = cri));
		if (t > derniere + 0.5) terminer();
	});
	if (sobre) terminer();
	return { passer: terminer, arreter };
}
