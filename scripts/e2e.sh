#!/bin/sh
# Lance un fichier de tests par processus, chacun avec son serveur, puis résume.
cd "$(dirname "$0")/.." || exit 1
port=4180; etat=0; pids=""; mkdir -p test-results
for f in parcours accessibilite comptes mise-a-jour photo demande entree liens avatars tirage confort video conversion chargement; do
	port=$((port + 1))
	PORT_E2E=$port npx playwright test "$f" --workers=2 "$@" >"test-results/$f.log" 2>&1 &
	pids="$pids $!"
done
for p in $pids; do wait "$p" || etat=1; done
grep -ahE "^  [0-9]+\) |Error:|^ +(Expected|Received|\+  )|waiting for|spec.ts:[0-9]+:[0-9]+$|passed|failed" test-results/*.log | cut -c1-240
exit $etat
