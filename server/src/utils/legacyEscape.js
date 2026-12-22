const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#x27;', '"': '&quot;' };

/** Reproduces the escaping older versions applied to every request body. */
const legacyEscape = (str) => String(str).replace(/[&<>'"]/g, (c) => MAP[c]);

module.exports = { legacyEscape };
