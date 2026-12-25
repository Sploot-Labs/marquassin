#!/bin/sh
# sh mettre-a-jour.sh <image> [compte GitHub, avec le jeton sur l'entrée standard]
# Copie la base, installe l'image, et revient à la précédente si la nouvelle ne démarre pas.
set -eu
nouvelle=$1
[ -f .env ] || { echo "Il manque le fichier .env (voir env.exemple)." >&2; exit 1; }
ancienne=$(sed -n 's/^IMAGE=//p' .env)

noter() {
	{ grep -v '^IMAGE=' .env || true; echo "IMAGE=$1"; } > .env.nouveau
	mv .env.nouveau .env
}
demarrer() { docker compose up -d --wait --wait-timeout 90 </dev/null; }

if [ $# -gt 1 ]; then
	# Identifiants dans un dossier jetable, pour ne rien laisser sur le serveur.
	identifiants=$(mktemp -d)
	trap 'rm -rf "$identifiants"' EXIT
	docker --config "$identifiants" login ghcr.io -u "$2" --password-stdin >/dev/null
	docker --config "$identifiants" pull -q "$nouvelle"
else
	docker pull -q "$nouvelle"
fi

if [ -n "$ancienne" ] && [ -n "$(docker compose ps -q --status running ardoise)" ]; then
	docker compose exec -T ardoise node -e '
		const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
		const fs = process.getBuiltinModule("node:fs");
		const d = "/donnees/copies";
		fs.mkdirSync(d, { recursive: true });
		const f = `${d}/${new Date().toISOString().replace(/[:.]/g, "-")}.db`;
		new DatabaseSync(process.env.BASE_DONNEES).exec(`VACUUM INTO \x27${f}\x27`);
		for (const x of fs.readdirSync(d).sort().slice(0, -10)) fs.unlinkSync(`${d}/${x}`);
		console.log("Base copiée dans", f);
	' </dev/null
fi

noter "$nouvelle"
if demarrer; then
	echo "En ligne : $nouvelle"
else
	docker compose logs --tail 40 ardoise >&2 || true
	[ -n "$ancienne" ] || exit 1
	echo "Échec, retour à $ancienne" >&2
	noter "$ancienne"
	demarrer
	exit 1
fi
