const xml2js = require('xml2js');

/**
 * Parse XML request from Econet USSD Gateway
 * @param {string} xmlString - XML request body from Econet
 * @returns {Object} Parsed request data
 */
exports.parseRequest = async (xmlString) => {
    try {
        const parser = new xml2js.Parser({ explicitArray: false });
        const result = await parser.parseStringPromise(xmlString);
        
        if (!result.messageRequest) {
            throw new Error('Invalid XML request format');
        }
        
        return {
            transactionTime: result.messageRequest.transactionTime,
            transactionID: result.messageRequest.transactionID,
            sourceNumber: result.messageRequest.sourceNumber,
            destinationNumber: result.messageRequest.destinationNumber,
            message: result.messageRequest.message || '',
            stage: result.messageRequest.stage,
            channel: result.messageRequest.channel
        };
    } catch (error) {
        console.error('Error parsing Econet USSD request:', error);
        throw error;
    }
};

/**
 * Format response for Econet USSD Gateway
 * @param {Object} responseData - Response data to format as XML
 * @returns {string} XML response
 */
exports.formatResponse = (responseData) => {
    try {
        // Set default values if not provided
        const data = {
            transactionTime: responseData.transactionTime || new Date().toISOString(),
            transactionID: responseData.transactionID || '00000000',
            sourceNumber: responseData.sourceNumber || '12345',
            destinationNumber: responseData.destinationNumber || '0000000000',
            message: responseData.message || '',
            stage: responseData.stage || 'PENDING',
            channel: responseData.channel || 'USSD',
            applicationTransactionID: responseData.applicationTransactionID || `APP.${Date.now()}`,
            transactionType: responseData.transactionType || 'MENU_PROCESSING'
        };

        // Format response object according to Econet schema
        const responseObj = {
            messageResponse: data
        };

        // Convert to XML
        const builder = new xml2js.Builder({ headless: true });
        return builder.buildObject(responseObj);
    } catch (error) {
        console.error('Error formatting Econet USSD response:', error);
        throw error;
    }
};

/**
 * Format an error response
 * @param {Error} error - The error that occurred
 * @param {Object} requestData - Original request data if available
 * @returns {string} XML error response
 */
exports.formatErrorResponse = (error, requestData = {}) => {
    try {
        const errorResponse = {
            messageResponse: {
                transactionTime: new Date().toISOString(),
                transactionID: requestData.transactionID || '00000000',
                sourceNumber: requestData.destinationNumber || '12345',
                destinationNumber: requestData.sourceNumber || '0000000000',
                message: 'System error. Please try again later.',
                stage: 'COMPLETE',
                channel: 'USSD',
                applicationTransactionID: requestData.applicationTransactionID || `APP.${Date.now()}`,
                transactionType: 'SYSTEM_ERROR'
            }
        };
        
        const builder = new xml2js.Builder({ headless: true });
        return builder.buildObject(errorResponse);
    } catch (formatError) {
        console.error('Error formatting error response:', formatError);
        return '<messageResponse><message>System error</message></messageResponse>';
    }
};