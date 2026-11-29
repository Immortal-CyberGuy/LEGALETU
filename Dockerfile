# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY package.json package-lock.json ./
# The existing React UI has packages with legacy peer version ranges.
RUN npm ci --legacy-peer-deps --no-audit --no-fund
COPY index.html vite.config.js tailwind.config.js postcss.config.js ./
COPY public/ public/
COPY src/ src/
# Only public browser settings belong in this build stage.
ARG VITE_API_URL
ARG VITE_FIREBASE_API
ARG VITE_FIREBASE_AUTH
ARG VITE_FIREBASE_ID
ARG VITE_FIREBASE_BUCKET
ARG VITE_FIREBASE_SENDER
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASURE
ARG VITE_LAWYER_API_KEY
RUN npm run build

FROM node:22-bookworm-slim AS app
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates poppler-utils \
    && rm -rf /var/lib/apt/lists/*
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/app.js server/index.js server/analyze.js ./
COPY server/src/ src/
COPY eng.traineddata ./
COPY --from=web /web/dist/ dist/
RUN mkdir -p uploads && chown node:node /app uploads
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "app.js"]
