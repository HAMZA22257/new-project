# صلّح — صورة الإنتاج (الواجهة المبنية + الخادم في خدمة واحدة)
# البناء:   docker build -t sallah .
# التشغيل:  docker run -p 4000:4000 --env-file server/.env -v sallah-data:/app/server/data sallah

# ——— 1) بناء الواجهة (React + Vite) ———
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY client/package.json client/package-lock.json ./client/
RUN npm ci --prefix client --no-audit --no-fund
COPY client ./client
RUN npm run build --prefix client

# ——— 2) الخادم (بدون أدوات التطوير) ———
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000
WORKDIR /app

# pg_dump للنسخ الاحتياطي (npm run backup) + setpriv لتشغيل الخادم بمستخدم غير root
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client util-linux ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY server/package.json server/package-lock.json ./server/
RUN npm ci --omit=dev --prefix server --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY --from=web /app/client/dist ./client/dist
COPY deploy/docker-entrypoint.sh /usr/local/bin/sallah-entrypoint
RUN chmod +x /usr/local/bin/sallah-entrypoint && mkdir -p /app/server/data && chown -R node:node /app/server/data

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sallah-entrypoint"]
CMD ["node", "server/src/index.js"]
