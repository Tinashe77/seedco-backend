const sessions = {};
const SESSION_TIMEOUT = 5 * 60 * 1000; // 5 minutes

/**
 * Get a session by ID
 * Enhanced to work with Econet transaction IDs
 * @param {string} sessionId - Either Econet transactionID or your custom sessionId
 * @returns {Object} The session data or empty object if not found or expired
 */
exports.getSession = (sessionId) => {
    const session = sessions[sessionId];
    
    // Check if session exists and hasn't expired
    if (session && session._expiry && session._expiry < Date.now()) {
        console.log(`Session ${sessionId} expired`);
        delete sessions[sessionId];
        return {};
    }
    
    // Return session or empty object if not found
    return session || {};
};

/**
 * Update a session with new data
 * @param {string} sessionId - Either Econet transactionID or your custom sessionId
 * @param {Object} data - The data to update or add to the session
 */
exports.updateSession = (sessionId, data) => {
    console.log(`Updating session ${sessionId}`, data);
    
    sessions[sessionId] = { 
        ...sessions[sessionId], 
        ...data,
        _expiry: Date.now() + SESSION_TIMEOUT
    };
};

/**
 * Clear a session
 * @param {string} sessionId - Either Econet transactionID or your custom sessionId
 */
exports.clearSession = (sessionId) => {
    console.log(`Clearing session ${sessionId}`);
    delete sessions[sessionId];
};

/**
 * Check if a specific operation has completed in a session
 * @param {string} sessionId - The session ID
 * @param {string} operationKey - The key to check for completion (e.g., 'registrationComplete')
 * @returns {boolean} Whether the operation has completed
 */
exports.checkOperationStatus = (sessionId, operationKey) => {
    const session = exports.getSession(sessionId);
    return Boolean(session[operationKey]);
};

/**
 * Get all active sessions
 * Useful for debugging
 * @returns {Object} All active sessions
 */
exports.getAllSessions = () => {
    // Filter out expired sessions
    const now = Date.now();
    return Object.entries(sessions)
        .filter(([_, session]) => session._expiry > now)
        .reduce((acc, [key, value]) => {
            acc[key] = value;
            return acc;
        }, {});
};

/**
 * Clean up expired sessions
 * Can be called periodically to free memory
 */
exports.cleanupSessions = () => {
    const now = Date.now();
    const initialCount = Object.keys(sessions).length;
    
    Object.keys(sessions).forEach(sessionId => {
        if (sessions[sessionId]._expiry < now) {
            delete sessions[sessionId];
        }
    });
    
    const finalCount = Object.keys(sessions).length;
    console.log(`Session cleanup: removed ${initialCount - finalCount} expired sessions`);
};
