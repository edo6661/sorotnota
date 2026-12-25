FROM node:26.15.1-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --prefer-offline
COPY . .
RUN npm run build

FROM build AS worker-modules
# the worker never loads the browser side, which is most of the size
RUN npm prune --omit=dev --no-audit --no-fund && rm -rf node_modules/next node_modules/@next node_modules/@swc node_modules/lucide-react node_modules/react-dom node_modules/@tanstack node_modules/tailwindcss node_modules/@tailwindcss node_modules/lightningcss*

FROM node:26.15.1-slim AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=worker-modules /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/worker.mjs"]

FROM node:26.15.1-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/samples ./samples
USER node
EXPOSE 3000
CMD ["node", "server.js"]
