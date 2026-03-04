// Cleaned / Debugged script.js (aligned with index.html)

// 1. SELECT ELEMENTS
const furnitureForm = document.getElementById('furniture-form');
const listingsContainer = document.getElementById('listings-container');
const submitBtn = document.getElementById('submit-btn');

let editingItemId = null; // Track if we are editing

// Modal Elements
const bidModal = document.getElementById('bid-modal');
const modalBidAmount = document.getElementById('modal-bid-amount');
const modalItemName = document.getElementById('modal-item-name');
const confirmBidBtn = document.getElementById('confirm-bid-btn');
const cancelBidBtn = document.getElementById('cancel-bid-btn');

let pendingBidItem = null;
let pendingBidAmount = 0;

// Preview & Toast Elements
const imageInput = document.getElementById('itemImage');
const previewContainer = document.getElementById('image-preview-container');
const previewImg = document.getElementById('preview-img');
const toastContainer = document.getElementById('toast-container');
const noResultsMsg = document.getElementById('no-results');

const sortPriceSelect = document.getElementById('sortPrice');
const filterConditionSelect = document.getElementById('filterCondition');

const themeToggle = document.getElementById('theme-toggle');

// 2. LOAD DATA ON STARTUP
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    updateAuthUI(); // Update login/logout button

    // Check if we are on details page
    const urlParams = new URLSearchParams(window.location.search);
    const detailId = urlParams.get('id');

    if (detailId) {
        loadDetailItem(detailId);
    } else if (document.getElementById('dash-login')) {
        // Dashboard page — auto-login if session exists
        loadDashboard();
    } else {
        // Main page logic
        if (typeof loadItems === 'function') loadItems();
        if (typeof setupImagePreview === 'function') setupImagePreview();
    }
});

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
// FAVORITES SYSTEM
// =============================================
function getFavorites() {
    return JSON.parse(localStorage.getItem('nairobi_favorites')) || [];
}

function isFavorite(id) {
    return getFavorites().includes(String(id));
}

function toggleFavorite(id) {
    let favs = getFavorites();
    const idStr = String(id);
    if (favs.includes(idStr)) {
        favs = favs.filter(f => f !== idStr);
        showToast('Removed from saved items', 'success');
    } else {
        favs.push(idStr);
        showToast('Saved to favorites! ❤️', 'success');
    }
    localStorage.setItem('nairobi_favorites', JSON.stringify(favs));

    // Update heart button visually without full re-render
    const btn = document.querySelector(`.fav-btn[data-fav-id="${idStr}"]`);
    if (btn) {
        btn.classList.toggle('active');
        btn.innerText = btn.classList.contains('active') ? '❤️' : '🤍';
        btn.classList.add('bounce');
        setTimeout(() => btn.classList.remove('bounce'), 400);
    }
}
window.toggleFavorite = toggleFavorite;

// =============================================
// COUNTDOWN TIMER SYSTEM
// =============================================
const AUCTION_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours

function getTimeRemaining(expiresAt) {
    const now = Date.now();
    const diff = expiresAt - now;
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
        const expiresAt = parseInt(el.dataset.expires, 10);
        const tr = getTimeRemaining(expiresAt);
        el.textContent = (tr.expired ? '🔴 ' : '⏱ ') + formatCountdown(tr);
        el.classList.toggle('expired', tr.expired);
        el.classList.toggle('urgent', !tr.expired && tr.totalMs < 2 * 60 * 60 * 1000);
    });
}

// Global timer — updates every second
setInterval(updateAllCountdowns, 1000);

function loadItems() {
    let items = JSON.parse(localStorage.getItem('nairobi_items'));

    // SEED INITIAL DATA IF EMPTY
    if (!items || items.length === 0) {
        items = [
            {
                id: 'seed-1',
                name: 'Modern Couch',
                location: 'Westlands, Nairobi',
                price: 5000,
                condition: 'Used - Good',
                category: 'Seating',
                tradeIn: true,
                image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=400',
                phone: '254700000000',
                bidHistory: [],
                expiresAt: Date.now() + AUCTION_DURATION_MS
            },
            {
                id: 'seed-2',
                name: 'Queen Size Bed',
                location: 'Juja (JKUAT Area)',
                price: 12000,
                condition: 'Used - Like New',
                category: 'Sleeping',
                tradeIn: false,
                image: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=400',
                phone: '254700000000',
                bidHistory: [],
                expiresAt: Date.now() + AUCTION_DURATION_MS
            }
        ];
        localStorage.setItem('nairobi_items', JSON.stringify(items));
    }

    // Initial Render
    filterItems();
}

function setupImagePreview() {
    if (imageInput) {
        imageInput.addEventListener('change', function () {
            const file = this.files[0];
            if (file) {
                // Use compression for preview too (optional, but good for consistency)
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

// Helper: Compress Image using Canvas
function compressImage(file, callback) {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = function (event) {
        const img = new Image();
        img.src = event.target.result;
        img.onload = function () {
            const canvas = document.createElement('canvas');
            const maxWidth = 800; // Max width for optimization
            const scaleSize = maxWidth / img.width;
            const newWidth = (img.width > maxWidth) ? maxWidth : img.width;
            const newHeight = (img.width > maxWidth) ? (img.height * scaleSize) : img.height;

            canvas.width = newWidth;
            canvas.height = newHeight;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, newWidth, newHeight);

            // Compress to JPEG at 0.7 quality
            const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
            callback(dataUrl);
        }
    }
}

// 3. THE SUBMISSION LOGIC
if (furnitureForm) {
    furnitureForm.addEventListener('submit', function (event) {
        event.preventDefault();

        const itemData = {
            id: editingItemId ? editingItemId : Date.now(), // Keep old ID if editing
            name: document.getElementById('itemName').value.trim(),
            location: document.getElementById('itemLocation').value.trim(),
            phone: document.getElementById('sellerPhone').value.trim(),
            price: parseInt(document.getElementById('itemBid').value, 10) || 0,
            condition: document.getElementById('itemCondition').value,
            category: document.getElementById('itemCategory').value,
            tradeIn: document.getElementById('itemTradeIn').checked,
            image: "",
            bidHistory: [], // Will preserve this below if editing
            expiresAt: Date.now() + AUCTION_DURATION_MS
        };

        const imageFile = document.getElementById('itemImage').files[0];

        // If editing, preserve old image if no new one selected, and preserve bid history
        if (editingItemId) {
            let items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
            const oldItem = items.find(i => String(i.id) === String(editingItemId));
            if (oldItem) {
                itemData.bidHistory = oldItem.bidHistory || [];
                if (!imageFile) {
                    itemData.image = oldItem.image;
                }
            }
        }

        if (imageFile) {
            compressImage(imageFile, (compressedDataUrl) => {
                itemData.image = compressedDataUrl;
                saveItem(itemData);
                finishSubmit(editingItemId ? "Item updated! 📝" : "Item listed successfully! 🚀");
            });
        } else {
            // If editing and no new image, we handled it above. 
            // If new listing and no image, use fallback.
            if (!editingItemId) {
                itemData.image = "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=400";
            }
            saveItem(itemData);
            finishSubmit(editingItemId ? "Item updated! 📝" : "Item listed successfully! 🚀");
        }
    });
}

function finishSubmit(message) {
    filterItems();
    furnitureForm.reset();
    resetPreview();
    showToast(message, "success");

    // Reset Edit Mode
    editingItemId = null;
    submitBtn.innerText = "Post to Auction";
    submitBtn.style.backgroundColor = ""; // Reset color
}

function resetPreview() {
    if (previewContainer) previewContainer.classList.add('hidden');
    if (previewImg) previewImg.src = '';
}

function showToast(message, type = 'success') {
    if (!toastContainer) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <span>${type === 'success' ? '✅' : '⚠️'}</span>
        <span>${message}</span>
    `;

    toastContainer.appendChild(toast);

    // Remove after 3 seconds
    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.5s ease forwards';
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}

// 4. FUNCTION TO RENDER ALL ITEMS
function renderItems(itemsToRender) {
    if (!listingsContainer) return;

    // Clear current list
    const existingItems = listingsContainer.querySelectorAll('.item');
    existingItems.forEach(el => el.remove());

    itemsToRender.forEach((item, index) => {
        const newCard = document.createElement('div');
        newCard.classList.add('item', 'card-enter');
        newCard.style.animationDelay = `${index * 0.08}s`;
        newCard.setAttribute('data-id', String(item.id));

        // escape values
        const safeName = String(item.name || '').replace(/'/g, "\\'");
        const safeLocation = String(item.location || '').replace(/'/g, "\\'");
        const safeId = String(item.id).replace(/'/g, "\\'");
        const safePhone = String(item.phone || '254700000000').replace(/'/g, "\\'");

        const tradeInBadge = item.tradeIn ? `<span class="badge">Trade-in Available</span>` : '';
        const favActive = isFavorite(item.id) ? 'active' : '';
        const favEmoji = isFavorite(item.id) ? '❤️' : '🤍';

        // Countdown
        const expiresAt = item.expiresAt || (Date.now() + AUCTION_DURATION_MS);
        const tr = getTimeRemaining(expiresAt);
        const countdownClass = tr.expired ? 'countdown expired' : (tr.totalMs < 2 * 60 * 60 * 1000 ? 'countdown urgent' : 'countdown');
        const countdownText = (tr.expired ? '🔴 ' : '⏱ ') + formatCountdown(tr);

        newCard.innerHTML = `
            <div style="position: absolute; top: 10px; left: 10px; display: flex; gap: 5px; z-index: 5;">
                <button class="delete-btn" onclick="deleteItem('${safeId}')" style="position:static; margin:0;">&times;</button>
                <button class="edit-btn" onclick="editItem('${safeId}')" style="background:#f39c12; width:25px; height:25px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; padding:0;">✎</button>
            </div>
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
        listingsContainer.appendChild(newCard);
    });
}

// 5. LOCAL STORAGE & DATA MANAGEMENT
function saveItem(item) {
    let items = JSON.parse(localStorage.getItem('nairobi_items')) || [];

    // Check if updating existing
    const index = items.findIndex(i => String(i.id) === String(item.id));
    if (index !== -1) {
        items[index] = item;
    } else {
        items.unshift(item); // Add to top if new
    }

    localStorage.setItem('nairobi_items', JSON.stringify(items));
}

// Note: loadItems is now at the top.

function deleteItem(id) {
    const idStr = String(id);
    let items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
    items = items.filter(item => String(item.id) !== idStr);
    localStorage.setItem('nairobi_items', JSON.stringify(items));
    filterItems(); // Re-render
}

// 6. SEARCH, SORT & FILTER LOGIC
function filterItems() {
    let items = JSON.parse(localStorage.getItem('nairobi_items')) || [];

    // 1. Search Query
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

    // 3. Sort by Price/Date
    const sortMode = document.getElementById('sortPrice')?.value || 'newest';
    if (sortMode === 'asc') {
        items.sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (sortMode === 'desc') {
        items.sort((a, b) => (b.price || 0) - (a.price || 0));
    } else {
        // newest is default
        items.sort((a, b) => (b.id || 0) - (a.id || 0));
    }

    // 4. Filter by Category / Favorites
    if (window.currentCategory === 'favorites') {
        const favs = getFavorites();
        items = items.filter(item => favs.includes(String(item.id)));
    } else if (window.currentCategory && window.currentCategory !== 'all') {
        items = items.filter(item => item.category === window.currentCategory);
    }

    renderItems(items);

    // Toggle Empty State
    if (noResultsMsg) {
        if (items.length === 0) {
            noResultsMsg.classList.remove('hidden');
        } else {
            noResultsMsg.classList.add('hidden');
        }
    }
}

// 8. DETAIL PAGE LOGIC
function loadDetailItem(id) {
    const items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
    const item = items.find(i => String(i.id) === String(id));

    const loadingMsg = document.getElementById('loading-msg');
    const errorMsg = document.getElementById('error-msg');
    const detailContent = document.getElementById('detail-content');
    const relatedSection = document.getElementById('related-section');

    if (!document.getElementById('detail-content')) return; // Exit if not on detail page

    if (!item) {
        if (loadingMsg) loadingMsg.classList.add('hidden');
        if (errorMsg) errorMsg.classList.remove('hidden');
        return;
    }

    // Render Main Content
    const safeName = String(item.name || '').replace(/'/g, "\\'");
    const safeLocation = String(item.location || '').replace(/'/g, "\\'");
    const safePhone = String(item.phone || '254700000000').replace(/'/g, "\\'");

    detailContent.innerHTML = `
        <div class="detail-image">
            <img src="${item.image || ''}" alt="${safeName}">
        </div>
        <div class="detail-info">
            <h2>${safeName}</h2>
            <div class="detail-meta">
                <p>📍 ${safeLocation} &nbsp; | &nbsp; Condition: ${item.condition}</p>
                <p>Listed by: +${safePhone}</p>
            </div>
            <div class="detail-price">
                KES ${parseInt(item.price || 0, 10).toLocaleString()}
            </div>
            <p>${item.tradeIn ? '✅ Open to Trade-in' : '❌ No Trade-ins'}</p>
            
            <div class="action-buttons">
                <button class="bid-btn" onclick="openBidModal('${safeName}', '${item.price}')" style="background:var(--primary-gradient)">Place a Bid</button>
                <button class="whatsapp-btn" onclick="contactSeller('${safeName}', '${safeLocation}', '${safePhone}', '${item.price}', '${id}')">
                    Chat with Seller on WhatsApp
                </button>
                <button class="share-btn" onclick="shareItem('${id}')">🔗 Share this Item</button>
            </div>
        </div>
    `;

    if (loadingMsg) loadingMsg.classList.add('hidden');
    detailContent.classList.remove('hidden');

    // Render Related Items (Random 3 excluding current)
    const others = items.filter(i => String(i.id) !== String(id));
    if (others.length > 0) {
        const related = others.sort(() => 0.5 - Math.random()).slice(0, 3);
        renderRelatedItems(related);
        if (relatedSection) relatedSection.classList.remove('hidden');
    }
}

function renderRelatedItems(items) {
    const container = document.getElementById('related-items-container');
    if (!container) return;

    // Reuse render logic but simpler? Or just reuse renderItems if it targets a generic container (refactor idea for future)
    // For now, simple injection
    items.forEach(item => {
        const div = document.createElement('div');
        div.classList.add('item');
        div.innerHTML = `
            <div class="image-container">
                 <a href="details.html?id=${item.id}"><img src="${item.image}" alt="${item.name}"></a>
            </div>
            <div class="item-details">
                <a href="details.html?id=${item.id}" style="text-decoration:none; color:inherit;"><h4>${item.name}</h4></a>
                <p><strong>KES ${parseInt(item.price).toLocaleString()}</strong></p>
            </div>
        `;
        container.appendChild(div);
    });
}

function shareItem(id) {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
        showToast("Link copied to clipboard! 📋", "success");
    }).catch(() => {
        showToast("Failed to copy link", "error");
    });
}

// Ensure openBidModal is accessible globally or reuse existing logic
function openBidModal(name, price) {
    // Reuse existing modal logic if possible, or duplicate for now
    // Actually, we need to adapt the existing event delegation to specific function calls for the detail page
    const modal = document.getElementById('bid-modal');
    if (modal) {
        document.getElementById('modal-item-name').innerText = name;
        // Logic for next bid calculation would be here
        document.getElementById('modal-bid-amount').innerText = "KES " + (parseInt(price) + 500).toLocaleString();
        modal.classList.remove('hidden');
    }
}
// 7. EDIT & HISTORY FUNCTIONS
function editItem(id) {
    const items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
    const item = items.find(i => String(i.id) === String(id));
    if (!item) return;

    // Populate Form
    document.getElementById('itemName').value = item.name;
    document.getElementById('itemLocation').value = item.location;
    document.getElementById('sellerPhone').value = item.phone || '';
    document.getElementById('itemBid').value = item.price;
    document.getElementById('itemCondition').value = item.condition;
    document.getElementById('itemTradeIn').checked = item.tradeIn;

    // Handle Image Preview
    if (item.image) {
        previewImg.src = item.image;
        previewContainer.classList.remove('hidden');
    }

    // Set Edit Mode
    editingItemId = item.id;
    submitBtn.innerText = "Update Listing";
    submitBtn.style.backgroundColor = "#f39c12"; // Orange to indicate change

    // Scroll to form
    furnitureForm.scrollIntoView({ behavior: 'smooth' });
    showToast("Editing mode activated ✏️", "success");
}

function viewHistory(id) {
    const items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
    const item = items.find(i => String(i.id) === String(id));
    if (!item) return;

    const modal = document.getElementById('history-modal');
    const list = document.getElementById('history-list');
    const title = document.getElementById('history-item-name');

    title.innerText = item.name;
    list.innerHTML = '';

    if (!item.bidHistory || item.bidHistory.length === 0) {
        list.innerHTML = '<li style="padding:10px; color:#999;">No bids yet. Start the bidding!</li>';
    } else {
        // Sort history new -> old
        const sortedHistory = [...item.bidHistory].sort((a, b) => b.timestamp - a.timestamp);

        sortedHistory.forEach(bid => {
            const date = new Date(bid.timestamp).toLocaleString();
            const li = document.createElement('li');
            li.style.padding = "10px";
            li.style.borderBottom = "1px solid #eee";
            li.innerHTML = `<strong>KES ${bid.amount.toLocaleString()}</strong> <span style="font-size:0.85em; color:#888; float:right;">${date}</span>`;
            list.appendChild(li);
        });
    }

    modal.classList.remove('hidden');
}

function closeHistoryModal() {
    document.getElementById('history-modal').classList.add('hidden');
}

// 7. ROBUST BIDDING LOGIC (Event Delegation)
if (listingsContainer) {
    listingsContainer.addEventListener('click', function (e) {
        const bidBtn = e.target.closest('.bid-btn');
        if (!bidBtn) return;

        const card = bidBtn.closest('.item');
        if (!card) return;

        const idStr = card.getAttribute('data-id');
        const priceTag = card.querySelector('.price-line strong') || card.querySelector('strong');
        const itemName = card.querySelector('h2').innerText;

        // Get current number
        let currentPrice = parseInt((priceTag?.innerText || '').replace(/[^0-9]/g, ''), 10) || 0;

        // Prepare pending bid
        pendingBidItem = { id: idStr, card: card, priceTag: priceTag };
        pendingBidAmount = currentPrice + 500;

        // Show Modal
        modalItemName.innerText = itemName;
        modalBidAmount.innerText = `KES ${pendingBidAmount.toLocaleString()}`;
        bidModal.classList.remove('hidden');
    });
}

// Modal Actions
if (confirmBidBtn) {
    confirmBidBtn.addEventListener('click', function () {
        if (!pendingBidItem) return;

        // Execute Bid
        let items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
        const itemIndex = items.findIndex(item => String(item.id) === pendingBidItem.id);

        if (itemIndex !== -1) {
            items[itemIndex].price = pendingBidAmount;
            items[itemIndex].bidHistory = items[itemIndex].bidHistory || [];
            items[itemIndex].bidHistory.push({ amount: pendingBidAmount, timestamp: Date.now() });
            localStorage.setItem('nairobi_items', JSON.stringify(items));
        }

        // Update UI
        if (pendingBidItem.priceTag) {
            pendingBidItem.priceTag.innerText = `Current Bid: KES ${pendingBidAmount.toLocaleString()}`;
            // safe flash effect
            pendingBidItem.priceTag.style.color = '#27ae60';
            setTimeout(() => pendingBidItem.priceTag.style.color = '', 500);
        }

        closeModal();
    });
}

if (cancelBidBtn) {
    cancelBidBtn.addEventListener('click', closeModal);
}

function closeModal() {
    bidModal.classList.add('hidden');
    pendingBidItem = null;
    pendingBidAmount = 0;
}

function contactSeller(itemName, location, phoneNumber, price, id) {
    // Fallback if no number provided
    const targetNumber = phoneNumber || "254700000000";

    // Format price if available
    const priceText = price ? ` listed for KES ${parseInt(price).toLocaleString()}` : '';
    const refText = id ? ` (Ref: #${id})` : '';

    const message = `Hi! I'm interested in your "${itemName}"${priceText} located in ${location} on Nairobi Auction${refText}. Is it still available?`;
    const encodedMessage = encodeURIComponent(message);
    window.open(`https://wa.me/${targetNumber}?text=${encodedMessage}`, '_blank');
}

// 9. CATEGORY FILTER LOGIC
window.currentCategory = 'all';

function filterByCategory(category, btnElement) {
    window.currentCategory = category;

    // Update visual state
    document.querySelectorAll('.cat-pill').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');

    // Re-run main filter
    filterItems();
}
window.filterByCategory = filterByCategory;

// =============================================
// 10. SELLER DASHBOARD LOGIC
// =============================================

function loginDashboard() {
    const phoneInput = document.getElementById('dashPhone');
    if (!phoneInput) return;

    const phone = phoneInput.value.trim();
    if (!phone || phone.length < 10) {
        showToast("Please enter a valid phone number", "error");
        return;
    }

    sessionStorage.setItem('nairobi_seller_phone', phone);
    loadDashboard(phone);
}
window.loginDashboard = loginDashboard;

function loadDashboard(phone) {
    const loginSection = document.getElementById('dash-login');
    const contentSection = document.getElementById('dash-content');
    if (!loginSection || !contentSection) return;

    // If no phone passed, check sessionStorage
    if (!phone) {
        phone = sessionStorage.getItem('nairobi_seller_phone');
        if (!phone) return; // Stay on login screen
    }

    const items = JSON.parse(localStorage.getItem('nairobi_items')) || [];
    const sellerItems = items.filter(item => String(item.phone) === String(phone));

    // Hide login, show content
    loginSection.classList.add('hidden');
    contentSection.classList.remove('hidden');

    renderDashboardStats(sellerItems, items);
    renderDashboardItems(sellerItems);
}

function renderDashboardStats(sellerItems, allItems) {
    const statsContainer = document.getElementById('dash-stats');
    if (!statsContainer) return;

    const totalListings = sellerItems.length;
    const totalBids = sellerItems.reduce((sum, item) => sum + (item.bidHistory?.length || 0), 0);
    const totalValue = sellerItems.reduce((sum, item) => sum + (parseInt(item.price) || 0), 0);
    const avgPrice = totalListings > 0 ? Math.round(totalValue / totalListings) : 0;

    statsContainer.innerHTML = `
        <div class="stat-card">
            <div class="stat-icon">📦</div>
            <div class="stat-value">${totalListings}</div>
            <div class="stat-label">Active Listings</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">🔨</div>
            <div class="stat-value">${totalBids}</div>
            <div class="stat-label">Total Bids</div>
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

    // Clear existing items
    container.querySelectorAll('.item').forEach(el => el.remove());

    if (items.length === 0) {
        if (noResults) noResults.classList.remove('hidden');
        return;
    }

    if (noResults) noResults.classList.add('hidden');

    items.forEach(item => {
        const div = document.createElement('div');
        div.classList.add('item');
        div.setAttribute('data-id', String(item.id));

        const safeName = String(item.name || '').replace(/'/g, "\\'");
        const safeId = String(item.id).replace(/'/g, "\\'");
        const bidCount = item.bidHistory?.length || 0;
        const tradeInBadge = item.tradeIn ? `<span class="badge">Trade-in</span>` : '';

        div.innerHTML = `
            <div style="position: absolute; top: 10px; left: 10px; display: flex; gap: 5px;">
                <button class="delete-btn" onclick="deleteItem('${safeId}'); loadDashboard();" style="position:static; margin:0;">&times;</button>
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
                    🔨 ${bidCount} bid${bidCount !== 1 ? 's' : ''} received
                </p>
            </div>
        `;
        container.appendChild(div);
    });
}

// =============================================
// 11. AUTH MODAL FUNCTIONS
// =============================================
function updateAuthUI() {
    const authBtn = document.getElementById('auth-nav-btn');
    if (!authBtn) return;

    if (window.NairobiAPI && window.NairobiAPI.isLoggedIn()) {
        const user = window.NairobiAPI.getCurrentUser();
        authBtn.textContent = `👤 ${user.name.split(' ')[0]}`;
        authBtn.onclick = function (e) {
            e.preventDefault();
            if (confirm(`Logged in as ${user.name} (${user.phone}).\nDo you want to log out?`)) {
                window.NairobiAPI.apiLogout();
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
        const result = await window.NairobiAPI.apiLogin(phone, password);
        if (result) {
            closeAuthModal();
            showToast(`Welcome back, ${result.name}! 👋`, 'success');
            updateAuthUI();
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
        const result = await window.NairobiAPI.apiRegister(name, phone, password, location);
        if (result) {
            closeAuthModal();
            showToast(`Welcome to Nairobi Auction, ${result.name}! 🎉`, 'success');
            updateAuthUI();
        }
    } catch (err) {
        showAuthError(err.message || 'Registration failed');
    }
}
window.handleRegister = handleRegister;