const AT = require('africastalking');
require('dotenv').config();

const africastalking = AT({
    apiKey: process.env.AT_API_KEY,
    username: process.env.AT_USERNAME
});

module.exports = africastalking;

