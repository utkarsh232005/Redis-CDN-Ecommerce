// ===== API Configuration =====
const resolveApiBase = () => {
    // 1. Check for injected meta tag (useful if we want Vercel to inject it)
    const meta = document.querySelector('meta[name="api-base"]');
    const metaContent = meta ? meta.content.trim() : "auto";
    if (metaContent && metaContent.toLowerCase() !== "auto") return metaContent;

    // 2. Check the current browser URL
    const { protocol, hostname, port } = window.location;

    if (hostname === "127.0.0.1" || hostname === "localhost" || protocol === "file:") {
        // We are using Nginx to proxy everything on the same port, so we can just use relative paths
        return "";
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

function addToCart(productId, qty = 1) {
    qty = Math.max(1, parseInt(qty) || 1);
    const cart = getCart();
    const existing = cart.find(c => c.id === productId);
    if (existing) {
        existing.qty += qty;
    } else {
        cart.push({ id: productId, qty: qty });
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

// ===== Auth Logic =====
const token = localStorage.getItem("token");
const username = localStorage.getItem("username");

function updateNavAuth() {
    const authLink = document.getElementById("nav-auth-link");
    const navbar = document.getElementById("navbar");
    
    // Check if we already injected the orders link to prevent duplicates
    let ordersLi = document.getElementById("nav-orders-li");

    if (authLink) {
        if (token) {
            authLink.textContent = "Logout (" + username + ")";
            authLink.href = "#";
            authLink.onclick = (e) => {
                e.preventDefault();
                logout();
            };

            // Inject Orders link if it doesn't exist
            if (navbar && !ordersLi) {
                ordersLi = document.createElement("li");
                ordersLi.id = "nav-orders-li";
                const isOrdersActive = window.location.pathname.includes("orders.html") ? 'class="active"' : '';
                ordersLi.innerHTML = `<a href="orders.html" ${isOrdersActive}>Orders</a>`;
                // Insert it before the login link
                const authLi = authLink.parentElement;
                navbar.insertBefore(ordersLi, authLi);
            }
        } else {
            authLink.textContent = "Login";
            authLink.href = "auth.html";
            authLink.onclick = null;

            // Remove Orders link if it exists
            if (ordersLi) {
                ordersLi.remove();
            }
        }
    }
}

async function logout() {
    if (token) {
        try {
            await fetch(`${API_BASE}/api/auth/logout`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
        } catch (err) {
            console.error("Logout failed:", err);
        }
    }
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    window.location.href = "index.html";
}

document.addEventListener("DOMContentLoaded", () => {
    updateNavAuth();

    const loginForm = document.getElementById("login-form");
    if (loginForm) {
        loginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const user = document.getElementById("login-username").value;
            const pass = document.getElementById("login-password").value;
            const msg = document.getElementById("login-msg");
            
            try {
                const res = await fetch(`${API_BASE}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: user, password: pass })
                });
                
                if (res.ok) {
                    const data = await res.json();
                    localStorage.setItem("token", data.token);
                    localStorage.setItem("username", data.username);
                    window.location.href = "index.html";
                } else {
                    msg.textContent = await res.text();
                    msg.className = "auth-msg error-msg";
                }
            } catch (err) {
                msg.textContent = "Network error";
                msg.className = "auth-msg error-msg";
            }
        });
    }

    const regForm = document.getElementById("register-form");
    if (regForm) {
        regForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const user = document.getElementById("reg-username").value;
            const pass = document.getElementById("reg-password").value;
            const msg = document.getElementById("reg-msg");
            
            try {
                const res = await fetch(`${API_BASE}/api/auth/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: user, password: pass, role: 'ROLE_USER' })
                });
                
                if (res.ok) {
                    msg.textContent = "Registration successful! Please login.";
                    msg.className = "auth-msg success-msg";
                    regForm.reset();
                } else {
                    msg.textContent = await res.text();
                    msg.className = "auth-msg error-msg";
                }
            } catch (err) {
                msg.textContent = "Network error";
                msg.className = "auth-msg error-msg";
            }
        });
    }

    // ===== Single Product Page Initialization =====
    const proDetailsSection = document.getElementById("prodetails");
    if (proDetailsSection) {
        const urlParams = new URLSearchParams(window.location.search);
        const productId = urlParams.get('id');
        if (productId) {
            (async () => {
                const startTime = performance.now();
                try {
                    const res = await fetch(`${API_BASE}/media/${productId}`);
                    if (!res.ok) throw new Error("Failed to fetch product details");
                    const product = await res.json();
                    const endTime = performance.now();

                    // Update stats for perf bar
                    updateStats("database", endTime - startTime);

                    // Update main image and thumbnails
                    const mainImg = document.getElementById("MainImg");
                    const { url: imgUrl } = await fetchImageWithCacheBadge(product.image);
                    if (mainImg) mainImg.src = imgUrl;

                    const smallImgs = document.getElementsByClassName("small-img");
                    if (smallImgs.length > 0) {
                        smallImgs[0].src = imgUrl;
                    }

                    // Update text elements
                    const titleEl = document.getElementById("product-title");
                    if (titleEl) titleEl.textContent = product.title;

                    const priceEl = document.getElementById("product-price");
                    if (priceEl) priceEl.textContent = `$${product.price.toFixed(2)}`;

                    // Hook up Add to Cart button
                    const addToCartBtn = document.getElementById("add-to-cart-btn");
                    if (addToCartBtn) {
                        addToCartBtn.onclick = () => {
                            const qtyInput = document.getElementById("product-qty");
                            const qty = qtyInput ? parseInt(qtyInput.value) || 1 : 1;
                            addToCart(productId, qty);
                        };
                    }

                    // Populate Related Products dynamically
                    const relatedContainer = document.getElementById("related-products");
                    if (relatedContainer) {
                        relatedContainer.innerHTML = "";
                        try {
                            const relRes = await fetch(`${API_BASE}/feed?page=1&limit=4`);
                            const relData = await relRes.json();
                            const cards = await Promise.all(relData.items.map(item => createProductCard(item)));
                            cards.forEach(card => relatedContainer.appendChild(card));
                        } catch (e) {
                            console.error("Failed to load related products:", e);
                        }
                    }
                } catch (err) {
                    console.error("Error loading product details:", err);
                }
            })();
        }
    }

    // Call Orders Initialization
    initOrdersPage();
});

// ===== Checkout Logic =====
function openCheckout() {
    const cart = getCart();
    if (cart.length === 0) {
        alert("Your cart is empty!");
        return;
    }
    if (!token) {
        alert("Please login to proceed to checkout!");
        window.location.href = "auth.html";
        return;
    }
    const modal = document.getElementById("checkout-modal");
    if (modal) modal.style.display = "block";
}

function closeCheckout() {
    const modal = document.getElementById("checkout-modal");
    if (modal) modal.style.display = "none";
}

async function processCheckout(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const msg = document.getElementById("checkout-msg");
    btn.disabled = true;
    btn.textContent = "Processing...";
    
    const cart = getCart();
    const orderItems = cart.map(item => ({
        productId: item.id,
        quantity: item.qty,
        price: 0 // In real app, the backend verifies prices. For this mock, we just send structure.
    }));
    
    const totalRaw = document.getElementById("cart-total").textContent.replace('$','');
    const totalAmount = parseFloat(totalRaw) || 0;

    const orderPayload = {
        customerUsername: username,
        totalAmount: totalAmount,
        items: orderItems
    };

    try {
        const res = await fetch(`${API_BASE}/api/orders`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(orderPayload)
        });
        
        if (res.ok) {
            msg.innerHTML = "<span class='success-msg'>Payment successful! Order placed.</span>";
            saveCart([]);
            renderCart();
            setTimeout(() => {
                closeCheckout();
                window.location.href = "index.html";
            }, 2000);
        } else {
            msg.innerHTML = "<span class='error-msg'>Checkout failed: " + await res.text() + "</span>";
            btn.disabled = false;
            btn.textContent = "Pay Now";
        }
    } catch (err) {
        msg.innerHTML = "<span class='error-msg'>Network error during checkout.</span>";
        btn.disabled = false;
        btn.textContent = "Pay Now";
    }
}

// ===== Orders Page Logic =====
async function initOrdersPage() {
    const ordersBody = document.getElementById("orders-body");
    if (!ordersBody) return;

    if (!token) {
        alert("Please login to view your orders!");
        window.location.href = "auth.html";
        return;
    }

    ordersBody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:40px;"><i class="fas fa-spinner fa-spin"></i> Loading your orders...</td></tr>';

    const startTime = performance.now();
    try {
        const res = await fetch(`${API_BASE}/api/orders/customer/${username}`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (!res.ok) throw new Error("Failed to load orders");
        const orders = await res.json();
        const endTime = performance.now();
        updateStats("database", endTime - startTime);

        if (orders.length === 0) {
            ordersBody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:40px;">No orders found. Start shopping!</td></tr>';
            return;
        }

        ordersBody.innerHTML = "";
        for (const order of orders) {
            const tr = document.createElement("tr");

            // Retrieve titles for the items ordered
            const itemTitles = [];
            for (const item of order.items) {
                try {
                    const pRes = await fetch(`${API_BASE}/media/${item.productId}`);
                    if (pRes.ok) {
                        const p = await pRes.json();
                        itemTitles.push(`${p.title} (x${item.quantity})`);
                    } else {
                        itemTitles.push(`Product #${item.productId} (x${item.quantity})`);
                    }
                } catch (e) {
                    itemTitles.push(`Product #${item.productId} (x${item.quantity})`);
                }
            }

            tr.innerHTML = `
                <td>#${order.id}</td>
                <td>${itemTitles.join("<br>")}</td>
                <td>$${order.totalAmount.toFixed(2)}</td>
                <td><span class="status-badge ${order.status.toLowerCase()}">${order.status}</span></td>
            `;
            ordersBody.appendChild(tr);
        }
    } catch (err) {
        console.error("Error fetching orders:", err);
        ordersBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:red;padding:40px;">Error loading orders. Please try again.</td></tr>';
    }
}
