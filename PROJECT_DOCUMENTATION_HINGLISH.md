# CaRa E-Commerce + Redis + CDN (A-Z Detailed Documentation in Hinglish)

## 1) Project ka High-Level Overview
Ye project ek **full e-commerce website** hai jisme:
- Frontend: multi-page static site (HTML + CSS + Vanilla JS)
- Backend: Node.js + Express API
- Cache layer: Redis
- Object storage: MinIO (S3 compatible)
- CDN-style delivery: Nginx reverse proxy through `/cdn`
- Orchestration: Docker Compose

Main objective: **product/feed APIs ko fast banana** using Redis cache + media serving ko scalable banana via CDN-like path.

---

## 2) Tech Stack Breakdown (Kya use ho raha hai aur kyu)

### Frontend
- HTML pages: `index.html`, `shop.html`, `sproduct.html`, `about.html`, `blog.html`, `cart.html`, `contact.html`
- Styling: `style.css`
- Logic: `script.js`
- Icons: Font Awesome
- Font: Spartan (Google Fonts)

### Backend
- Node.js (ES modules)
- Express server
- Multer (file upload ke liye)
- ioredis (Redis client)
- AWS SDK S3 Client (MinIO ke saath)
- nanoid (unique IDs)
- mime-types (file extension detect)

### Infra
- Redis container
- MinIO container
- MinIO setup container (`minio/mc`) for bucket create + public access
- Backend container
- Nginx container as web server + reverse proxy

---

## 3) Folder Structure (Aankh band karke samajh lo)

- `backend/`
  - `.env.example` -> env variables template
  - `Dockerfile` -> backend image build instructions
  - `package.json` -> dependencies + npm start
  - `src/index.js` -> complete API logic
- `frontend/`
  - 7 HTML pages
  - `style.css` -> complete responsive design
  - `script.js` -> API integration, perf bar, cart logic
  - `img/` -> all assets
- `nginx/nginx.conf` -> reverse proxy and static serving config
- `docker-compose.yml` -> full multi-service orchestration
- `README.md` -> quick start summary
- `PROJECT_DOCUMENTATION_HINGLISH.md` -> ye detailed document

---

## 4) End-to-End Architecture Flow

Client browser request flow:
1. User opens `http://localhost:8080`
2. Nginx static files serve karta hai (`frontend` folder)
3. Frontend JS API call karta hai `/api/...`
4. Nginx `/api/` ko backend container par proxy karta hai
5. Backend pehle Redis check karta hai
   - Hit: data Redis se (fast)
   - Miss: memory store se fresh data + Redis me cache set
6. Agar media upload hai to MinIO bucket me store hota hai
7. Media URL `http://localhost:8080/cdn/media/...` format me banta hai
8. Nginx `/cdn/` ko MinIO tak proxy karta hai

Is architecture se app me **fast API responses + CDN-style media delivery** milta hai.

---

## 5) Docker Compose Deep Explanation (line-by-line concept)

File: `docker-compose.yml`

### Service: `redis`
- Image: `redis:7-alpine`
- Port mapping: `6379:6379`
- Role: API responses ko cache karna

### Service: `minio`
- Image: `minio/minio:latest`
- Command: `server /data --console-address ":9001"`
- Ports:
  - `9000` -> S3 API endpoint
  - `9001` -> MinIO web console
- Env credentials:
  - user/pass both `minioadmin`
- Volume: `minio-data:/data`
- Role: object storage for uploaded media

### Service: `minio-setup`
- Image: `minio/mc:latest` (MinIO Client)
- Depends on: `minio`
- Restart: `on-failure` (important for startup race condition)
- Entrypoint logic:
  - wait until MinIO reachable
  - alias set
  - create bucket `media`
  - set anonymous download (public read)
- Role: bucket auto setup without manual steps

### Service: `backend`
- Build context: `./backend`
- Env file: `./backend/.env.example`
- Depends on: `redis`, `minio`
- Expose: `3000`
- Role: APIs, caching logic, upload pipeline

### Service: `nginx`
- Image: `nginx:alpine`
- Depends on: `backend`
- Port mapping: `8080:80`
- Volumes:
  - `./frontend:/usr/share/nginx/html:ro`
  - `./nginx/nginx.conf:/etc/nginx/nginx.conf:ro`
- Role: static frontend + reverse proxy for API and CDN path

### Volume
- `minio-data`: MinIO persisted storage

---

## 6) Nginx Config Detailed

File: `nginx/nginx.conf`

- `include /etc/nginx/mime.types;`
  - Correct MIME types ensure CSS/JS/video/image proper serve
- `gzip on;`
  - response compression for performance
- `location /`:
  - static files serve from frontend root
  - `try_files` fallback to `/index.html`
- `location /api/`:
  - proxy to `http://backend:3000/`
  - browser `/api/feed` effectively backend `/feed` pe जाता है
- `location /cdn/`:
  - proxy to `http://minio:9000/`
  - browser `/cdn/media/object` -> MinIO object route

---

## 7) Backend `index.js` Full Working Explanation

### 7.1 Bootstrap phase
- `dotenv.config()` env load करता है
- CORS middleware:
  - `Access-Control-Allow-Origin: *`
  - allowed methods: GET, POST, OPTIONS
  - OPTIONS preflight handled with 204
- `express.json()` enabled
- Multer memory storage configured for upload

### 7.2 Env Variables Parsing
Important vars:
- `PORT`
- `REDIS_URL`
- `S3_ENDPOINT`
- `S3_REGION`
- `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- `S3_BUCKET`
- `CDN_BASE_URL`
- `FEED_CACHE_TTL` (default 30 sec)
- `MEDIA_CACHE_TTL` (default 60 sec)
- `SEED_COUNT` (default 50/60 practical)

### 7.3 Redis + S3 Client Setup
- Redis client via `new Redis(REDIS_URL)`
- S3 client configured with `forcePathStyle: true` (MinIO compatibility)

### 7.4 In-memory store model
- `mediaStore` (Map by id)
- `mediaList` (array for pagination/feed)

### 7.5 Bucket safety
`ensureBucket()`:
- pehle `HeadBucket` try
- missing ho to `CreateBucket`
- startup par call hota hai

### 7.6 Seed data generation
`seedMedia()` e-commerce style products create karta hai:
- random-ish brand/category/title/price/rating
- product images from local `img/products/*.jpg`
- `SEED_COUNT` products auto available

### 7.7 APIs

#### `GET /health`
Returns `{ status: "ok" }`

#### `GET /feed?page=&limit=`
- Cache key: `feed:page:limit`
- Redis hit:
  - response: `{ source: "redis", ...payload }`
- Redis miss:
  - paginate `mediaList`
  - Redis `SET EX FEED_CACHE_TTL`
  - response: `{ source: "fresh", ...payload }`

#### `GET /media/:id`
- Cache key: `media:id`
- Redis hit => `source: redis`
- miss => in-memory find + cache set for `MEDIA_CACHE_TTL`

#### `POST /upload` (multipart form-data)
- required: file (`file` field)
- optional: `title`
- file MinIO me save as `uploads/<id>.<ext>`
- response item me CDN URL build hota hai:
  - `${CDN_BASE_URL}/${S3_BUCKET}/${key}`
- upload ke baad feed cache invalidation:
  - `redis.keys("feed:*")` + `redis.del(...)`

### 7.8 Performance logic
- Feed/API response me `source` field diya jata hai (`fresh` or `redis`)
- frontend perf bar isi source ko read karke status show karta hai

---

## 8) Frontend `script.js` Deep Dive

### 8.1 API base resolution
`resolveApiBase()` logic:
- अगर HTML meta `api-base` explicitly set hai, वही use
- port 8080 pe host ho to `/api`
- local file open ho to direct `http://127.0.0.1:3000`

### 8.2 Perf Bar elements
Reads these IDs:
- `#stat-source`
- `#stat-time`
- `#stat-count`

`updateStats(source, timeMs)`:
- source redis -> `Redis ⚡`
- source fresh -> `Fresh 🐢`
- latency ms + total loaded count update

### 8.3 Product loading
`loadProducts()`:
- `/feed?page=x&limit=8` fetch
- cards render to `#api-products`
- totalLoaded update
- load more button disable on full load

### 8.4 Universal perf ping
Pages without grid/cart me lightweight ping run hota hai:
- `/feed?page=1&limit=1`
- taaki perf bar har page pe populate ho

### 8.5 Cart system
- localStorage key: `cara_cart`
- add/update/remove quantity functions
- `renderCart()` cart page pe `#cart-body` table fill karta hai
- product detail `GET /media/:id` se fetch hoti hai
- totals calculate hote hain (`cart-subtotal`, `cart-total`)
- cart page par additional ping run hota hai for perf bar

### 8.6 Mobile nav
- hamburger (`#bar`) click -> navbar active class
- close icon (`#close`) -> class remove

---

## 9) Page-by-Page Feature Documentation

## `index.html` (Home)
- Perf bar top fixed
- Hero + feature boxes
- Static featured products
- API-driven new arrivals (`#api-products`)
- `Load More` button
- Newsletter + footer

## `shop.html`
- Full API-driven products listing
- Pagination-like load more behavior
- Perf bar real-time cache source dikhata hai

## `sproduct.html`
- Static product detail layout
- image thumbnail switch script
- add-to-cart button integration via common script
- perf bar via universal ping

## `cart.html`
- Cart table dynamically filled from localStorage + `/media/:id`
- coupon + totals UI
- perf bar ping enabled (cart-specific fix applied)

## `about.html`
- company intro + architecture mention
- autoplay loop video section
- perf bar via universal ping

## `blog.html`
- static content cards related to Redis/CDN/architecture themes
- perf bar via universal ping

## `contact.html`
- office details + map iframe + contact form
- team cards
- perf bar via universal ping

---

## 10) Styling System (`style.css`) Overview

`style.css` me major blocks:
- global typography + spacing helpers (`section-p1`, `section-m1`)
- perf bar styles (`#perf-bar`, cached/fresh colors)
- header/nav + sticky layout
- hero/banner sections
- product card grid styling
- single product page (`#prodetails`)
- blog layout (`#blog`)
- cart layout (`#cart`, `#cart-add`)
- contact layout (`#contact-details`, `#form-details`)
- about layout (`#about-head`, `#about-app`)
- responsive media query at max-width 799px

---

## 11) Cache Strategy (Redis behavior practical terms)

### Feed cache
- Key format: `feed:<page>:<limit>`
- TTL: `FEED_CACHE_TTL` (default 30s)
- First call fresh, next repeated call redis

### Media cache
- Key format: `media:<id>`
- TTL: `MEDIA_CACHE_TTL` (default 60s)
- Product detail/cart item fetch fast ho jata hai repeat pe

### Invalidation
- New upload ke baad all `feed:*` keys delete
- So next feed request updated list return karta hai

---

## 12) CDN Part Exactly Kaise Work karta hai

Important distinction:
- Redis = API response caching
- CDN path (`/cdn`) = media/object delivery routing

Flow:
1. Upload API MinIO bucket me object store karta hai
2. Backend CDN URL generate karta hai
3. Browser `/cdn/...` hit karta hai
4. Nginx path ko MinIO pe proxy karta hai
5. Object direct serve hota hai

Isko “CDN-style setup” bol sakte ho (local dev version). Production me same pattern CloudFront/Cloudflare + S3 ke saath scale hota hai.

---

## 13) Environment Variables Detailed Meaning

File: `backend/.env.example`

- `PORT=3000` -> backend listen port
- `REDIS_URL=redis://redis:6379` -> docker internal redis host
- `S3_ENDPOINT=http://minio:9000` -> minio s3 API endpoint
- `S3_REGION=us-east-1` -> required by S3 SDK
- `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` -> MinIO credentials
- `S3_BUCKET=media` -> target bucket name
- `CDN_BASE_URL=http://localhost:8080/cdn` -> public CDN base
- `FEED_CACHE_TTL=30` -> feed cache expiry seconds
- `MEDIA_CACHE_TTL=60` -> media item cache expiry seconds
- `SEED_COUNT=60` -> initial product count
- `USE_PICSUM_SEED=true` -> currently seed logic local product images use kar raha hai

---

## 14) How to Run (Local with Docker)

### Start
```bash
docker compose up --build -d
```

### Access
- App: `http://localhost:8080`
- Backend health: `http://localhost:8080/api/health`
- MinIO console: `http://localhost:9001`

### Stop
```bash
docker compose down
```

### Reset all data (including volumes)
```bash
docker compose down -v
```

---

## 15) Verification Checklist (Feature by Feature)

1. Home open karo -> perf bar visible hona chahiye
2. Shop page pe 2 bar load more karo -> source fresh/redis toggle observe karo
3. Cart me item add karo -> cart totals update check karo
4. Cart page refresh -> items persist from localStorage
5. About/Blog/Contact pe perf bar should not remain “—” (ping in place)
6. `GET /api/feed?page=1&limit=8` repeat karo -> second call likely redis
7. Upload test -> new item feed top me appear + feed cache invalidated

---

## 16) Troubleshooting Guide

### Issue: Perf bar “—” dikha raha hai
- Check page me perf bar IDs exist: `stat-source`, `stat-time`, `stat-count`
- Ensure `script.js` loaded
- Network tab me `/api/feed` ya `/api/media/:id` call aa rahi hai ya nahi

### Issue: `/api/...` 404 / 405
- Nginx config me `/api/` proxy verify karo
- Backend container running check
- CORS middleware order backend me correct hona chahiye (already configured)

### Issue: Upload pe `NoSuchBucket`
- `minio-setup` container logs check
- bucket creation race condition ke liye retry + restart already configured

### Issue: Images/JS/CSS wrong MIME type
- `include /etc/nginx/mime.types;` मौजूद है (nginx config)

### Issue: Cart empty after restart
- Cart localStorage-based hai, browser/storage clear hone pe reset hoga

---

## 17) Security & Production Notes

Current setup dev/demo-friendly hai. Production ke liye recommended:
- MinIO credentials hardcoded na rakho
- CORS restricted origins use karo
- Redis auth enable karo
- HTTPS terminate with certs
- proper CDN (CloudFront/Cloudflare) use with cache headers
- rate limiting for upload API

---

## 18) API Contract Quick Reference

### `GET /api/health`
Response:
```json
{ "status": "ok" }
```

### `GET /api/feed?page=1&limit=8`
Response shape:
```json
{
  "source": "fresh|redis",
  "page": 1,
  "limit": 8,
  "total": 60,
  "items": [ ... ]
}
```

### `GET /api/media/:id`
Response shape:
```json
{
  "source": "fresh|redis",
  "id": "...",
  "title": "...",
  "price": 99.99,
  "image": "img/products/f1.jpg"
}
```

### `POST /api/upload`
- Content-Type: `multipart/form-data`
- Fields:
  - `file` (required)
  - `title` (optional)

---

## 19) Important Internal Design Decisions

1. **Why Redis TTL short rakha?**
   - Demo me fresh vs cached behavior quickly visible hota hai.
2. **Why MinIO?**
   - Local S3-compatible environment without AWS dependency.
3. **Why Nginx front-door?**
   - Single origin feel: static + api + cdn in one host/port.
4. **Why localStorage cart?**
   - Backend auth/order complexity avoid karke fast prototype.

---

## 20) Future Enhancements Roadmap

- Product search/filter/sort backend side
- Auth + user-specific cart in DB
- Checkout + orders service
- real CDN with signed URLs
- observability: Prometheus/Grafana + structured logs
- unit/integration tests

---

## 21) Quick Summary in One Line

Ye project ek **Redis cached + CDN-proxied full e-commerce demo architecture** hai jo frontend UX, backend APIs, caching, storage, reverse proxy aur Docker orchestration ko practical तरीके se end-to-end demonstrate karta hai.
