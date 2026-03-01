FROM node:20-alpine

# Install postgresql-client for pg_dump and psql (backup/restore)
RUN apk add --no-cache postgresql-client

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY src/ ./src/

EXPOSE 4000

CMD ["node", "src/index.js"]
