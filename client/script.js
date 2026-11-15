// =============================================
// script.js — Nairobi Auction Frontend Logic
// Now powered by the Express/MongoDB backend API!
//
// 📚 KEY CONCEPT: This file used to store everything in localStorage
// (browser memory). Now it talks to the real server using api.js.
// The pattern: call NairobiAPI.apiSomething() → server processes →
// server responds with data → we render it on screen.
// =============================================

// ---- Element References ----
const furnitureForm = document.getElementById('furniture-form');
const listingsContainer = document.getElementById('listings-container');
const submitBtn = document.getElementById('submit-btn');
const bidModal = document.getElementById('bid-modal');
const modalBidAmount = document.getElementById('modal-bid-amount');
const modalItemName = document.getElementById('modal-item-name');
const confirmBidBtn = document.getElementById('confirm-bid-btn');
const cancelBidBtn = document.getElementById('cancel-bid-btn');
const imageInput = document.getElementById('itemImage');
const previewContainer = document.getElementById('image-preview-container');
const previewImg = document.getElementById('preview-img');
const toastContainer = document.getElementById('toast-container');
const noResultsMsg = document.getElementById('no-results');
const sortPriceSelect = document.getElementById('sortPrice');
const filterConditionSelect = document.getElementById('filterCondition');
const themeToggle = document.getElementById('theme-toggle');

// ---- State Variables ----
let editingItemId = null;      // Tracks which item we're editing (null = creating new)
let pendingBidItem = null;     // The item being bid on (set when modal opens)
let pendingBidAmount = 0;      // The amount to bid
window.currentItems = [];      // Items currently loaded from API
window.currentCategory = 'all'; // Active category filter
let currentPage = 1;           // Pagination: current page
let totalPages = 1;            // Pagination: total pages from API
let isSearchActive = false;    // Whether a server-side search is active
let searchDebounceTimer = null; // Timer for debounced search

// 📚 CONCEPT: We keep items in memory (window.currentItems) after
// fetching from the API. This avoids re-fetching for every filter/sort.
// But we always fetch fresh data when the page loads or after changes.

const AUCTION_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours
const API = window.NairobiAPI; // Shorthand for our API helper

// =============================================
// STARTUP — Runs when page loads
// =============================================
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    updateAuthUI();

    // 📚 CONCEPT: URLSearchParams lets you read query strings
    // e.g., details.html?id=abc123 → urlParams.get('id') === 'abc123'
    const urlParams = new URLSearchParams(window.location.search);
    const detailId = urlParams.get('id');

    if (detailId) {
        // We're on the details page
        loadDetailItem(detailId);
    } else if (document.getElementById('profile-content')) {
        // We're on the profile page
        const profileUserId = urlParams.get('id');
        loadProfile(profileUserId);
    } else if (document.getElementById('dash-login')) {
        // We're on the dashboard page
        loadDashboard();
    } else {
        // We're on the main page — load items from API
        loadItems();
        setupImagePreview();
        setupSearch();
        setupLoadMore();
    }
});

// =============================================
// THEME TOGGLE (Dark/Light Mode)
// =============================================
function initTheme() {
    const savedTheme = localStorage.getItem('nairobi_theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
        document.body.classList.add('dark-mode');
        if (themeToggle) themeToggle.innerText = '☀️';
    }

    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            document.body.classList.toggle('dark-mode');
            const isDark = document.body.classList.contains('dark-mode');
            themeToggle.innerText = isDark ? '☀️' : '🌙';
            localStorage.setItem('nairobi_theme', isDark ? 'dark' : 'light');
        });
    }
}

// =============================================
// TOAST NOTIFICATIONS
// =============================================
function showToast(message, type = 'success') {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <span>${type === 'success' ? '✅' : '⚠️'}</span>
        <span>${message}</span>
    `;

    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.5s ease forwards';
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}

// =============================================
// COUNTDOWN TIMER SYSTEM
// =============================================
function getTimeRemaining(expiresAt) {
    // 📚 CONCEPT: expiresAt can be a Date string from MongoDB or a timestamp.
    // new Date() handles both formats. Date.now() gives current time in ms.
    const expiresMs = new Date(expiresAt).getTime();
    const diff = expiresMs - Date.now();
    if (diff <= 0) return { hours: 0, minutes: 0, seconds: 0, expired: true, totalMs: 0 };

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    return { hours, minutes, seconds, expired: false, totalMs: diff };
}

function formatCountdown(tr) {
    if (tr.expired) return 'Auction Ended';
    const h = String(tr.hours).padStart(2, '0');
    const m = String(tr.minutes).padStart(2, '0');
    const s = String(tr.seconds).padStart(2, '0');
    return `${h}h ${m}m ${s}s`;
}

function updateAllCountdowns() {
    document.querySelectorAll('.countdown[data-expires]').forEach(el => {
        const expiresAt = el.dataset.expires;
        const tr = getTimeRemaining(expiresAt);
        el.textContent = (tr.expired ? '🔴 ' : '⏱ ') + formatCountdown(tr);
        el.classList.toggle('expired', tr.expired);
        el.classList.toggle('urgent', !tr.expired && tr.totalMs < 2 * 60 * 60 * 1000);
    });
}

// Update countdowns every second
setInterval(updateAllCountdowns, 1000);

// =============================================
// LOAD ITEMS FROM API
// =============================================
// 📚 CONCEPT: async/await
// - "async" before a function means it can use "await" inside
// - "await" pauses execution until the server responds
// - This prevents trying to render items before they're loaded
// Without async/await, you'd need callbacks or .then() chains
async function loadItems(append = false) {
    try {
        const params = { page: currentPage, limit: 12 };

        // If search is active, include query
        const searchQuery = document.getElementById('searchInput')?.value.trim() || '';
        if (searchQuery.length >= 2) {
            params.search = searchQuery;
            isSearchActive = true;
        } else {
            isSearchActive = false;
        }

        const data = await API.apiGetItems(params);

        if (data && data.items) {
            if (append) {
                window.currentItems = [...window.currentItems, ...data.items];
            } else {
                window.currentItems = data.items;
            }
            totalPages = data.totalPages || 1;
        } else {
            if (!append) window.currentItems = [];
            totalPages = 1;
        }
    } catch (err) {
        console.error('Failed to load items:', err);
        if (!append) window.currentItems = [];
    }

    filterItems();
    updateLoadMoreButton();
}

// =============================================
// FAVORITES SYSTEM
// =============================================
// 📚 CONCEPT: Hybrid approach — logged-in users use server-side favorites,
// guests use localStorage. This is a common pattern in real apps!

function getFavorites() {
    return JSON.parse(localStorage.getItem('nairobi_favorites')) || [];
}

function isFavorite(id) {
    const idStr = String(id);
    if (API.isLoggedIn()) {
        // Check against user's server-side favorites (loaded on login)
        const user = API.getCurrentUser();
        return (user.favorites || []).map(f => String(f)).includes(idStr);
    }
    return getFavorites().includes(idStr);
}

async function toggleFavorite(id) {
    const idStr = String(id);

    if (API.isLoggedIn()) {
        // 📚 CONCEPT: When logged in, we call the API to toggle favorite
        // The server adds/removes it from the user's favorites array in MongoDB
        try {
            const result = await API.apiToggleFavorite(idStr);
            if (result) {
                // Update local user data so isFavorite() works immediately
                const user = API.getCurrentUser();
                if (result.favorited) {
                    user.favorites = user.favorites || [];
                    user.favorites.push(idStr);
                    showToast('Saved to favorites! ❤️', 'success');
                } else {
                    user.favorites = (user.favorites || []).filter(f => String(f) !== idStr);
                    showToast('Removed from saved items', 'success');
                }
                API.setCurrentUser ? null : localStorage.setItem('nairobi_user', JSON.stringify(user));
            }
        } catch (err) {
            showToast('Failed to update favorite', 'error');
        }
    } else {
        // Guest mode — use localStorage
        let favs = getFavorites();
        if (favs.includes(idStr)) {
            favs = favs.filter(f => f !== idStr);
            showToast('Removed from saved items', 'success');
        } else {
            favs.push(idStr);
            showToast('Saved to favorites! ❤️', 'success');
        }
        localStorage.setItem('nairobi_favorites', JSON.stringify(favs));
    }

    // Update heart button visually without full re-render
    const btn = document.querySelector(`.fav-btn[data-fav-id="${idStr}"]`);
    if (btn) {
        const nowFav = isFavorite(idStr);
        btn.classList.toggle('active', nowFav);
        btn.innerText = nowFav ? '❤️' : '🤍';
        btn.classList.add('bounce');
        setTimeout(() => btn.classList.remove('bounce'), 400);
    }
}
window.toggleFavorite = toggleFavorite;

// =============================================
// IMAGE PREVIEW & COMPRESSION
// =============================================
function setupImagePreview() {
    if (imageInput) {
        imageInput.addEventListener('change', function () {
            const file = this.files[0];
            if (file) {
                compressImage(file, (compressedDataUrl) => {
                    previewImg.src = compressedDataUrl;
                    previewContainer.classList.remove('hidden');
                });
            } else {
                previewContainer.classList.add('hidden');
                previewImg.src = '';
            }
        });
    }
}

// 📚 CONCEPT: Canvas-based image compression
// We draw the image onto a hidden <canvas>, then export it as a smaller JPEG.
// This reduces upload size from ~5MB to ~100KB — crucial for base64 encoding!
function compressImage(file, callback) {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = function (event) {
        const img = new Image();
        img.src = event.target.result;
        img.onload = function () {
            const canvas = document.createElement('canvas');
            const maxWidth = 800;
            const scaleSize = maxWidth / img.width;
            const newWidth = img.width > maxWidth ? maxWidth : img.width;
            const newHeight = img.width > maxWidth ? img.height * scaleSize : img.height;

            canvas.width = newWidth;
            canvas.height = newHeight;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, newWidth, newHeight);

            // 0.7 = 70% quality (good balance of size vs quality)
            const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
            callback(dataUrl);
        };
    };
}

// =============================================
// FORM SUBMISSION — Create / Update Items via API
// =============================================
// 📚 CONCEPT: The form handler is now async because it talks to the server.
// We check if the user is logged in first (backend requires auth for POST/PUT).
if (furnitureForm) {
    furnitureForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        // 📚 CONCEPT: Protected routes need authentication.
        // Our backend's "protect" middleware checks for a JWT token.
        // If not logged in, we show a friendly message instead of a 401 error.
        if (!API.isLoggedIn()) {
            showToast('Please log in to post items 🔑', 'error');
            openAuthModal();
            return;
        }

        // Collect form data
        const itemData = {
            name: document.getElementById('itemName').value.trim(),
            description: document.getElementById('itemDescription')?.value.trim() || '',
            location: document.getElementById('itemLocation').value.trim(),
            price: parseInt(document.getElementById('itemBid').value, 10) || 0,
            category: document.getElementById('itemCategory').value,
            condition: document.getElementById('itemCondition').value,
            tradeIn: document.getElementById('itemTradeIn').checked,
            image: ''
        };

        // Handle image
        const imageFile = document.getElementById('itemImage').files[0];

        const doSubmit = async (imageDataUrl) => {
            if (imageDataUrl) {
                itemData.image = imageDataUrl;
            }

            try {
                submitBtn.disabled = true;
                submitBtn.textContent = editingItemId ? 'Updating...' : 'Posting...';

                if (editingItemId) {
                    // 📚 CONCEPT: PUT request updates an existing resource
                    // The backend checks that you own this item before allowing the update
                    await API.apiUpdateItem(editingItemId, itemData);
                    showToast('Item updated! 📝', 'success');
                } else {
                    // 📚 CONCEPT: POST request creates a new resource
                    // The backend automatically sets you as the seller via req.user
                    await API.apiCreateItem(itemData);
                    showToast('Item listed successfully! 🚀', 'success');
                }

                // Reset form and reload items
                furnitureForm.reset();
                resetPreview();
                editingItemId = null;
                submitBtn.innerText = 'Post to Auction';
                submitBtn.style.backgroundColor = '';
                submitBtn.disabled = false;

                await loadItems(); // Refresh from server
            } catch (err) {
                showToast(err.message || 'Failed to save item', 'error');
                submitBtn.disabled = false;
                submitBtn.textContent = editingItemId ? 'Update Listing' : 'Post to Auction';
            }
        };

        if (imageFile) {
            compressImage(imageFile, doSubmit);
        } else if (editingItemId) {
            // Editing without new image — keep old image (send empty, backend keeps existing)
            doSubmit(null);
        } else {
            // New listing without image — use placeholder
            doSubmit('https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=400');
        }
    });
}

function resetPreview() {
    if (previewContainer) previewContainer.classList.add('hidden');
    if (previewImg) previewImg.src = '';
}

// =============================================
// FILTER, SORT & SEARCH — Client-side on loaded data
// =============================================
// 📚 CONCEPT: We fetch ALL items once, then filter/sort in JavaScript.
// For small datasets this is fast. For huge apps, you'd send filter
// params to the server and let MongoDB do the filtering.
function filterItems() {
    let items = [...window.currentItems]; // Copy to avoid mutating original

    // 1. Search by name or location
    const query = document.getElementById('searchInput')?.value.toLowerCase() || '';
    if (query) {
        items = items.filter(item => {
            const name = (item.name || '').toLowerCase();
            const location = (item.location || '').toLowerCase();
            return name.includes(query) || location.includes(query);
        });
    }

    // 2. Filter by Condition
    const conditionFilter = document.getElementById('filterCondition')?.value || 'all';
    if (conditionFilter !== 'all') {
        items = items.filter(item => item.condition === conditionFilter);
    }

    // 3. Sort
    const sortMode = document.getElementById('sortPrice')?.value || 'newest';
    if (sortMode === 'asc') {
        items.sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (sortMode === 'desc') {
        items.sort((a, b) => (b.price || 0) - (a.price || 0));
    } else {
        // Newest first (by creation date from MongoDB)
        items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    // 4. Category / Favorites filter
    if (window.currentCategory === 'favorites') {
        items = items.filter(item => isFavorite(item._id || item.id));
    } else if (window.currentCategory && window.currentCategory !== 'all') {
        items = items.filter(item => item.category === window.currentCategory);
    }

    renderItems(items);

    // Show/hide empty state
    if (noResultsMsg) {
        noResultsMsg.classList.toggle('hidden', items.length > 0);
    }
}

// =============================================
// RENDER ITEMS — Build the card grid
// =============================================
// 📚 CONCEPT: MongoDB uses _id (with underscore). Our old code used "id".
// We use (item._id || item.id) to handle both formats gracefully.
// The "seller" field is now an object { name, phone, location } thanks to
// Mongoose's .populate() — before it was just a phone string.
function renderItems(itemsToRender) {
    if (!listingsContainer) return;

    // Clear existing cards
    listingsContainer.querySelectorAll('.item').forEach(el => el.remove());

    itemsToRender.forEach((item, index) => {
        const card = document.createElement('div');
        card.classList.add('item', 'card-enter');
        card.style.animationDelay = `${index * 0.08}s`;

        // 📚 CONCEPT: MongoDB uses _id, our old code used id
        const itemId = item._id || item.id;
        card.setAttribute('data-id', String(itemId));

        // Safely extract values
        const safeName = String(item.name || '').replace(/'/g, "\\'");
        const safeLocation = String(item.location || '').replace(/'/g, "\\'");
        const safeId = String(itemId).replace(/'/g, "\\'");

        // 📚 CONCEPT: .populate() transforms seller from an ObjectId to an object
        // So item.seller is now { _id, name, phone, location } instead of just an ID
        const sellerPhone = item.seller?.phone || '254700000000';
        const safePhone = String(sellerPhone).replace(/'/g, "\\'");
        const sellerName = item.seller?.name || 'Seller';
        const sellerId = item.seller?._id || '';

        const tradeInBadge = item.tradeIn ? `<span class="badge">Trade-in Available</span>` : '';
        const favActive = isFavorite(itemId) ? 'active' : '';
        const favEmoji = isFavorite(itemId) ? '❤️' : '🤍';

        // Countdown — expiresAt comes as ISO date string from MongoDB
        const expiresAt = item.expiresAt || new Date(Date.now() + AUCTION_DURATION_MS).toISOString();
        const tr = getTimeRemaining(expiresAt);
        const countdownClass = tr.expired ? 'countdown expired' : (tr.totalMs < 2 * 60 * 60 * 1000 ? 'countdown urgent' : 'countdown');
        const countdownText = (tr.expired ? '🔴 ' : '⏱ ') + formatCountdown(tr);

        // 📚 CONCEPT: We check if the logged-in user owns this item
        // Only owners should see edit/delete buttons
        const currentUser = API.getCurrentUser();
        const isOwner = currentUser && (item.seller?._id === currentUser._id);

        const ownerButtons = isOwner ? `
            <div style="position: absolute; top: 10px; left: 10px; display: flex; gap: 5px; z-index: 5;">
                <button class="delete-btn" onclick="deleteItem('${safeId}')" style="position:static; margin:0;">&times;</button>
                <button class="edit-btn" onclick="editItem('${safeId}')" style="background:#f39c12; width:25px; height:25px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; padding:0;">✎</button>
            </div>
        ` : '';

        card.innerHTML = `
            ${ownerButtons}
            <button class="fav-btn ${favActive}" data-fav-id="${safeId}" onclick="toggleFavorite('${safeId}')">${favEmoji}</button>
            ${tradeInBadge}
            <div class="${countdownClass}" data-expires="${expiresAt}">${countdownText}</div>
            <div class="image-container">
                <a href="details.html?id=${safeId}">
                    <img src="${item.image || ''}" alt="${safeName}">
                </a>
            </div>
            <div class="item-details">
                <a href="details.html?id=${safeId}" style="text-decoration:none; color:inherit;">
                    <h2>${safeName}</h2>
                </a>
                <p class="condition">Condition: ${item.condition || ''}</p>
                <p class="location">📍 ${safeLocation}</p>
                ${sellerId ? `<p style="font-size:0.85em; margin:2px 0;"><a href="profile.html?id=${sellerId}" style="color:var(--text-muted); text-decoration:none; font-size:0.85em;">by ${sellerName}</a></p>` : ''}
                ${item.description ? `<p class="description-snippet" style="font-size:0.85em; color:var(--text-muted); margin:4px 0 8px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${item.description.substring(0, 100)}${item.description.length > 100 ? '...' : ''}</p>` : ''}
                <p class="price-line">
                    <strong style="cursor:pointer; border-bottom:1px dashed #ccc;" onclick="viewHistory('${safeId}')" title="View Bid History">
                        Current Bid: KES ${parseInt(item.price || 0, 10).toLocaleString()} 🕒
                    </strong>
                </p>
                <div class="button-group">
                    <button class="bid-btn" ${tr.expired ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>Place a Bid</button>
                    <button class="whatsapp-btn" onclick="contactSeller('${safeName}', '${safeLocation}', '${safePhone}', '${item.price}', '${safeId}')">
                        Chat on WhatsApp
                    </button>
                </div>
            </div>
        `;
        listingsContainer.appendChild(card);
    });
}

// =============================================
// DELETE ITEM — via API
// =============================================
async function deleteItem(id) {
    if (!API.isLoggedIn()) {
        showToast('Please log in first', 'error');
        return;
    }

    if (!confirm('Are you sure you want to delete this listing?')) return;

    try {
        await API.apiDeleteItem(id);
        showToast('Item deleted 🗑️', 'success');
        await loadItems(); // Refresh from server
    } catch (err) {
        showToast(err.message || 'Failed to delete item', 'error');
    }
}
window.deleteItem = deleteItem;

// =============================================
// EDIT ITEM — Populate form with existing data
// =============================================
function editItem(id) {
    // Find item in our current loaded items
    const item = window.currentItems.find(i => String(i._id || i.id) === String(id));
    if (!item) return;

    // Populate form fields
    document.getElementById('itemName').value = item.name;
    document.getElementById('itemLocation').value = item.location;

    // 📚 CONCEPT: The seller phone field was for the old system.
    // Now the phone comes from the logged-in user's profile.
    // We still fill it for display but it's not sent to the API.
    const phoneField = document.getElementById('sellerPhone');
    if (phoneField) phoneField.value = item.seller?.phone || '';

    document.getElementById('itemBid').value = item.price;
    document.getElementById('itemCondition').value = item.condition;
    const descField = document.getElementById('itemDescription');
    if (descField) descField.value = item.description || '';
    if (document.getElementById('itemCategory')) {
        document.getElementById('itemCategory').value = item.category;
    }
    document.getElementById('itemTradeIn').checked = item.tradeIn;

    // Show existing image
    if (item.image) {
        previewImg.src = item.image;
        previewContainer.classList.remove('hidden');
    }

    // Switch to edit mode
    editingItemId = item._id || item.id;
    submitBtn.innerText = 'Update Listing';
    submitBtn.style.backgroundColor = '#f39c12';

    furnitureForm.scrollIntoView({ behavior: 'smooth' });
    showToast('Editing mode activated ✏️', 'success');
}
window.editItem = editItem;

// =============================================
// BID HISTORY — Fetch from API
// =============================================
async function viewHistory(id) {
    const modal = document.getElementById('history-modal');
    const list = document.getElementById('history-list');
    const title = document.getElementById('history-item-name');
    if (!modal || !list) return;

    const item = window.currentItems.find(i => String(i._id || i.id) === String(id));
    if (title) title.innerText = item?.name || 'Item';

    list.innerHTML = '<li style="padding:10px; color:#999;">Loading bids...</li>';
    modal.classList.remove('hidden');

    try {
        // 📚 CONCEPT: GET /api/bids/:itemId returns all bids for an item
        // Each bid has { bidder: { name, phone }, amount, createdAt }
        const bids = await API.apiGetBidHistory(id);

        list.innerHTML = '';

        if (!bids || bids.length === 0) {
            list.innerHTML = '<li style="padding:10px; color:#999;">No bids yet. Start the bidding!</li>';
        } else {
            bids.forEach(bid => {
                const date = new Date(bid.createdAt).toLocaleString();
                const bidderName = bid.bidder?.name || 'Anonymous';
                const li = document.createElement('li');
                li.style.padding = '10px';
                li.style.borderBottom = '1px solid #eee';
                li.innerHTML = `
                    <strong>KES ${bid.amount.toLocaleString()}</strong>
                    <span style="font-size:0.85em; color:#888;"> by ${bidderName}</span>
                    <span style="font-size:0.85em; color:#888; float:right;">${date}</span>
                `;
                list.appendChild(li);
            });
        }
    } catch (err) {
        list.innerHTML = '<li style="padding:10px; color:#c0392b;">Failed to load bid history</li>';
    }
}
window.viewHistory = viewHistory;

function closeHistoryModal() {
    document.getElementById('history-modal').classList.add('hidden');
}
window.closeHistoryModal = closeHistoryModal;

// =============================================
// BIDDING LOGIC — via API
// =============================================
// 📚 CONCEPT: Event Delegation
// Instead of attaching onclick to every bid button, we listen on the parent
// container. When any child is clicked, we check if it was a .bid-btn.
// This works even for buttons added dynamically after page load!
if (listingsContainer) {
    listingsContainer.addEventListener('click', function (e) {
        const bidBtn = e.target.closest('.bid-btn');
        if (!bidBtn || bidBtn.disabled) return;

        // Check login
        if (!API.isLoggedIn()) {
            showToast('Please log in to place a bid 🔑', 'error');
            openAuthModal();
            return;
        }

        const card = bidBtn.closest('.item');
        if (!card) return;

        const idStr = card.getAttribute('data-id');
        const priceTag = card.querySelector('.price-line strong');
        const itemName = card.querySelector('h2')?.innerText || 'Item';

        let currentPrice = parseInt((priceTag?.innerText || '').replace(/[^0-9]/g, ''), 10) || 0;

        pendingBidItem = { id: idStr, card, priceTag };
        pendingBidAmount = currentPrice + 500;

        modalItemName.innerText = itemName;
        modalBidAmount.innerText = `KES ${pendingBidAmount.toLocaleString()}`;
        bidModal.classList.remove('hidden');
    });
}

// Confirm Bid — calls the API
if (confirmBidBtn) {
    confirmBidBtn.addEventListener('click', async function () {
        if (!pendingBidItem) return;

        confirmBidBtn.disabled = true;
        confirmBidBtn.textContent = 'Placing bid...';

        try {
            // 📚 CONCEPT: POST /api/bids/:itemId
            // The server validates: is the auction active? Is bid > current price?
            // Are you bidding on your own item? All these checks happen server-side!
            await API.apiPlaceBid(pendingBidItem.id, pendingBidAmount);

            // Update the price tag visually for instant feedback
            if (pendingBidItem.priceTag) {
                pendingBidItem.priceTag.innerText = `Current Bid: KES ${pendingBidAmount.toLocaleString()} 🕒`;
                pendingBidItem.priceTag.style.color = '#27ae60';
                setTimeout(() => pendingBidItem.priceTag.style.color = '', 500);
            }

            showToast(`Bid of KES ${pendingBidAmount.toLocaleString()} placed! 🎉`, 'success');

            // Update our in-memory item price too
            const item = window.currentItems.find(i =>
                String(i._id || i.id) === pendingBidItem.id
            );
            if (item) item.price = pendingBidAmount;

            closeModal();
        } catch (err) {
            showToast(err.message || 'Failed to place bid', 'error');
        } finally {
            confirmBidBtn.disabled = false;
            confirmBidBtn.textContent = 'Confirm Bid';
        }
    });
}

if (cancelBidBtn) {
    cancelBidBtn.addEventListener('click', closeModal);
}

function closeModal() {
    if (bidModal) bidModal.classList.add('hidden');
    pendingBidItem = null;
    pendingBidAmount = 0;
}

// =============================================
// WHATSAPP CONTACT
// =============================================
function contactSeller(itemName, location, phoneNumber, price, id) {
    const targetNumber = phoneNumber || '254700000000';
    const priceText = price ? ` listed for KES ${parseInt(price).toLocaleString()}` : '';
    const refText = id ? ` (Ref: #${id})` : '';

    const message = `Hi! I'm interested in your "${itemName}"${priceText} located in ${location} on Nairobi Auction${refText}. Is it still available?`;
    const encodedMessage = encodeURIComponent(message);
    window.open(`https://wa.me/${targetNumber}?text=${encodedMessage}`, '_blank');
}
window.contactSeller = contactSeller;

// =============================================
// CATEGORY FILTER PILLS
// =============================================
function filterByCategory(category, btnElement) {
    window.currentCategory = category;

    document.querySelectorAll('.cat-pill').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');

    filterItems();
}
window.filterByCategory = filterByCategory;

// =============================================
// DEBOUNCED SEARCH — Calls API for server-side search
// =============================================
function setupSearch() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;

    searchInput.addEventListener('input', function () {
        clearTimeout(searchDebounceTimer);
        const query = this.value.trim();

        if (query.length >= 2) {
            // Debounce: wait 400ms after user stops typing
            searchDebounceTimer = setTimeout(() => {
                currentPage = 1;
                loadItems();
            }, 400);
        } else if (query.length === 0 && isSearchActive) {
            // Cleared search — reload all items
            isSearchActive = false;
            currentPage = 1;
            loadItems();
        } else {
            // Less than 2 chars — filter client-side on loaded items
            filterItems();
        }
    });
}

// =============================================
// LOAD MORE PAGINATION
// =============================================
function updateLoadMoreButton() {
    const container = document.getElementById('load-more-container');
    const info = document.getElementById('load-more-info');
    if (!container) return;

    if (currentPage < totalPages) {
        container.classList.remove('hidden');
        if (info) info.textContent = `Page ${currentPage} of ${totalPages}`;
    } else {
        container.classList.add('hidden');
    }
}

function setupLoadMore() {
    const btn = document.getElementById('load-more-btn');
    if (!btn) return;

    btn.addEventListener('click', async () => {
        if (currentPage >= totalPages) return;
        btn.disabled = true;
        btn.textContent = 'Loading...';

        currentPage++;
        await loadItems(true); // append = true

        btn.disabled = false;
        btn.textContent = 'Load More Items';
    });
}

// =============================================
// DETAIL PAGE — Load single item from API
// =============================================
async function loadDetailItem(id) {
    const loadingMsg = document.getElementById('loading-msg');
    const errorMsg = document.getElementById('error-msg');
    const detailContent = document.getElementById('detail-content');
    const relatedSection = document.getElementById('related-section');

    if (!detailContent) return;

    try {
        // 📚 CONCEPT: GET /api/items/:id
        // This fetches a single item AND increments its view count!
        // The server does: { $inc: { views: 1 } } — a MongoDB atomic operation
        const item = await API.apiGetItem(id);

        if (!item) {
            if (loadingMsg) loadingMsg.classList.add('hidden');
            if (errorMsg) errorMsg.classList.remove('hidden');
            return;
        }

        const safeName = String(item.name || '').replace(/'/g, "\\'");
        const safeLocation = String(item.location || '').replace(/'/g, "\\'");
        const sellerPhone = item.seller?.phone || '254700000000';
        const safePhone = String(sellerPhone).replace(/'/g, "\\'");
        const sellerName = item.seller?.name || 'Seller';

        detailContent.innerHTML = `
            <div class="detail-image">
                <img src="${item.image || ''}" alt="${safeName}">
            </div>
            <div class="detail-info">
                <h2>${safeName}</h2>
                <div class="detail-meta">
                    <p>📍 ${safeLocation} &nbsp; | &nbsp; Condition: ${item.condition}</p>
                    <p>Listed by: ${sellerName} (+${safePhone})</p>
                    ${item.description ? `<p style="margin-top:10px; color:var(--text-muted);">${item.description}</p>` : ''}
                </div>
                <div class="detail-price">
                    KES ${parseInt(item.price || 0, 10).toLocaleString()}
                </div>
                <p>${item.tradeIn ? '✅ Open to Trade-in' : '❌ No Trade-ins'}</p>
                <p style="font-size:0.85rem; color:var(--text-muted);">👁 ${item.views || 0} views</p>

                <div class="action-buttons">
                    <button class="bid-btn" onclick="openBidModalDetail('${safeName}', '${item.price}', '${id}')" style="background:var(--primary-gradient)">Place a Bid</button>
                    <button class="whatsapp-btn" onclick="contactSeller('${safeName}', '${safeLocation}', '${safePhone}', '${item.price}', '${id}')">
                        Chat with Seller on WhatsApp
                    </button>
                    <button class="share-btn" onclick="shareItem('${id}')">🔗 Share this Item</button>
                </div>
            </div>
        `;

        if (loadingMsg) loadingMsg.classList.add('hidden');
        detailContent.classList.remove('hidden');

        // Load related items
        try {
            const data = await API.apiGetItems({ limit: 4 });
            if (data && data.items) {
                const related = data.items.filter(i => (i._id || i.id) !== id).slice(0, 3);
                if (related.length > 0) {
                    renderRelatedItems(related);
                    if (relatedSection) relatedSection.classList.remove('hidden');
                }
            }
        } catch (e) {
            // Related items failing is not critical
        }
    } catch (err) {
        if (loadingMsg) loadingMsg.classList.add('hidden');
        if (errorMsg) errorMsg.classList.remove('hidden');
    }
}

function renderRelatedItems(items) {
    const container = document.getElementById('related-items-container');
    if (!container) return;

    items.forEach(item => {
        const itemId = item._id || item.id;
        const div = document.createElement('div');
        div.classList.add('item');
        div.innerHTML = `
            <div class="image-container">
                <a href="details.html?id=${itemId}"><img src="${item.image}" alt="${item.name}"></a>
            </div>
            <div class="item-details">
                <a href="details.html?id=${itemId}" style="text-decoration:none; color:inherit;"><h4>${item.name}</h4></a>
                <p><strong>KES ${parseInt(item.price).toLocaleString()}</strong></p>
            </div>
        `;
        container.appendChild(div);
    });
}

// Detail page bid modal
function openBidModalDetail(name, price, itemId) {
    if (!API.isLoggedIn()) {
        showToast('Please log in to place a bid 🔑', 'error');
        openAuthModal();
        return;
    }

    const modal = document.getElementById('bid-modal');
    if (modal) {
        const nextBid = parseInt(price) + 500;
        document.getElementById('modal-item-name').innerText = name;
        document.getElementById('modal-bid-amount').innerText = 'KES ' + nextBid.toLocaleString();

        pendingBidItem = { id: itemId };
        pendingBidAmount = nextBid;
        modal.classList.remove('hidden');
    }
}
window.openBidModalDetail = openBidModalDetail;

function shareItem(id) {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
        showToast('Link copied to clipboard! 📋', 'success');
    }).catch(() => {
        showToast('Failed to copy link', 'error');
    });
}
window.shareItem = shareItem;

// =============================================
// SELLER DASHBOARD — Now uses JWT auth
// =============================================
// 📚 CONCEPT: The old dashboard used phone-number lookup against localStorage.
// Now we use the JWT token to identify the seller. The server endpoint
// GET /api/items/my returns only items belonging to the logged-in user.

async function loadDashboard() {
    const loginSection = document.getElementById('dash-login');
    const contentSection = document.getElementById('dash-content');
    if (!loginSection || !contentSection) return;

    // If logged in, skip phone login step entirely
    if (API.isLoggedIn()) {
        loginSection.classList.add('hidden');
        contentSection.classList.remove('hidden');

        try {
            const items = await API.apiGetMyItems();
            if (items) {
                renderDashboardStats(items);
                renderDashboardItems(items);
            }
        } catch (err) {
            showToast('Failed to load your listings', 'error');
        }
    }
    // If not logged in, show the login prompt
}

function loginDashboard() {
    // 📚 CONCEPT: Instead of phone-based login, we now redirect to the auth modal
    // The JWT system handles authentication properly
    if (API.isLoggedIn()) {
        loadDashboard();
    } else {
        showToast('Please sign in to view your dashboard 🔑', 'error');
        openAuthModal();
    }
}
window.loginDashboard = loginDashboard;

function renderDashboardStats(items) {
    const statsContainer = document.getElementById('dash-stats');
    if (!statsContainer) return;

    const totalListings = items.length;
    const totalValue = items.reduce((sum, item) => sum + (parseInt(item.price) || 0), 0);
    const avgPrice = totalListings > 0 ? Math.round(totalValue / totalListings) : 0;
    const totalViews = items.reduce((sum, item) => sum + (item.views || 0), 0);

    statsContainer.innerHTML = `
        <div class="stat-card">
            <div class="stat-icon">📦</div>
            <div class="stat-value">${totalListings}</div>
            <div class="stat-label">Active Listings</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">👁</div>
            <div class="stat-value">${totalViews}</div>
            <div class="stat-label">Total Views</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">💰</div>
            <div class="stat-value">KES ${totalValue.toLocaleString()}</div>
            <div class="stat-label">Portfolio Value</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">📊</div>
            <div class="stat-value">KES ${avgPrice.toLocaleString()}</div>
            <div class="stat-label">Average Price</div>
        </div>
    `;
}

function renderDashboardItems(items) {
    const container = document.getElementById('dash-listings-container');
    const noResults = document.getElementById('dash-no-results');
    if (!container) return;

    // Clear existing
    container.querySelectorAll('.item').forEach(el => el.remove());

    if (items.length === 0) {
        if (noResults) noResults.classList.remove('hidden');
        return;
    }

    if (noResults) noResults.classList.add('hidden');

    items.forEach(item => {
        const itemId = item._id || item.id;
        const div = document.createElement('div');
        div.classList.add('item');
        div.setAttribute('data-id', String(itemId));

        const safeName = String(item.name || '').replace(/'/g, "\\'");
        const safeId = String(itemId).replace(/'/g, "\\'");
        const tradeInBadge = item.tradeIn ? `<span class="badge">Trade-in</span>` : '';

        div.innerHTML = `
            <div style="position: absolute; top: 10px; left: 10px; display: flex; gap: 5px;">
                <button class="delete-btn" onclick="deleteItem('${safeId}')" style="position:static; margin:0;">&times;</button>
                <button class="edit-btn" onclick="window.location.href='index.html'" style="background:#f39c12; width:25px; height:25px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; padding:0;">✎</button>
            </div>
            ${tradeInBadge}
            <div class="image-container">
                <a href="details.html?id=${safeId}"><img src="${item.image || ''}" alt="${safeName}"></a>
            </div>
            <div class="item-details">
                <a href="details.html?id=${safeId}" style="text-decoration:none; color:inherit;">
                    <h2>${safeName}</h2>
                </a>
                <p class="condition">Condition: ${item.condition || ''}</p>
                <p class="location">📍 ${item.location || ''}</p>
                <p class="price-line">
                    <strong>KES ${parseInt(item.price || 0, 10).toLocaleString()}</strong>
                </p>
                <p style="font-size:0.85rem; color:var(--text-muted); margin-top:5px;">
                    👁 ${item.views || 0} views
                </p>
            </div>
        `;
        container.appendChild(div);
    });
}

// =============================================
// AUTH MODAL FUNCTIONS
// =============================================
function updateAuthUI() {
    const authBtn = document.getElementById('auth-nav-btn');
    if (!authBtn) return;

    if (API.isLoggedIn()) {
        const user = API.getCurrentUser();
        authBtn.textContent = `👤 ${user.name.split(' ')[0]}`;
        authBtn.onclick = function (e) {
            e.preventDefault();
            if (confirm(`Logged in as ${user.name} (${user.phone}).\nDo you want to log out?`)) {
                API.apiLogout();
            }
        };
    } else {
        authBtn.textContent = '🔑 Login';
        authBtn.onclick = function (e) {
            e.preventDefault();
            openAuthModal();
        };
    }
}

function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) {
        modal.classList.remove('hidden');
        showLoginForm();
    }
}
window.openAuthModal = openAuthModal;

function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.classList.add('hidden');
    const err = document.getElementById('auth-error');
    if (err) err.classList.add('hidden');
}
window.closeAuthModal = closeAuthModal;

function showLoginForm() {
    const loginForm = document.getElementById('auth-login-form');
    const regForm = document.getElementById('auth-register-form');
    const title = document.getElementById('auth-modal-title');
    if (loginForm) loginForm.classList.remove('hidden');
    if (regForm) regForm.classList.add('hidden');
    if (title) title.textContent = '🔑 Sign In';
    const err = document.getElementById('auth-error');
    if (err) err.classList.add('hidden');
}
window.showLoginForm = showLoginForm;

function showRegisterForm() {
    const loginForm = document.getElementById('auth-login-form');
    const regForm = document.getElementById('auth-register-form');
    const title = document.getElementById('auth-modal-title');
    if (loginForm) loginForm.classList.add('hidden');
    if (regForm) regForm.classList.remove('hidden');
    if (title) title.textContent = '✨ Create Account';
    const err = document.getElementById('auth-error');
    if (err) err.classList.add('hidden');
}
window.showRegisterForm = showRegisterForm;

function showAuthError(msg) {
    const err = document.getElementById('auth-error');
    if (err) {
        err.textContent = msg;
        err.classList.remove('hidden');
    }
}

async function handleLogin() {
    const phone = document.getElementById('authPhone')?.value.trim();
    const password = document.getElementById('authPassword')?.value;

    if (!phone || !password) {
        showAuthError('Please enter phone and password');
        return;
    }

    try {
        const result = await API.apiLogin(phone, password);
        if (result) {
            closeAuthModal();
            showToast(`Welcome back, ${result.name}! 👋`, 'success');
            updateAuthUI();

            // Reload current page data
            if (document.getElementById('dash-login')) {
                loadDashboard();
            } else if (!new URLSearchParams(window.location.search).get('id')) {
                loadItems();
            }
        }
    } catch (err) {
        showAuthError(err.message || 'Login failed');
    }
}
window.handleLogin = handleLogin;

async function handleRegister() {
    const name = document.getElementById('regName')?.value.trim();
    const phone = document.getElementById('regPhone')?.value.trim();
    const location = document.getElementById('regLocation')?.value.trim();
    const password = document.getElementById('regPassword')?.value;

    if (!name || !phone || !password) {
        showAuthError('Please fill in name, phone, and password');
        return;
    }

    if (password.length < 6) {
        showAuthError('Password must be at least 6 characters');
        return;
    }

    try {
        const result = await API.apiRegister(name, phone, password, location);
        if (result) {
            closeAuthModal();
            showToast(`Welcome to Nairobi Auction, ${result.name}! 🎉`, 'success');
            updateAuthUI();

            if (document.getElementById('dash-login')) {
                loadDashboard();
            } else if (!new URLSearchParams(window.location.search).get('id')) {
                loadItems();
            }
        }
    } catch (err) {
        showAuthError(err.message || 'Registration failed');
    }
}
window.handleRegister = handleRegister;

// =============================================
// PROFILE PAGE — Load and display user profiles
// =============================================
async function loadProfile(userId) {
    const loading = document.getElementById('profile-loading');
    const error = document.getElementById('profile-error');
    const content = document.getElementById('profile-content');

    if (!content) return;

    // If no userId specified, show own profile
    const currentUser = API.getCurrentUser();
    const isOwnProfile = !userId || (currentUser && userId === currentUser._id);
    const targetId = userId || currentUser?._id;

    if (!targetId) {
        if (loading) loading.classList.add('hidden');
        if (error) error.classList.remove('hidden');
        return;
    }

    try {
        // Load user data
        let user;
        if (isOwnProfile && currentUser) {
            user = currentUser;
        } else {
            user = await API.apiGetUserProfile(targetId);
        }

        if (!user) {
            if (loading) loading.classList.add('hidden');
            if (error) error.classList.remove('hidden');
            return;
        }

        // Populate header
        document.getElementById('profile-name').textContent = user.name || 'User';
        document.getElementById('profile-location').textContent = '📍 ' + (user.location || 'Nairobi');
        document.getElementById('profile-joined').textContent = '📅 Joined ' + new Date(user.createdAt).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });

        // Show edit button only for own profile
        if (isOwnProfile && API.isLoggedIn()) {
            const editSection = document.getElementById('profile-edit-section');
            if (editSection) editSection.classList.remove('hidden');
            document.getElementById('editProfileName').value = user.name || '';
            document.getElementById('editProfileLocation').value = user.location || '';
        }

        // Load listings
        const items = await API.apiGetSellerItems(targetId);
        const listing = Array.isArray(items) ? items : [];

        // Stats
        const statsContainer = document.getElementById('profile-stats');
        if (statsContainer) {
            const totalListings = listing.length;
            const totalValue = listing.reduce((s, i) => s + (i.price || 0), 0);
            const totalViews = listing.reduce((s, i) => s + (i.views || 0), 0);

            statsContainer.innerHTML = `
                <div class="stat-card">
                    <div class="stat-icon">📦</div>
                    <div class="stat-value">${totalListings}</div>
                    <div class="stat-label">Listings</div>
                </div>
                <div class="stat-card">
                    <div class="stat-icon">👁</div>
                    <div class="stat-value">${totalViews}</div>
                    <div class="stat-label">Views</div>
                </div>
                <div class="stat-card">
                    <div class="stat-icon">💰</div>
                    <div class="stat-value">KES ${totalValue.toLocaleString()}</div>
                    <div class="stat-label">Portfolio</div>
                </div>
            `;
        }

        // Render listings
        const listingsContainer = document.getElementById('profile-listings');
        const noListings = document.getElementById('profile-no-listings');

        if (listing.length === 0) {
            if (noListings) noListings.classList.remove('hidden');
        } else {
            listing.forEach(item => {
                const itemId = item._id || item.id;
                const div = document.createElement('div');
                div.classList.add('item');
                div.innerHTML = `
                    <div class="image-container">
                        <a href="details.html?id=${itemId}"><img src="${item.image || ''}" alt="${item.name}"></a>
                    </div>
                    <div class="item-details">
                        <a href="details.html?id=${itemId}" style="text-decoration:none; color:inherit;"><h2>${item.name}</h2></a>
                        <p class="condition">Condition: ${item.condition || ''}</p>
                        <p class="location">📍 ${item.location || ''}</p>
                        <p class="price-line"><strong>KES ${parseInt(item.price || 0).toLocaleString()}</strong></p>
                    </div>
                `;
                listingsContainer.appendChild(div);
            });
        }

        if (loading) loading.classList.add('hidden');
        content.classList.remove('hidden');
    } catch (err) {
        console.error('Failed to load profile:', err);
        if (loading) loading.classList.add('hidden');
        if (error) error.classList.remove('hidden');
    }
}

function toggleEditProfile() {
    const form = document.getElementById('edit-profile-form');
    if (form) form.classList.toggle('hidden');
}
window.toggleEditProfile = toggleEditProfile;

async function saveProfile() {
    const name = document.getElementById('editProfileName')?.value.trim();
    const location = document.getElementById('editProfileLocation')?.value.trim();

    if (!name) {
        showToast('Name is required', 'error');
        return;
    }

    try {
        const updated = await API.apiUpdateProfile({ name, location });
        if (updated) {
            // Update local storage
            const user = API.getCurrentUser();
            user.name = updated.name;
            user.location = updated.location;
            API.setCurrentUser(user);

            document.getElementById('profile-name').textContent = updated.name;
            document.getElementById('profile-location').textContent = '📍 ' + (updated.location || 'Nairobi');
            toggleEditProfile();
            updateAuthUI();
            showToast('Profile updated! ✅', 'success');
        }
    } catch (err) {
        showToast(err.message || 'Failed to update profile', 'error');
    }
}
window.saveProfile = saveProfile;