const { plain } = require('../renderer/locales');

// An error the window can show in the user's language.
module.exports = (key, params = {}) => Object.assign(new Error(plain('en', key, params)), { key, params });
