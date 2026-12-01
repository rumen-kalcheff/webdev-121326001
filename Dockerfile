FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production
# Booking hours mean the university's local time, not the host's (UTC).
ENV TZ=Europe/Sofia

# Dependencies first, so that a change in the code does not reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY db ./db

USER node
EXPOSE 3000
# node directly, not npm, so the stop signal reaches the app. Values come from the environment.
CMD ["node", "src/index.js"]
