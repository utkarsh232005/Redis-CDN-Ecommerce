import express from "express";
import multer from "multer";
import dotenv from "dotenv";
import Redis from "ioredis";
import { nanoid } from "nanoid";
import mime from "mime-types";
import { S3Client, PutObjectCommand, HeadBucketCommand, CreateBucketCommand } from "@aws-sdk/client-s3";

dotenv.config();

const app = express();
app.use((req, res, next) => {
    // Allows requests from anywhere (Vercel frontend)
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");
    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }
    next();
});
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage() });

const {
    PORT = 3000,
    REDIS_URL = "redis://localhost:6379",
    S3_ENDPOINT = "http://localhost:9000",
    S3_REGION = "us-east-1",
    S3_ACCESS_KEY_ID = "minioadmin",
    S3_SECRET_ACCESS_KEY = "minioadmin",
    S3_BUCKET = "media",
    CDN_BASE_URL = "http://localhost:8080/cdn",
    FEED_CACHE_TTL = 30,
    MEDIA_CACHE_TTL = 60,
    SEED_COUNT = 50,
    USE_PICSUM_SEED = "true"
} = process.env;

const redis = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 3,
    // Add tls for Upstash serverless compatibility if it's a rediss:// URL
    tls: REDIS_URL.startsWith("rediss://") ? {} : undefined,
    retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    }
});

let isRedisConnected = false;

redis.on("connect", () => {
    console.log("Redis connected successfully.");
    isRedisConnected = true;
});

redis.on("error", (error) => {
    console.error("Redis connection error:", error);
    isRedisConnected = false;
});

redis.on("end", () => {
    console.log("Redis connection ended.");
    isRedisConnected = false;
});

const s3 = new S3Client({
    region: S3_REGION,
    endpoint: S3_ENDPOINT,
    credentials: {
        accessKeyId: S3_ACCESS_KEY_ID,
        secretAccessKey: S3_SECRET_ACCESS_KEY
    },
    // Cloudflare R2 works best without forcePathStyle
    forcePathStyle: S3_REGION !== "auto"
});

const mediaStore = new Map();
const mediaList = [];

// For Cloudflare public buckets, the CDN base URL directly serves the key
const buildCdnUrl = (key) => {
    const baseUrl = CDN_BASE_URL.replace(/\/$/, "");
    // If it's a local docker setup it usually includes the bucket in the proxy path, 
    // but Cloudflare custom domains map directly to the root
    if (baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")) {
        return `${baseUrl}/${S3_BUCKET}/${key}`;
    }
    return `${baseUrl}/${key}`;
};

const ensureBucket = async () => {
    try {
        await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    } catch (error) {
        if (error?.name !== "NotFound" && error?.$metadata?.httpStatusCode !== 404) {
            throw error;
        }
        await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    }
};

const seedMedia = () => {
    const count = Number(SEED_COUNT) || 60;
    if (!count) return;

    const brands = ["adidas", "Nike", "H&M", "Zara", "Puma", "Levi's", "Gap", "CaRa"];
    const categories = ["T-Shirts", "Jeans", "Dresses", "Jackets", "Shoes", "Accessories", "Hoodies", "Shorts"];
    const adjectives = ["Classic", "Premium", "Modern", "Vintage", "Casual", "Sporty", "Elegant", "Urban"];

    // Product images from the local img/products folder
    const productImages = [
        "img/products/f1.jpg", "img/products/f2.jpg", "img/products/f3.jpg", "img/products/f4.jpg",
        "img/products/f5.jpg", "img/products/f6.jpg", "img/products/f7.jpg", "img/products/f8.jpg",
        "img/products/n1.jpg", "img/products/n2.jpg", "img/products/n3.jpg", "img/products/n4.jpg",
        "img/products/n5.jpg", "img/products/n6.jpg", "img/products/n7.jpg", "img/products/n8.jpg"
    ];

    for (let i = 0; i < count; i += 1) {
        const id = nanoid(10);
        const brand = brands[i % brands.length];
        const category = categories[i % categories.length];
        const adj = adjectives[i % adjectives.length];
        const title = `${adj} ${category}`;
        const price = parseFloat((19.99 + (i * 7.5 % 180)).toFixed(2));
        const rating = 3 + (i % 3); // 3-5 stars
        const image = productImages[i % productImages.length];

        const item = {
            id,
            title,
            brand,
            category,
            price,
            rating,
            image,
            description: `${adj} ${category} by ${brand}. Premium quality material with modern design. Perfect for any occasion.`,
            uploadedAt: new Date(Date.now() - i * 3600000).toISOString(),
            source: "seed"
        };

        mediaStore.set(id, item);
        mediaList.push(item);
    }
};

seedMedia();
ensureBucket().catch((error) => {
    console.error("Failed to ensure bucket", error);
});

const paginate = (items, page, limit) => {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const start = (safePage - 1) * safeLimit;
    return {
        page: safePage,
        limit: safeLimit,
        total: items.length,
        items: items.slice(start, start + safeLimit)
    };
};

app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});

app.get("/feed", async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 10);
    const cacheKey = `feed:${page}:${limit}`;

    if (isRedisConnected) {
        try {
            const cached = await redis.get(cacheKey);
            if (cached) {
                return res.json({ source: "redis", ...JSON.parse(cached) });
            }
        } catch (err) {
            console.error("Redis GET Error for feed:", err);
        }
    }

    const payload = paginate(mediaList, page, limit);

    if (isRedisConnected) {
        try {
            await redis.set(cacheKey, JSON.stringify(payload), "EX", Number(FEED_CACHE_TTL));
        } catch (err) {
            console.error("Redis SET Error for feed:", err);
        }
    }

    return res.json({ source: "fresh", ...payload });
});

app.get("/media/:id", async (req, res) => {
    const { id } = req.params;
    const cacheKey = `media:${id}`;

    if (isRedisConnected) {
        try {
            const cached = await redis.get(cacheKey);
            if (cached) {
                return res.json({ source: "redis", ...JSON.parse(cached) });
            }
        } catch (err) {
            console.error("Redis GET Error for media:", err);
        }
    }

    const item = mediaStore.get(id);
    if (!item) {
        return res.status(404).json({ error: "not_found" });
    }

    if (isRedisConnected) {
        try {
            await redis.set(cacheKey, JSON.stringify(item), "EX", Number(MEDIA_CACHE_TTL));
        } catch (err) {
            console.error("Redis SET Error for media:", err);
        }
    }

    return res.json({ source: "fresh", ...item });
});

app.post("/upload", upload.single("file"), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: "missing_file" });
    }

    const id = nanoid(10);
    const ext = mime.extension(req.file.mimetype) || "bin";
    const key = `uploads/${id}.${ext}`;

    const command = new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype
    });

    try {
        await s3.send(command);
    } catch (error) {
        if (error?.name === "NoSuchBucket" || error?.$metadata?.httpStatusCode === 404) {
            await ensureBucket();
            await s3.send(command);
        } else {
            throw error;
        }
    }

    const item = {
        id,
        title: req.body.title || req.file.originalname,
        url: buildCdnUrl(key),
        uploadedAt: new Date().toISOString(),
        source: "cdn"
    };

    mediaStore.set(id, item);
    mediaList.unshift(item);

    if (isRedisConnected) {
        try {
            const feedKeys = await redis.keys("feed:*");
            if (feedKeys.length) {
                await redis.del(feedKeys);
            }
        } catch (err) {
            console.error("Redis DEL Error for feed invalidation:", err);
        }
    }

    return res.status(201).json(item);
});

app.listen(PORT, () => {
    console.log(`Backend listening on ${PORT}`);
});
