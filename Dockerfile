FROM node:26-slim AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Affiché dans le menu Plus. Facultatif.
ARG VERSION=
RUN VERSION="$VERSION" npm run build && npm prune --omit=dev

FROM node:26-slim
ENV NODE_ENV=production PORT=8080 DATABASE=/donnees/marquassin.db VISUALS=/visuels
WORKDIR /app
COPY --from=construction /app/package.json ./
COPY --from=construction /app/node_modules ./node_modules
COPY --from=construction /app/build ./build
COPY --from=construction /app/server ./server
COPY --from=construction /app/src/lib ./src/lib
RUN mkdir /donnees && chown node /donnees
USER node
VOLUME /donnees
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s \
  CMD ["node", "-e", "fetch('http://localhost:'+process.env.PORT+(process.env.SOUS_DOSSIER||process.env.SUBFOLDER||'').replace(/[/]$/,'')+'/api/status').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/index.ts"]
