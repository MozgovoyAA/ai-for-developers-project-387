FROM node:26-slim AS build

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/

RUN npm ci --prefix backend && npm ci --prefix frontend

COPY backend ./backend
COPY frontend ./frontend

RUN npm run build --prefix backend && npm run build --prefix frontend

FROM node:26-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/

RUN npm ci --omit=dev --prefix backend && npm cache clean --force

COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/frontend/dist ./frontend/dist

USER node

EXPOSE 3000

CMD ["node", "backend/dist/index.js"]
