// Shapes that decide what other people are allowed to see about a user.
// Keeping them in one place means a phone number can't leak by accident
// from some route that forgot to strip it.

// Public view of any user: no phone number, ever.
function publicUser(user) {
    if (!user || !user._id) return null;
    return { _id: user._id, name: user.name, location: user.location || '', createdAt: user.createdAt };
}

// "Brian Kamau" -> "Brian K." — used in bid history so bidders keep some privacy.
function maskedName(name = '') {
    const [first = 'Bidder', ...rest] = String(name).trim().split(/\s+/);
    const last = rest.pop();
    return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

// Item as shown to the public. Seller phone is only included when `includeContact` is true.
function publicItem(item, { includeContact = false } = {}) {
    const obj = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    const seller = obj.seller;
    obj.seller = seller && seller._id ? publicUser(seller) : seller;
    if (includeContact && seller && seller.phone) obj.sellerContact = { phone: seller.phone };
    delete obj.highestBidder; // who is winning is shown via bid history (masked), not raw ids
    delete obj.__v;
    return obj;
}

// Escape user text before using it inside a regular expression,
// so a search like ".*" or "(a+)+$" is treated as plain text.
function escapeRegex(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { publicUser, maskedName, publicItem, escapeRegex };
