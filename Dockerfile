FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY public ./public
COPY README.md ./

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0
ENV SESSIONS_DIR=/app/sessions

RUN mkdir -p /app/sessions

EXPOSE 8080

CMD ["node", "src/server.js"]
