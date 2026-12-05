FROM node:22-alpine

WORKDIR /usr/src/app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy only the runtime entrypoint. config.js (secret token) is mounted
# at runtime by docker-compose and must never be baked into the image
# (see .dockerignore).
COPY lurker.js ./

USER node

CMD ["node", "lurker.js"]
