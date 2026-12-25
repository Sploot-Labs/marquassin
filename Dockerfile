FROM node:26-slim AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:26-slim
ENV NODE_ENV=production PORT=8080 BASE_DONNEES=/donnees/ardoise.db
WORKDIR /app
COPY --from=construction /app/package.json ./
COPY --from=construction /app/node_modules ./node_modules
COPY --from=construction /app/build ./build
COPY --from=construction /app/serveur ./serveur
COPY --from=construction /app/src/lib ./src/lib
RUN mkdir /donnees && chown node /donnees
USER node
VOLUME /donnees
EXPOSE 8080
CMD ["node", "serveur/index.ts"]
