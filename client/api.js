// =============================================
// api.js — API Helper for Nairobi Auction
// Handles all communication with the backend
// =============================================

const API_BASE = window.location.origin + '/api';

// ---- Auth Token Management ----
function getToken() {
    return localStorage.getItem('nairobi_token');
}

function setToken(token) {
    localStorage.setItem('nairobi_token', token);
}

function clearToken() {
    localStorage.removeItem('nairobi_token');
    localStorage.removeItem('nairobi_user');
}

function getCurrentUser() {
    const data = localStorage.getItem('nairobi_user');
    return data ? JSON.parse(data) : null;
}

function setCurrentUser(user) {
    localStorage.setItem('nairobi_user', JSON.stringify(user));
}

function isLoggedIn() {
    return !!getToken() && !!getCurrentUser();
}

// ---- HTTP Helpers ----
async function apiRequest(endpoint, options = {}) {
    const token = getToken();
    const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...options.headers
    };

    try {
        const res = await fetch(`${API_BASE}${endpoint}`, {
            ...options,
            headers
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.message || `HTTP ${res.status}`);
        }

        return data;
    } catch (err) {
        // If it's a network error (server not running), return null
        if (err.name === 'TypeError' && err.message.includes('fetch')) {
            console.warn('⚠️ API unavailable — using offline mode');
            return null;
        }
        throw err;
    }
}

// ---- Auth API ----
async function apiRegister(name, phone, password, location) {
    const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, phone, password, location })
    });
    if (data && data.token) {
        setToken(data.token);
        setCurrentUser({ _id: data._id, name: data.name, phone: data.phone, location: data.location });
    }
    return data;
}

async function apiLogin(phone, password) {
    const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password })
    });
    if (data && data.token) {
        setToken(data.token);
        setCurrentUser({ _id: data._id, name: data.name, phone: data.phone, location: data.location });
    }
    return data;
}

function apiLogout() {
    clearToken();
    window.location.reload();
}

// ---- Items API ----
async function apiGetItems(params = {}) {
    const query = new URLSearchParams(params).toString();
    return await apiRequest(`/items?${query}`);
}

async function apiGetItem(id) {
    return await apiRequest(`/items/${id}`);
}

async function apiCreateItem(itemData) {
    return await apiRequest('/items', {
        method: 'POST',
        body: JSON.stringify(itemData)
    });
}

async function apiUpdateItem(id, itemData) {
    return await apiRequest(`/items/${id}`, {
        method: 'PUT',
        body: JSON.stringify(itemData)
    });
}

async function apiDeleteItem(id) {
    return await apiRequest(`/items/${id}`, {
        method: 'DELETE'
    });
}

async function apiGetMyItems() {
    return await apiRequest('/items/my');
}

// ---- Bids API ----
async function apiPlaceBid(itemId, amount) {
    return await apiRequest(`/bids/${itemId}`, {
        method: 'POST',
        body: JSON.stringify({ amount })
    });
}

async function apiGetBidHistory(itemId) {
    return await apiRequest(`/bids/${itemId}`);
}

// ---- Favorites API ----
async function apiToggleFavorite(itemId) {
    return await apiRequest(`/favorites/${itemId}`, {
        method: 'POST'
    });
}

async function apiGetFavorites() {
    return await apiRequest('/favorites');
}

// ---- Profile API ----
async function apiUpdateProfile(data) {
    return await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(data)
    });
}

async function apiGetUserProfile(userId) {
    return await apiRequest(`/auth/user/${userId}`);
}

async function apiGetSellerItems(userId) {
    return await apiRequest(`/items/seller/${userId}`);
}

// ---- Server health check ----
async function isServerAvailable() {
    try {
        const res = await fetch(`${API_BASE}/items?limit=1`, { method: 'GET' });
        return res.ok;
    } catch {
        return false;
    }
}

// Export to window for use in script.js
window.NairobiAPI = {
    // Auth
    isLoggedIn,
    getCurrentUser,
    setCurrentUser,
    apiRegister,
    apiLogin,
    apiLogout,
    getToken,
    // Items
    apiGetItems,
    apiGetItem,
    apiCreateItem,
    apiUpdateItem,
    apiDeleteItem,
    apiGetMyItems,
    // Bids
    apiPlaceBid,
    apiGetBidHistory,
    // Favorites
    apiToggleFavorite,
    apiGetFavorites,
    // Profile
    apiUpdateProfile,
    apiGetUserProfile,
    apiGetSellerItems,
    // Util
    isServerAvailable
};
