// Fichier produit par « npm run jeux ». Ne pas modifier à la main.
import type { EntreeCatalogue } from './index.ts';

export const catalogue: EntreeCatalogue[] = [
	{
		"id": "7-wonders",
		"nom": "7 Wonders (première édition)",
		"symbole": "temple",
		"ambiance": "antiquite",
		"motsCles": [
			"cartes",
			"civilisation",
			"repos production",
			"merveille",
			"seven"
		],
		"joueurs": {
			"min": 3,
			"max": 7
		},
		"mode": "individuel",
		"gagnant": "plus-haut",
		"manches": 1
	},
	{
		"id": "feuille-libre",
		"nom": "Feuille libre",
		"symbole": "crayon",
		"motsCles": [
			"générique",
			"libre",
			"simple",
			"tous les jeux",
			"plus haut"
		],
		"joueurs": {
			"min": 1,
			"max": 12
		},
		"mode": "individuel",
		"gagnant": "plus-haut",
		"manches": null
	},
	{
		"id": "feuille-libre-equipes",
		"nom": "Feuille libre par équipes",
		"symbole": "equipe",
		"motsCles": [
			"générique",
			"libre",
			"simple",
			"tous les jeux",
			"belote",
			"équipe"
		],
		"joueurs": {
			"min": 2,
			"max": 12
		},
		"mode": "equipes",
		"gagnant": "plus-haut",
		"manches": null
	},
	{
		"id": "feuille-libre-bas",
		"nom": "Feuille libre, le plus bas gagne",
		"symbole": "crayon",
		"motsCles": [
			"générique",
			"libre",
			"simple",
			"tous les jeux",
			"plus bas"
		],
		"joueurs": {
			"min": 1,
			"max": 12
		},
		"mode": "individuel",
		"gagnant": "plus-bas",
		"manches": null
	},
	{
		"id": "pixies",
		"nom": "Pixies",
		"symbole": "feuille",
		"ambiance": "sous-bois",
		"motsCles": [
			"cartes",
			"nature",
			"bombyx",
			"zone"
		],
		"joueurs": {
			"min": 2,
			"max": 5
		},
		"mode": "individuel",
		"gagnant": "plus-haut",
		"manches": 3
	},
	{
		"id": "skull-king",
		"nom": "Skull King",
		"symbole": "ancre",
		"ambiance": "haute-mer",
		"motsCles": [
			"cartes",
			"plis",
			"pirates",
			"annonces",
			"grandpa beck"
		],
		"joueurs": {
			"min": 2,
			"max": 8
		},
		"mode": "individuel",
		"gagnant": "plus-haut",
		"manches": 10
	},
	{
		"id": "skyjo",
		"nom": "Skyjo",
		"symbole": "grille",
		"ambiance": "mosaique",
		"motsCles": [
			"cartes",
			"magilano",
			"colonne"
		],
		"joueurs": {
			"min": 2,
			"max": 8
		},
		"mode": "individuel",
		"gagnant": "plus-bas",
		"manches": null
	},
	{
		"id": "yahtzee",
		"nom": "Yahtzee",
		"symbole": "de",
		"ambiance": "salon",
		"motsCles": [
			"dés",
			"yams",
			"yam's",
			"hasbro",
			"combinaisons"
		],
		"joueurs": {
			"min": 2,
			"max": 10
		},
		"mode": "individuel",
		"gagnant": "plus-haut",
		"manches": 1
	}
];
