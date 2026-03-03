// ===== API Configuration =====
const resolveApiBase = () => {
    // 1. Check for injected meta tag (useful if we want Vercel to inject it)
    const meta = document.querySelector('meta[name="api-base"]');
    const metaContent = meta ? meta.content.trim() : "auto";
    if (metaContent && metaContent.toLowerCase() !== "auto") return metaContent;

    // 2. Check the current browser URL
    const { protocol, hostname, port } = window.location;

    // If we are running locally (Live Server or file://)
    if (hostname === "127.0.0.1" || hostname === "localhost" || protocol === "file:") {
        // If Nginx is proxying on 8080
        if (port === "8080") return "/api";
        // Default local backend port
        return "http://127.0.0.1:3000";
    }

    // 3. ✨ SERVERLESS PRODUCTION FALLBACK ✨
    // Replace this string with your actual Render.com Web Service URL once you deploy it!
    // Example: "https://cara-backend-xyz123.onrender.com"
    return "https://YOUR_RENDER_BACKEND_URL.onrender.com";
};

const API_BASE = resolveApiBase().replace(/\/$/, "");

// ===== Performance Stats =====
const statSource = document.getElementById("stat-source");
const statTime = document.getElementById("stat-time");
const statCount = document.getElementById("stat-count");
const apiProductsGrid = document.getElementById("api-products");
const loadMoreBtn = document.getElementById("load-more");

let page = 1;
const limit = 8;
let totalLoaded = 0;

function updateStats(source, timeMs) {
    if (!statSource) return;
    const isCached = source === "redis";
    statSource.textContent = isCached ? "Redis ⚡" : "Fresh 🐢";
    statSource.className = isCached ? "cached" : "fresh";
    if (statTime) statTime.textContent = `${timeMs.toFixed(0)}ms`;
    if (statCount) statCount.textContent = String(totalLoaded);
}

// ===== Fetch Image with Cache Badge =====
async function fetchImageWithCacheBadge(imageUrl) {
    if (!imageUrl.includes("/cdn/")) {
        // If it's a local image (like seed data), just return it normally
        return {
            url: imageUrl,
            cacheStatus: null
        };
    }

    try {
        const response = await fetch(imageUrl);
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const cacheStatus = response.headers.get("X-Cache-Status");
        return {
            url: objectUrl,
            cacheStatus: cacheStatus
        };
    } catch (error) {
        console.error("Error fetching image:", error);
        return { url: imageUrl, cacheStatus: null };
    }
}

// ===== Create Product Card =====
async function createProductCard(item) {
    const pro = document.createElement("div");
    pro.className = "pro";
    pro.onclick = () => {
        window.location.href = `sproduct.html?id=${item.id}`;
    };

    const stars = '<i class="fas fa-star"></i>'.repeat(item.rating || 5);

    const { url, cacheStatus } = await fetchImageWithCacheBadge(item.image);

    let badgeHtml = '';
    if (cacheStatus) {
        const statusClass = cacheStatus.toLowerCase() === 'hit' ? 'hit' : 'miss';
        badgeHtml = `<div class="cache-badge ${statusClass}">${cacheStatus}</div>`;
    }

    pro.innerHTML = `
        <div class="img-container">
            ${badgeHtml}
            <img src="${url}" alt="${item.title}" loading="lazy">
        </div>
        <div class="des">
            <span>${item.brand || "CaRa"}</span>
            <h5>${item.title}</h5>
            <div class="star">${stars}</div>
            <h4>$${item.price.toFixed(2)}</h4>
        </div>
        <a href="#" onclick="event.stopPropagation(); addToCart('${item.id}');"><i class="fal fa-shopping-cart cart"></i></a>
    `;
    return pro;
}

// ===== Load Products from API =====
async function loadProducts() {
    if (!apiProductsGrid) return;

    const startTime = performance.now();
    try {
        const res = await fetch(`${API_BASE}/feed?page=${page}&limit=${limit}`);
        const data = await res.json();
        const endTime = performance.now();

        // Resolve all card promises concurrently for speed
        const cardPromises = data.items.map(item => createProductCard(item));
        const cards = await Promise.all(cardPromises);

        cards.forEach(card => {
            apiProductsGrid.appendChild(card);
        });

        totalLoaded += data.items.length;
        updateStats(data.source, endTime - startTime);

        if (totalLoaded >= data.total && loadMoreBtn) {
            loadMoreBtn.disabled = true;
            loadMoreBtn.textContent = "All Products Loaded";
            loadMoreBtn.style.opacity = "0.5";
            loadMoreBtn.style.cursor = "not-allowed";
        }
    } catch (err) {
        console.error("Failed to load products:", err);
    }
}

// Load More button
if (loadMoreBtn) {
    loadMoreBtn.addEventListener("click", () => {
        page++;
        loadProducts();
    });
}

// Initial load
if (apiProductsGrid) {
    loadProducts();
}

// ===== Universal Perf-Bar Ping =====
// On pages without a product grid or cart, fire a lightweight ping
// so the performance bar still shows Redis/CDN stats.
if (!apiProductsGrid && !document.getElementById("cart-body")) {
    (async () => {
        const startTime = performance.now();
        try {
            const res = await fetch(`${API_BASE}/feed?page=1&limit=1`);
            const data = await res.json();
            const endTime = performance.now();
            totalLoaded = data.total || 0;
            updateStats(data.source, endTime - startTime);
        } catch (err) {
            console.error("Perf-bar ping failed:", err);
        }
    })();
}

// ===== Cart System =====
function getCart() {
    return JSON.parse(localStorage.getItem("cara_cart") || "[]");
}

function saveCart(cart) {
    localStorage.setItem("cara_cart", JSON.stringify(cart));
}

function addToCart(productId) {
    const cart = getCart();
    const existing = cart.find(c => c.id === productId);
    if (existing) {
        existing.qty += 1;
    } else {
        cart.push({ id: productId, qty: 1 });
    }
    saveCart(cart);
    alert("Added to cart!");
}

// ===== Render Cart Page =====
async function renderCart() {
    const cartBody = document.getElementById("cart-body");
    if (!cartBody) return;

    const cart = getCart();
    if (cart.length === 0) {
        cartBody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:40px;">Your cart is empty</td></tr>';
        return;
    }

    let subtotal = 0;
    cartBody.innerHTML = "";

    for (const item of cart) {
        try {
            const res = await fetch(`${API_BASE}/media/${item.id}`);
            const product = await res.json();

            const itemTotal = product.price * item.qty;
            subtotal += itemTotal;

            const { url: imgUrl, cacheStatus } = await fetchImageWithCacheBadge(product.image);

            let badgeHtml = '';
            if (cacheStatus) {
                const statusClass = cacheStatus.toLowerCase() === 'hit' ? 'hit' : 'miss';
                badgeHtml = `<div class="cache-badge ${statusClass}">${cacheStatus}</div>`;
            }

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td class="remove-btn" onclick="removeFromCart('${item.id}')"><i class="far fa-times-circle"></i></td>
                <td>
                    <div class="img-container" style="display:inline-block;">
                        ${badgeHtml}
                        <img src="${imgUrl}" alt="${product.title}">
                    </div>
                </td>
                <td>${product.title}</td>
                <td>$${product.price.toFixed(2)}</td>
                <td><input type="number" value="${item.qty}" min="1" onchange="updateCartQty('${item.id}', this.value)"></td>
                <td>$${itemTotal.toFixed(2)}</td>
            `;
            cartBody.appendChild(tr);
        } catch (err) {
            console.error("Error loading cart item:", err);
        }
    }

    const cartSubtotal = document.getElementById("cart-subtotal");
    const cartTotal = document.getElementById("cart-total");
    if (cartSubtotal) cartSubtotal.textContent = `$${subtotal.toFixed(2)}`;
    if (cartTotal) cartTotal.textContent = `$${subtotal.toFixed(2)}`;
}

function removeFromCart(id) {
    let cart = getCart();
    cart = cart.filter(c => c.id !== id);
    saveCart(cart);
    renderCart();
}

function updateCartQty(id, newQty) {
    const cart = getCart();
    const item = cart.find(c => c.id === id);
    if (item) {
        item.qty = Math.max(1, parseInt(newQty) || 1);
        saveCart(cart);
        renderCart();
    }
}

// Auto-render cart if on cart page + ping for perf bar
if (document.getElementById("cart-body")) {
    renderCart();
    // Fire a lightweight ping so the perf bar shows Redis stats
    (async () => {
        const startTime = performance.now();
        try {
            const res = await fetch(`${API_BASE}/feed?page=1&limit=1`);
            const data = await res.json();
            const endTime = performance.now();
            totalLoaded = data.total || 0;
            updateStats(data.source, endTime - startTime);
        } catch (err) {
            console.error("Cart perf-bar ping failed:", err);
        }
    })();
}

// ===== Mobile Navigation =====
const bar = document.getElementById("bar");
const close = document.getElementById("close");
const nav = document.getElementById("navbar");

if (bar) {
    bar.addEventListener("click", () => {
        nav.classList.add("active");
    });
}

if (close) {
    close.addEventListener("click", () => {
        nav.classList.remove("active");
    });
}
