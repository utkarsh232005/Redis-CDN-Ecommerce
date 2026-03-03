# High-Performance Media Delivery Demo

This project simulates a media-heavy feed with Redis caching and CDN delivery.

## What it includes
- Redis cache for `/feed` and `/media/:id` responses
- Uploads stored in S3-compatible storage (MinIO in dev)
- CDN-style delivery via Nginx reverse proxy (`/cdn`)
- Simple frontend to exercise the APIs

## Quick start (Docker)
1. `docker compose up --build`
2. Open http://localhost:8080
3. Use the upload form to add media

## API
- `GET /api/feed?page=1&limit=10`
- `GET /api/media/:id`
- `POST /api/upload` (multipart `file` + optional `title`)

## Env
Copy [backend/.env.example](backend/.env.example) to `backend/.env` if you want to run the backend outside Docker.

## Detailed Docs (Hinglish)
Read full A-Z project documentation here: [PROJECT_DOCUMENTATION_HINGLISH.md](PROJECT_DOCUMENTATION_HINGLISH.md)
