const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Agronomist = require('../models/Agronomist');
const sessionManager = require('../utils/sessionManager');
const smsHelper = require('../utils/smsHelper');
const xml2js = require('xml2js');
const axios = require('axios');
const PAYMENT_SERVICE_URL = 'https://seedco-payment-service.onrender.com';
const { initiatePayment, checkPaymentStatus } = require('../utils/paymentServiceHelper');
const { generateUniqueAccountNumber } = require('../utils/accountGenerator');

// Function to communicate with payment service
async function communicateWithPaymentService(endpoint, data) {
  try {
    const response = await axios.post(`${PAYMENT_SERVICE_URL}/${endpoint}`, data);
    return response.data;
  } catch (error) {
    console.error('Payment service error:', error.message);
    return { success: false, error: error.message };
  }
}

// Helper function to paginate products (5 per page)
function paginateProducts(products, page = 1, perPage = 5) {
    const startIndex = (page - 1) * perPage;
    const endIndex = startIndex + perPage;
    const paginatedProducts = products.slice(startIndex, endIndex);
    const hasMore = endIndex < products.length;
    const totalPages = Math.ceil(products.length / perPage);
    
    return {
        products: paginatedProducts,
        hasMore,
        currentPage: page,
        totalPages,
        totalProducts: products.length
    };
}

// Helper function to build product list display
function buildProductListDisplay(paginatedData, title = 'Select maize product:') {
    let productList = `${title}\n`;
    
    // Show products (numbered 1-5 based on what's available on current page)
    paginatedData.products.forEach((product, index) => {
        productList += `${index + 1}. ${product.name} - $${product.price}\n`;
    });
    
    // Calculate next available option number
    const nextOptionNumber = paginatedData.products.length + 1;
    
    // Add pagination and navigation options
    if (paginatedData.hasMore) {
        productList += `${nextOptionNumber}. More products (Page ${paginatedData.currentPage}/${paginatedData.totalPages})\n`;
        productList += `${nextOptionNumber + 1}. Back to Main Menu`;
    } else {
        productList += `${nextOptionNumber}. Back to Main Menu`;
    }
    
    return productList;
}
function handleProductSelection(input, session, transactionID, step) {
    const choice = parseInt(input);
    const currentPage = session.currentProductPage || 1;
    const paginatedData = paginateProducts(session.products, currentPage);
    
    // Calculate option numbers dynamically
    const moreProductsOption = paginatedData.products.length + 1;
    const backToMenuOption = paginatedData.hasMore ? moreProductsOption + 1 : moreProductsOption;
    
    if (choice >= 1 && choice <= paginatedData.products.length) {
        // Product selected
        const selectedProduct = paginatedData.products[choice - 1];
        return {
            success: true,
            action: 'product_selected',
            product: selectedProduct,
            nextStep: step === 'onboarding_product_selection' ? 'onboarding_product_quantity' : 'add_product_quantity'
        };
    } else if (choice === moreProductsOption && paginatedData.hasMore) {
        // More products
        const nextPage = currentPage + 1;
        const nextPaginatedData = paginateProducts(session.products, nextPage);
        const productList = buildProductListDisplay(nextPaginatedData, 
            step === 'onboarding_product_selection' ? 'Select maize product:' : 'Select maize seed product to add:');
        
        return {
            success: true,
            action: 'show_more',
            message: productList,
            nextPage: nextPage
        };
    } else if (choice === backToMenuOption) {
        // Back to main menu
        return {
            success: true,
            action: 'back_to_menu'
        };
    } else {
        return {
            success: false,
            message: 'Invalid selection. Please try again.'
        };
    }
}


/**
 * Handle USSD request from Econet Gateway
 * Adapted to work with Econet's XML format
 */
exports.handleUSSD = async (req, res) => {
    try {
        // Parse the incoming XML request
        const xmlData = req.body;
        const parser = new xml2js.Parser({ explicitArray: false });
        const result = await parser.parseStringPromise(xmlData);
        
        // Extract values from the XML
        const requestData = result.messageRequest;
        const transactionTime = requestData.transactionTime;
        const transactionID = requestData.transactionID;
        const sourceNumber = requestData.sourceNumber;
        const destinationNumber = requestData.destinationNumber;
        const message = requestData.message || '';
        const stage = requestData.stage;
        const channel = requestData.channel;
        
        console.log('USSD Request:', { 
            transactionID, 
            sourceNumber, 
            message, 
            stage 
        });

        // Use transactionID as session ID
        const session = sessionManager.getSession(transactionID);
        
        // Parse USSD input - this is compatible with your existing logic
        const text = message;
        const level = text ? text.split('*').length : 0;
        const input = text ? text.split('*') : [''];
        
        let responseMessage = '';
        let responseStage = 'PENDING'; // Default stage
        let transactionType = 'MENU_PROCESSING'; // Default transaction type
        let applicationTransactionID = session.applicationTransactionID || `APP.${Date.now()}`;

        // Your existing USSD logic - with minor adaptations
        switch (session.step) {
            case undefined:
                responseStage = 'FIRST';
                responseMessage = 'Welcome to SEEDCO\n1. Register\n2. Login\n3. Exit';
                sessionManager.updateSession(transactionID, { 
                    step: 'initial_menu',
                    applicationTransactionID
                });
                break;

            case 'initial_menu':
                switch(text) {
                    case '1':
                        responseMessage = 'Enter your National ID:';
                        sessionManager.updateSession(transactionID, { step: 'register_id' });
                        break;
                    case '2':
                        responseMessage = 'Enter your PIN:';
                        sessionManager.updateSession(transactionID, { step: 'login_pin' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Register\n2. Login\n3. Exit';
                }
                break;

            case 'register_id':
                sessionManager.updateSession(transactionID, { 
                    nationalId: input[level-1], 
                    step: 'register_name' 
                });
                responseMessage = 'Enter your full name:';
                break;

            case 'register_name':
                sessionManager.updateSession(transactionID, { 
                    fullName: input[level-1], 
                    step: 'register_district' 
                });
                responseMessage = 'Enter your district:';
                break;

            case 'register_district':
                sessionManager.updateSession(transactionID, { 
                    district: input[level-1], 
                    step: 'register_pin' 
                });
                responseMessage = 'Create your 4-digit PIN:';
                break;

            case 'register_pin':
                if (input[level-1].length !== 4 || isNaN(input[level-1])) {
                    responseMessage = 'Invalid PIN. Please enter 4 digits:';
                } else {
                    sessionManager.updateSession(transactionID, { 
                        pin: input[level-1], 
                        step: 'register_confirm_pin' 
                    });
                    responseMessage = 'Confirm your PIN:';
                }
                break;

            case 'register_confirm_pin':
                if (input[level-1] === session.pin) {
                    try {
                        // Check if phone number is already registered
                        const existingUser = await User.findOne({ phone: sourceNumber });
                        
                        if (existingUser) {
                            // Phone number already exists
                            responseMessage = 'This phone number is already registered.\n1. Login Instead\n2. Use Different Number\n3. Exit';
                            sessionManager.updateSession(transactionID, { step: 'phone_already_registered' });
                        } else {
                            // Generate unique account number
                            const accountNumber = await generateUniqueAccountNumber();
                            
                            // Store all the user data in the session for quick response
                            sessionManager.updateSession(transactionID, { 
                                step: 'creating_account',
                                accountData: {
                                    phone: sourceNumber,
                                    nationalId: session.nationalId,
                                    fullName: session.fullName,
                                    district: session.district,
                                    pin: session.pin,
                                    accountNumber: accountNumber
                                }
                            });
                            
                            // Send quick response with options to continue
                            responseMessage = `Creating your account...\nAccount Number: ${accountNumber}\n\n1. Check Status\n2. Back to Main Menu\n3. Exit`;
                            
                            // Process account creation in background
                            setTimeout(async () => {
                                try {
                                    // Create the user with the data from the session
                                    const newUser = await User.create({
                                        phone: sourceNumber,
                                        nationalId: session.nationalId,
                                        fullName: session.fullName,
                                        district: session.district,
                                        pin: session.pin,
                                        accountNumber: accountNumber,
                                        balance: 0,
                                        targetAmount: 0,
                                        selectedProducts: []
                                    });
                                    
                                    // Mark as complete when done and store the user ID
                                    sessionManager.updateSession(transactionID, { 
                                        registrationComplete: true,
                                        userId: newUser._id
                                    });
                                    
                                    // Send SMS notification with account number
                                   await smsHelper.sendSeedcoSMS(
                                    sourceNumber,
                                     `Welcome! Your account has been created successfully.\n\nAccount Number: ${accountNumber}\nName: ${session.fullName}\n\nDial *SEEDCO# to access your account.`,
                                     accountNumber
                                    );
                                } catch (error) {
                                    // Handle errors
                                    console.error('Registration error:', error);
                                    sessionManager.updateSession(transactionID, { 
                                        registrationError: error.message 
                                    });
                                }
                            }, 0);
                        }
                    } catch (error) {
                        // Handle immediate errors
                        responseMessage = 'Registration failed.\n1. Try Again\n2. Exit';
                        sessionManager.updateSession(transactionID, { step: 'registration_failed' });
                    }
                } else {
                    responseMessage = 'PINs do not match.\n1. Try Again\n2. Exit';
                    sessionManager.updateSession(transactionID, { step: 'registration_failed' });
                }
                break;

            case 'phone_already_registered':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter your PIN:';
                        sessionManager.updateSession(transactionID, { step: 'login_pin' });
                        break;
                    case '2':
                        responseMessage = 'Please dial *SEEDCO# from the new number you wish to register.';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Login Instead\n2. Use Different Number\n3. Exit';
                }
                break;
                        
            case 'creating_account':
                // Handle different options the user might select
                switch(input[level-1]) {
                    case '1': // Check status
                        if (sessionManager.checkOperationStatus(transactionID, 'registrationComplete')) {
                            // Registration completed
                            try {
                                // Find the newly created user
                                const user = await User.findOne({ phone: sourceNumber });
                                
                                if (!user) {
                                    throw new Error('User not found. Please try again.');
                                }
                                
                                // Update session with user ID if not already set
                                sessionManager.updateSession(transactionID, { 
                                    userId: user._id
                                });
                                
                                // Fetch products to display to the user with pagination
                                const products = await Product.find();
                                if (!products || products.length === 0) {
                                    responseMessage = 'No products available at the moment. Please try again later.\n1. Back to Main Menu\n2. Exit';
                                    sessionManager.updateSession(transactionID, { step: 'no_products_available' });
                                } else {
                                    const paginatedData = paginateProducts(products, 1);
                                    const productList = buildProductListDisplay(paginatedData, 'Registration successful! Select your first product:');
                                    
                                    responseMessage = productList;
                                    sessionManager.updateSession(transactionID, { 
                                        step: 'onboarding_product_selection',
                                        products: products,
                                        currentProductPage: 1
                                    });
                                }
                            } catch (error) {
                                console.error('Error fetching products:', error);
                                responseMessage = 'Error loading products. Please try again.\n1. Retry\n2. Exit';
                                sessionManager.updateSession(transactionID, { step: 'registration_failed' });
                            }
                        } else if (session.registrationError) {
                            // Registration failed
                            responseMessage = `Registration failed: ${session.registrationError}\n1. Try Again\n2. Exit`;
                            sessionManager.updateSession(transactionID, { step: 'registration_failed' });
                        } else {
                            // Still processing
                            responseMessage = 'Account creation still in progress.\n1. Check Status\n2. Back to Main Menu\n3. Exit';
                        }
                        break;
                    case '2': // Back to main menu
                        responseMessage = 'Main Menu:\n1. Register\n2. Login\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'initial_menu' });
                        break;
                    case '3': // Exit
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Check Status\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'registration_failed':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter your National ID:';
                        sessionManager.updateSession(transactionID, { step: 'register_id' });
                        break;
                    case '2':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Exit';
                }
                break;

case 'onboarding_product_selection':
    const onboardingResult = handleProductSelection(input[level-1], session, transactionID, 'onboarding_product_selection');
    
    if (onboardingResult.success) {
        switch(onboardingResult.action) {
            case 'product_selected':
                sessionManager.updateSession(transactionID, { 
                    step: onboardingResult.nextStep,
                    productId: onboardingResult.product._id,
                    productPrice: onboardingResult.product.price,
                    productName: onboardingResult.product.name
                });
                responseMessage = 'Enter quantity:';
                break;
            case 'show_more':
                sessionManager.updateSession(transactionID, { 
                    currentProductPage: onboardingResult.nextPage
                });
                responseMessage = onboardingResult.message;
                break;
            case 'back_to_menu':
                responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                sessionManager.updateSession(transactionID, { step: 'main_menu' });
                break;
        }
    } else {
        responseMessage = onboardingResult.message;
    }
    break;

            case 'invalid_onboarding_product':
                switch(input[level-1]) {
                    case '1':
                        const products = await Product.find();
                        const paginatedData = paginateProducts(products, 1);
                        const productList = buildProductListDisplay(paginatedData, 'Select maize seed product:');
                        
                        sessionManager.updateSession(transactionID, { 
                            step: 'onboarding_product_selection',
                            products: products,
                            currentProductPage: 1
                        });
                        responseMessage = productList;
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'onboarding_product_quantity':
                const quantity = parseInt(input[level-1]);
                if (isNaN(quantity) || quantity <= 0) {
                    responseMessage = 'Invalid quantity.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'invalid_onboarding_quantity' });
                } else {
                    try {
                        // Try to process synchronously first
                        const total = quantity * session.productPrice;
                        
                        // Find the user directly
                        const user = await User.findOne({ phone: sourceNumber });
                        
                        if (!user) {
                            throw new Error('User not found. Please try logging in again.');
                        }
                        
                        // Update user with selected product
                        user.selectedProducts = user.selectedProducts || [];
                        user.selectedProducts.push({
                            productId: session.productId,
                            name: session.productName,
                            price: session.productPrice,
                            quantity: quantity,
                            total: total
                        });
                        
                        // Update target amount
                        user.targetAmount = (user.targetAmount || 0) + total;
                        await user.save();
                        
                        // If we reach here, it completed successfully
                        responseMessage = `Product added successfully!\nCurrent target amount: $${user.targetAmount}\n\n1. Add Another Maize Seed Product\n2. Proceed to Main Menu`;
                        sessionManager.updateSession(transactionID, { 
                            step: 'onboarding_product_added',
                            targetAmount: user.targetAmount,
                            userId: user._id
                        });
                        
                    } catch (error) {
                        console.error('Add product error:', error);
                        responseMessage = 'Error adding product. Please try again.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { 
                            step: 'invalid_onboarding_quantity',
                            error: error.message
                        });
                    }
                }
                break;
            
            // New state to handle continuation after product add
            case 'adding_product':
                if (session.productAddComplete) {
                    responseMessage = `Product added successfully!\nCurrent target amount: $${session.targetAmount}\n\n1. Add Another Maize Seed Product\n2. Proceed to Main Menu`;
                    sessionManager.updateSession(transactionID, { step: 'onboarding_product_added' });
                } else {
                    responseMessage = 'Still adding your product. Please try again in a moment.\n1. Check Status\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'invalid_onboarding_quantity':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter quantity:';
                        sessionManager.updateSession(transactionID, { step: 'onboarding_product_quantity' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

case 'onboarding_product_added':
    switch(input[level-1]) {
        case '1':
            const products = await Product.find();
            const paginatedData = paginateProducts(products, 1);
            const productList = buildProductListDisplay(paginatedData, 'Select another product:');
            
            sessionManager.updateSession(transactionID, { 
                step: 'onboarding_product_selection',
                products: products,
                currentProductPage: 1
            });
            responseMessage = productList;
            break;
        case '2':
            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
            sessionManager.updateSession(transactionID, { step: 'main_menu' });
            break;
        default:
            responseMessage = 'Invalid choice\n1. Add Another Product\n2. Proceed to Main Menu';
    }
    break;

            // Modify login flow to go to the new main menu format
            case 'login_pin':
                try {
                    const user = await User.findOne({ phone: sourceNumber });
                    if (!user) {
                        responseMessage = 'User not found.\n1. Register\n2. Try Again\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'user_not_found' });
                    } else if (user.pin !== input[level-1]) {
                        responseMessage = 'Invalid PIN.\n1. Try Again\n2. Exit';
                        sessionManager.updateSession(transactionID, { step: 'invalid_pin' });
                    } else {
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { 
                            step: 'main_menu',
                            userId: user._id 
                        });
                    }
                } catch (error) {
                    console.error('Login Error:', error);
                    responseMessage = 'System error.\n1. Try Again\n2. Exit';
                    sessionManager.updateSession(transactionID, { step: 'login_error' });
                }
                break;

            case 'user_not_found':
            case 'login_error':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter your National ID:';
                        sessionManager.updateSession(transactionID, { step: 'register_id' });
                        break;
                    case '2':
                        responseMessage = 'Enter your PIN:';
                        sessionManager.updateSession(transactionID, { step: 'login_pin' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Register\n2. Try Again\n3. Exit';
                }
                break;

            case 'invalid_pin':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter your PIN:';
                        sessionManager.updateSession(transactionID, { step: 'login_pin' });
                        break;
                    case '2':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Exit';
                }
                break;

            // Updated main menu to include new options
            case 'main_menu':
                switch(input[level-1]) {
                    case '1': // Check Balance
                        const user = await User.findById(session.userId);
                        const remainingAmount = user.targetAmount - user.balance;
                        responseMessage = `Account: ${user.accountNumber}\nName: ${user.fullName}\nBalance: $${user.balance}\nTarget: $${user.targetAmount}\nRemaining: $${remainingAmount > 0 ? remainingAmount : 0}\n\n1. Back to Main Menu\n2. Exit`;
                        sessionManager.updateSession(transactionID, { step: 'post_balance_check' });
                        break;
                    case '2': // Top Up
                        responseMessage = 'Enter amount to top up:';
                        sessionManager.updateSession(transactionID, { step: 'topup_amount' });
                        break;
                   case '3': // Add More Products
    const products = await Product.find();
    if (!products || products.length === 0) {
        responseMessage = 'No products available at the moment.\n1. Back to Main Menu\n2. Exit';
        sessionManager.updateSession(transactionID, { step: 'no_products_available' });
    } else {
        const paginatedData = paginateProducts(products, 1);
        const productList = buildProductListDisplay(paginatedData, 'Select maize seed product to add:');
        
        sessionManager.updateSession(transactionID, { 
            step: 'add_more_products',
            products: products,
            currentProductPage: 1
        });
        responseMessage = productList;
    }
    break;
                    case '4': // Redeem Seeds
                        responseMessage = 'Enter shop code:';
                        sessionManager.updateSession(transactionID, { step: 'redeem_seeds_shop' });
                        break;
                    case '5': // Transaction History
                        const transactions = await Transaction.find({ userId: session.userId })
                            .sort({ date: -1 })
                            .limit(5);
                        let history = 'Recent Transactions:\n';
                        transactions.forEach(t => {
                            history += `${t.type}: $${t.amount} on ${t.date.toLocaleDateString()}\n`;
                        });
                        history += '\n1. Back to Main Menu\n2. Exit';
                        responseMessage = history;
                        sessionManager.updateSession(transactionID, { step: 'post_history' });
                        break;
                    case '6': // My Account
                        responseMessage = 'Account Management:\n1. Change PIN\n2. Update Profile\n3. View Details\n4. View Selected Products\n5. Back to Main Menu';
                        sessionManager.updateSession(transactionID, { step: 'account_management' });
                        break;
                    case '7': // Locate your Agronomist
                        responseMessage = 'Select your province:\n1. Harare\n2. Bulawayo\n3. Manicaland\n4. Mashonaland East\n5. Mashonaland West\n6. Mashonaland Central\n7. Masvingo\n8. Midlands\n9. Matabeleland North\n10. Matabeleland South';
                        sessionManager.updateSession(transactionID, { step: 'locate_agronomist_province' });
                        break;
                    case '8': // Exit
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                }
                break;
        
            case 'post_balance_check':
            case 'post_history':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '2':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                }
                break;

case 'add_more_products':
    const addResult = handleProductSelection(input[level-1], session, transactionID, 'add_more_products');
    
    if (addResult.success) {
        switch(addResult.action) {
            case 'product_selected':
                sessionManager.updateSession(transactionID, { 
                    step: addResult.nextStep,
                    productId: addResult.product._id,
                    productPrice: addResult.product.price,
                    productName: addResult.product.name
                });
                responseMessage = 'Enter quantity:';
                break;
            case 'show_more':
                sessionManager.updateSession(transactionID, { 
                    currentProductPage: addResult.nextPage
                });
                responseMessage = addResult.message;
                break;
            case 'back_to_menu':
                responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                sessionManager.updateSession(transactionID, { step: 'main_menu' });
                break;
        }
    } else {
        responseMessage = addResult.message;
    }
    break;

            case 'invalid_add_product':
                switch(input[level-1]) {
                    case '1':
                        const products = await Product.find();
                        const paginatedData = paginateProducts(products, 1);
                        const productList = buildProductListDisplay(paginatedData, 'Select maize seed product to add:');
                        
                        sessionManager.updateSession(transactionID, { 
                            step: 'add_more_products',
                            products: products,
                            currentProductPage: 1
                        });
                        responseMessage = productList;
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'add_product_quantity':
                const addQuantity = parseInt(input[level-1]);
                if (isNaN(addQuantity) || addQuantity <= 0) {
                    responseMessage = 'Invalid quantity.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'invalid_add_quantity' });
                } else {
                    const addTotal = addQuantity * session.productPrice;
                    
                    // Show confirmation with pricing details
                    responseMessage = `Confirm adding:\n${addQuantity} x ${session.productName}\nPrice: $${session.productPrice} each\nSubtotal: $${addTotal}\n\n1. Confirm\n2. Cancel`;
                    
                    sessionManager.updateSession(transactionID, { 
                        step: 'add_product_confirm',
                        quantity: addQuantity,
                        total: addTotal
                    });
                }
                break;

            // Add new step for product addition confirmation
            case 'add_product_confirm':
                if (input[level-1] === '1') {
                    try {
                        // Update user with selected product
                        const user = await User.findById(session.userId);
                        
                        // Check if product already exists in list
                        const existingProductIndex = user.selectedProducts.findIndex(
                            p => p.productId.toString() === session.productId.toString()
                        );
                        
                        if (existingProductIndex !== -1) {
                            // Update existing product
                            user.selectedProducts[existingProductIndex].quantity += session.quantity;
                            user.selectedProducts[existingProductIndex].total += session.total;
                        } else {
                            // Add new product
                            user.selectedProducts.push({
                                productId: session.productId,
                                name: session.productName,
                                price: session.productPrice,
                                quantity: session.quantity,
                                total: session.total
                            });
                        }
                        
                        // Update target amount
                        const oldTarget = user.targetAmount;
                        user.targetAmount += session.total;
                        await user.save();
                        
                        // Send SMS notification about updated target amount
                        await smsHelper.sendSeedcoSMS(
                            sourceNumber,
                            `Your target amount has been updated from $${oldTarget} to $${user.targetAmount}`,
                            user.accountNumber
                        );
                        
                        sessionManager.updateSession(transactionID, { 
                            step: 'add_product_success',
                            targetAmount: user.targetAmount
                        });
                        
                        responseMessage = `Product added successfully!\nCurrent target amount: $${user.targetAmount}\n\n1. Add Another Product\n2. Back to Main Menu\n3. Exit`;
                    } catch (error) {
                        console.error('Error adding product:', error);
                        responseMessage = 'Failed to add product. Please try again later.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'invalid_add_quantity' });
                    }
                } else if (input[level-1] === '2') {
                    responseMessage = 'Product addition cancelled.\n1. Select Different Product\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'product_cancelled' });
                } else {
                    responseMessage = 'Invalid selection\n1. Confirm\n2. Cancel';
                }
                break;

            // Add new state for product cancellation
            case 'product_cancelled':
                switch(input[level-1]) {
                    case '1':
                        const products = await Product.find();
                        const paginatedData = paginateProducts(products, 1);
                        const productList = buildProductListDisplay(paginatedData, 'Select maize seed product to add:');
                        
                        sessionManager.updateSession(transactionID, { 
                            step: 'add_more_products',
                            products: products,
                            currentProductPage: 1
                        });
                        responseMessage = productList;
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Select Different Product\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'invalid_add_quantity':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter quantity:';
                        sessionManager.updateSession(transactionID, { step: 'add_product_quantity' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

case 'add_product_success':
    switch(input[level-1]) {
        case '1':
            const products = await Product.find();
            const paginatedData = paginateProducts(products, 1);
            const productList = buildProductListDisplay(paginatedData, 'Select another product:');
            
            sessionManager.updateSession(transactionID, { 
                step: 'add_more_products',
                products: products,
                currentProductPage: 1
            });
            responseMessage = productList;
            break;
        case '2':
            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
            sessionManager.updateSession(transactionID, { step: 'main_menu' });
            break;
        case '3':
            responseMessage = 'Thank you for using SEEDCO';
            responseStage = 'COMPLETE';
            sessionManager.clearSession(transactionID);
            break;
        default:
            responseMessage = 'Invalid choice\n1. Add Another Product\n2. Back to Main Menu\n3. Exit';
    }
    break;

            case 'topup_amount':
                const amount = parseFloat(input[level-1]);
                if (isNaN(amount) || amount <= 0) {
                    responseMessage = 'Invalid amount.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'invalid_amount' });
                } else {
                    sessionManager.updateSession(transactionID, { step: 'topup_confirm', amount });
                    responseMessage = `Confirm Top-Up of $${amount}\n1. Confirm\n2. Cancel`;
                }
                break;

            case 'invalid_amount':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter amount to top up:';
                        sessionManager.updateSession(transactionID, { step: 'topup_amount' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'topup_confirm':
                if (input[level-1] === '1') {
                    // Generate a unique reference code
                    const reference = `SEEDCO-${Date.now()}`;
                    
                    // Create a pending transaction record first
                    const transaction = new Transaction({
                        userId: session.userId,
                        type: 'topup',
                        amount: session.amount,
                        reference: reference,
                        status: 'INITIATED',
                        phoneNumber: sourceNumber
                    });
                    await transaction.save();
                    
                    // Quick response to avoid USSD timeout
                    responseStage = 'COMPLETE';
                    responseMessage = 'Payment request initiated! Please check your phone for the payment prompt. You will receive an SMS once payment is processed.';
                    
                    // Process payment in background through the microservice
                    setTimeout(async () => {
                        try {
                            // Call the payment service - passing the userId as required by the controller
                            const paymentResponse = await initiatePayment(
                                sourceNumber,
                                parseFloat(session.amount),
                                reference,
                                session.userId, // This is the userId required by the controller
                                `http://41.173.198.83/api/payment-callback`
                            );
                            
                            console.log('Payment service response:', JSON.stringify(paymentResponse));
                            
                            if (paymentResponse.success) {
                                // The payment service itself creates and updates the transaction record
                                console.log('Payment initiated successfully, transaction ID:', paymentResponse.transactionId);
                            } else {
                                // Handle failed payment initialization
                                transaction.status = 'FAILED';
                                transaction.error = paymentResponse.error || 'Unknown error';
                                transaction.lastUpdateTime = new Date();
                                await transaction.save();
                                
                                // Send SMS about payment initiation error
                                await smsHelper.sendSMS(
                                    sourceNumber, 
                                    `Payment initiation failed: ${paymentResponse.error || 'System error'}. Please try again later.`
                                );
                            }
                        } catch (error) {
                            // Handle timeout and other errors
                            console.error('Payment initiation error:', error);
                            transaction.status = 'ERROR';
                            transaction.error = error.message;
                            transaction.lastUpdateTime = new Date();
                            await transaction.save();
                            
                            // Send error notification
                            await smsHelper.sendSMS(
                                sourceNumber, 
                                `We couldn't connect to the payment service. Please try again later.`
                            );
                        }
                    }, 0);
                    
                    // Clear the session since we're ending it
                    sessionManager.clearSession(transactionID);
                }
                else {
                    responseMessage = 'Top-Up Cancelled.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'topup_cancelled' });
                }
                break;

            case 'payment_initiated':
            case 'payment_waiting':
                switch(input[level-1]) {
                    case '1':
                        // Check transaction status
                        try {
                            const transaction = await Transaction.findById(session.transactionId);
                            
                            if (!transaction) {
                                responseMessage = 'Transaction record not found.\n1. Back to Main Menu\n2. Exit';
                                sessionManager.updateSession(transactionID, { step: 'post_topup' });
                                break;
                            }
                            
                            // Show current status without making external API call
                            let statusMessage = '';
                            
                            switch(transaction.status) {
                                case 'INITIATED':
                                    statusMessage = 'Payment is being initiated. Please wait and check again.';
                                    break;
                                case 'PENDING':
                                case 'PENDING SUBSCRIBER VALIDATION':
                                    statusMessage = 'Payment is pending. Please check your phone for EcoCash prompt and enter your PIN.';
                                    break;
                                case 'COMPLETED':
                                    statusMessage = `Payment of $${transaction.amount} was successful!`;
                                    
                                    // Update user balance if not already done
                                    if (!transaction.balanceUpdated) {
                                        try {
                                            const user = await User.findById(session.userId);
                                            user.balance += transaction.amount;
                                            await user.save();
                                            
                                            // Mark as updated
                                            transaction.balanceUpdated = true;
                                            await transaction.save();
                                            
                                            statusMessage += `\nYour new balance is $${user.balance}.`;
                                        } catch (error) {
                                            console.error('Error updating balance:', error);
                                        }
                                    }
                                    break;
                                case 'FAILED':
                                    statusMessage = `Payment failed: ${transaction.error || 'Unknown reason'}.`;
                                    break;
                                case 'ERROR':
                                    statusMessage = `Payment processing error: ${transaction.error || 'Unknown error'}.`;
                                    break;
                                default:
                                    statusMessage = `Payment status: ${transaction.status}`;
                            }
                            
                            responseMessage = `${statusMessage}\n\n1. Refresh Status\n2. Back to Main Menu\n3. Exit`;
                            sessionManager.updateSession(transactionID, { step: 'payment_status' });
                        } catch (error) {
                            console.error('Error checking status:', error);
                            responseMessage = 'Error checking payment status. Please try again later.\n1. Back to Main Menu\n2. Exit';
                            sessionManager.updateSession(transactionID, { step: 'post_topup' });
                        }
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Check Payment Status\n2. Back to Main Menu\n3. Exit';
                }
                break;
                
            case 'payment_status':
                switch(input[level-1]) {
                    case '1':
                        // Check with Payment Service for latest status
                        try {
                            const transaction = await Transaction.findById(session.transactionId);
                            
                            if (!transaction) {
                                responseMessage = 'Transaction details not found.\n1. Back to Main Menu\n2. Exit';
                                sessionManager.updateSession(transactionID, { step: 'post_topup' });
                                break;
                            }
                            
                            // Check if the transaction is already completed
                            if (transaction.status === 'COMPLETED' || transaction.balanceUpdated) {
                                // Get user's updated balance
                                const user = await User.findById(transaction.userId);
                                const currentBalance = user ? user.balance : 0;
                                
                                responseMessage = `Payment of $${transaction.amount} was successful!\nYour balance is $${currentBalance.toFixed(2)}.\n\n1. Back to Main Menu\n2. Exit`;
                                sessionManager.updateSession(transactionID, { step: 'post_topup' });
                                break;
                            }
                            
                            // Quick response to avoid USSD timeout
                            responseMessage = 'Checking payment status...\nThis may take a moment.\nPlease try checking again in a few seconds.\n\n1. Refresh Status\n2. Back to Main Menu\n3. Exit';
                            sessionManager.updateSession(transactionID, { step: 'payment_status' });
                            
                            // Trigger background status check via the payment service
                            const paymentStatus = await checkPaymentStatus(transaction._id);
                            
                            if (paymentStatus.success) {
                                transaction.status = paymentStatus.status;
                                transaction.lastUpdateTime = new Date();
                                await transaction.save();
                            }
                        } catch (error) {
                            console.error('Error refreshing status:', error);
                        }
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Refresh Status\n2. Back to Main Menu\n3. Exit';
                }
                break;         
            
            case 'post_topup':
            case 'topup_failed':
            case 'topup_cancelled':
                switch(input[level-1]) {
                    case '1':
                        if (session.step === 'post_topup') {
                            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                            sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        } else {
                            responseMessage = 'Enter amount to top up:';
                            sessionManager.updateSession(transactionID, { step: 'topup_amount' });
                        }
                        break;
                    case '2':
                        if (session.step === 'post_topup') {
                            responseMessage = 'Thank you for using SEEDCO';
                            responseStage = 'COMPLETE';
                            sessionManager.clearSession(transactionID);
                        } else {
                            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                            sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        }
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        if (session.step === 'post_topup') {
                            responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                        } else {
                            responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        }
                }
                break;

            case 'redeem_seeds_shop':
                const shop = await Shop.findOne({ shopCode: input[level-1] });
                if (!shop) {
                    responseMessage = 'Invalid shop code.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'invalid_shop' });
                } else {
                    const user = await User.findById(session.userId);
                    
                    if (user.balance < user.targetAmount) {
                        const remaining = user.targetAmount - user.balance;
                        responseMessage = `Insufficient balance. You still need $${remaining} to reach your target amount.\n1. Top Up\n2. Back to Main Menu\n3. Exit`;
                        sessionManager.updateSession(transactionID, { step: 'insufficient_balance_redeem' });
                    } else {
                        // Show products for redemption with shop context
                        let productList = `Redemption at: ${shop.name}, ${shop.location}\n\nYour selected products:\n`;
                        user.selectedProducts.forEach((product, index) => {
                            productList += `${index + 1}. ${product.name} (${product.quantity})\n`;
                        });
                        
                        // Add a confirmation step before PIN entry
                        responseMessage = `${productList}\nTotal value: $${user.targetAmount}\n\n1. Confirm Redemption\n2. Cancel`;
                        
                        sessionManager.updateSession(transactionID, { 
                            step: 'redemption_confirmation',
                            shopId: shop._id,
                            shopName: shop.name,
                            shopLocation: shop.location
                        });
                    }
                }
                break;

            // Add new step for redemption confirmation
            case 'redemption_confirmation':
                if (input[level-1] === '1') {
                    // User confirms the redemption
                    responseMessage = `You are about to redeem seeds worth $${await getUserTargetAmount(session.userId)} at ${session.shopName}.\n\nEnter PIN to authorize:`;
                    sessionManager.updateSession(transactionID, { step: 'redeem_seeds_confirm' });
                } else if (input[level-1] === '2') {
                    // User cancels the redemption
                    responseMessage = 'Redemption cancelled.\n1. Back to Main Menu\n2. Exit';
                    sessionManager.updateSession(transactionID, { step: 'redemption_cancelled' });
                } else {
                    responseMessage = 'Invalid selection\n1. Confirm Redemption\n2. Cancel';
                }
                break;

            case 'invalid_shop':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter shop code:';
                        sessionManager.updateSession(transactionID, { step: 'redeem_seeds_shop' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;
                
            case 'insufficient_balance':
            case 'insufficient_balance_redeem':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter amount to top up:';
                        sessionManager.updateSession(transactionID, { step: 'topup_amount' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Top Up\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'redeem_seeds_confirm':
                const redeemer = await User.findById(session.userId);
                if (input[level-1] !== redeemer.pin) {
                    responseMessage = 'Invalid PIN.\n1. Try Again\n2. Cancel Redemption\n3. Back to Main Menu';
                    sessionManager.updateSession(transactionID, { step: 'invalid_redemption_pin' });
                } else {
                    // Quick response first
                    responseMessage = 'Processing your redemption... You will receive an SMS confirmation shortly.';
                    sessionManager.updateSession(transactionID, { 
                        step: 'processing_redemption',
                        redemptionAmount: redeemer.targetAmount
                    });
                    
                    // Process in background
                    setTimeout(async () => {
                        try {
                            // Create redemption transaction
                            const redemptionTransaction = new Transaction({
                                userId: session.userId,
                                type: 'redemption',
                                amount: redeemer.targetAmount,
                                shopId: session.shopId,
                                status: 'COMPLETED',
                                transactionID: transactionID,
                                applicationTransactionID: applicationTransactionID
                            });
                            await redemptionTransaction.save();
                            
                            // Reset user balance and target amount
                            redeemer.balance = 0;
                            redeemer.targetAmount = 0;
                            redeemer.selectedProducts = [];
                            await redeemer.save();
                            
                            // Send notification
                            await smsHelper.sendSMS(
                                sourceNumber,
                                `Seeds redemption successful! Thank you for your purchase at SEEDCO. Visit again soon.`
                            );
                            
                            sessionManager.updateSession(transactionID, { 
                                step: 'post_redemption',
                                redemptionComplete: true
                            });
                        } catch (error) {
                            console.error('Redemption error:', error);
                            sessionManager.updateSession(transactionID, { 
                                step: 'redemption_error',
                                error: error.message 
                            });
                        }
                    }, 0);
                }
                break;

            case 'processing_redemption':
                if (session.redemptionComplete) {
                    responseMessage = 'Redemption successful! Your seeds are ready for collection.\n1. Back to Main Menu\n2. Exit';
                    sessionManager.updateSession(transactionID, { step: 'post_redemption' });
                } else {
                    responseMessage = 'Your redemption is still being processed. Please check back shortly or wait for an SMS confirmation.\n1. Check Status\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'invalid_redemption_pin':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Enter PIN to confirm redemption:';
                        sessionManager.updateSession(transactionID, { step: 'redeem_seeds_confirm' });
                        break;
                    case '2':
                        responseMessage = 'Redemption cancelled.\n1. Back to Main Menu\n2. Exit';
                        sessionManager.updateSession(transactionID, { step: 'redemption_cancelled' });
                        break;
                    case '3':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID,{ step: 'main_menu' });
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Cancel Redemption\n3. Back to Main Menu';
                }
                break;

            case 'post_redemption':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '2':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                }
                break;

            case 'redemption_cancelled':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '2':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                }
                break;

            case 'locate_agronomist_province':
                const provinces = [
                    'Harare', 'Bulawayo', 'Manicaland', 'Mashonaland East', 
                    'Mashonaland West', 'Mashonaland Central', 'Masvingo', 
                    'Midlands', 'Matabeleland North', 'Matabeleland South'
                ];
                
                const provinceIndex = parseInt(input[level-1]) - 1;
                if (provinceIndex < 0 || provinceIndex >= provinces.length) {
                    responseMessage = 'Invalid selection.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    sessionManager.updateSession(transactionID, { step: 'invalid_province' });
                } else {
                    const province = provinces[provinceIndex];
                    
                    try {
                        // Fetch agronomists from database for the selected province
                        const agronomists = await Agronomist.find({ 
                            province: province,
                            active: true 
                        }).sort({ name: 1 });
                        
                        if (!agronomists || agronomists.length === 0) {
                            responseMessage = `No agronomists available in ${province} at the moment.\n1. Select Different Province\n2. Back to Main Menu\n3. Exit`;
                            sessionManager.updateSession(transactionID, { step: 'no_agronomists_available' });
                        } else {
                            let agronomistList = `Agronomists in ${province}:\n`;
                            
                            // Show up to 5 agronomists with pagination if needed
                            const displayCount = Math.min(5, agronomists.length);
                            for (let i = 0; i < displayCount; i++) {
                                const agr = agronomists[i];
                                agronomistList += `${i + 1}. ${agr.name} - ${agr.phone}\n`;
                                if (agr.specialization) {
                                    agronomistList += `   Specialization: ${agr.specialization}\n`;
                                }
                            }
                            
                            // Add navigation options
                            if (agronomists.length > 5) {
                                agronomistList += `6. More agronomists\n`;
                                agronomistList += `7. Back to Main Menu\n8. Exit`;
                                sessionManager.updateSession(transactionID, { 
                                    step: 'agronomist_list_paginated',
                                    agronomists: agronomists,
                                    currentAgronomistPage: 1,
                                    province: province
                                });
                            } else {
                                agronomistList += `\n${displayCount + 1}. Back to Main Menu\n${displayCount + 2}. Exit`;
                                sessionManager.updateSession(transactionID, { 
                                    step: 'agronomist_list',
                                    agronomistCount: displayCount
                                });
                            }
                            
                            responseMessage = agronomistList;
                        }
                    } catch (error) {
                        console.error('Error fetching agronomists:', error);
                        responseMessage = 'Error loading agronomist data.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'agronomist_error' });
                    }
                }
                break;

            case 'agronomist_list_paginated':
                const agrChoice = parseInt(input[level-1]);
                const currentAgrPage = session.currentAgronomistPage || 1;
                const allAgronomists = session.agronomists || [];
                const startIndex = (currentAgrPage - 1) * 5;
                const currentPageAgronomists = allAgronomists.slice(startIndex, startIndex + 5);
                
                if (agrChoice >= 1 && agrChoice <= 5 && agrChoice <= currentPageAgronomists.length) {
                    // Selected an agronomist - show details
                    const selectedAgronomist = currentPageAgronomists[agrChoice - 1];
                    let details = `Agronomist Details:\n`;
                    details += `Name: ${selectedAgronomist.name}\n`;
                    details += `Phone: ${selectedAgronomist.phone}\n`;
                    details += `Province: ${selectedAgronomist.province}\n`;
                    if (selectedAgronomist.specialization) {
                        details += `Specialization: ${selectedAgronomist.specialization}\n`;
                    }
                    details += `\n1. Back to List\n2. Main Menu\n3. Exit`;
                    
                    responseMessage = details;
                    sessionManager.updateSession(transactionID, { step: 'agronomist_details' });
                } else if (agrChoice === 6 && allAgronomists.length > (currentAgrPage * 5)) {
                    // Show more agronomists
                    const nextPage = currentAgrPage + 1;
                    const nextStartIndex = (nextPage - 1) * 5;
                    const nextPageAgronomists = allAgronomists.slice(nextStartIndex, nextStartIndex + 5);
                    
                    let agronomistList = `Agronomists in ${session.province} (Page ${nextPage}):\n`;
                    for (let i = 0; i < nextPageAgronomists.length; i++) {
                        const agr = nextPageAgronomists[i];
                        agronomistList += `${i + 1}. ${agr.name} - ${agr.phone}\n`;
                        if (agr.specialization) {
                            agronomistList += `   Specialization: ${agr.specialization}\n`;
                        }
                    }
                    
                    // Add navigation
                    if (allAgronomists.length > (nextPage * 5)) {
                        agronomistList += `6. More agronomists\n`;
                    }
                    agronomistList += `7. Back to Main Menu\n8. Exit`;
                    
                    sessionManager.updateSession(transactionID, { 
                        currentAgronomistPage: nextPage
                    });
                    responseMessage = agronomistList;
                } else if (agrChoice === 7) {
                    // Back to main menu
                    responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                    sessionManager.updateSession(transactionID, { step: 'main_menu' });
                } else if (agrChoice === 8) {
                    // Exit
                    responseMessage = 'Thank you for using SEEDCO';
                    responseStage = 'COMPLETE';
                    sessionManager.clearSession(transactionID);
                } else {
                    responseMessage = 'Invalid selection. Please try again.';
                }
                break;

            case 'agronomist_details':
                switch(input[level-1]) {
                    case '1':
                        // Back to agronomist list
                        responseMessage = 'Select your province:\n1. Harare\n2. Bulawayo\n3. Manicaland\n4. Mashonaland East\n5. Mashonaland West\n6. Mashonaland Central\n7. Masvingo\n8. Midlands\n9. Matabeleland North\n10. Matabeleland South';
                        sessionManager.updateSession(transactionID, { step: 'locate_agronomist_province' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Back to List\n2. Main Menu\n3. Exit';
                }
                break;

            case 'no_agronomists_available':
            case 'agronomist_error':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Select your province:\n1. Harare\n2. Bulawayo\n3. Manicaland\n4. Mashonaland East\n5. Mashonaland West\n6. Mashonaland Central\n7. Masvingo\n8. Midlands\n9. Matabeleland North\n10. Matabeleland South';
                        sessionManager.updateSession(transactionID, { step: 'locate_agronomist_province' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'invalid_province':
                switch(input[level-1]) {
                    case '1':
                        responseMessage = 'Select your province:\n1. Harare\n2. Bulawayo\n3. Manicaland\n4. Mashonaland East\n5. Mashonaland West\n6. Mashonaland Central\n7. Masvingo\n8. Midlands\n9. Matabeleland North\n10. Matabeleland South';
                        sessionManager.updateSession(transactionID, { step: 'locate_agronomist_province' });
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                }
                break;

            case 'agronomist_list':
                const agronomistCount = session.agronomistCount || 1;
                switch(input[level-1]) {
                    case String(agronomistCount + 1):
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case String(agronomistCount + 2):
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                }
                break;
            
            // Account Management section
            case 'account_management':
                switch(input[level-1]) {
                    case '1': // Change PIN
                        responseMessage = 'Enter current PIN:';
                        sessionManager.updateSession(transactionID, { step: 'change_pin_current' });
                        break;
                    case '2': // Update Profile
                        responseMessage = 'Select field to update:\n1. Name\n2. District\n3. Back';
                        sessionManager.updateSession(transactionID, { step: 'update_profile_select' });
                        break;
                    case '3': // View Details
                      const userDetails = await User.findById(session.userId);
                      responseMessage = `Your Details:\nAccount: ${userDetails.accountNumber}\nName: ${userDetails.fullName}\nPhone: ${userDetails.phone}\nDistrict: ${userDetails.district}\n\n1. Back to Main Menu\n2. Exit`;
                      sessionManager.updateSession(transactionID, { step: 'view_details' });
                      break;
                    case '4': // View Selected Products
                        const userProducts = await User.findById(session.userId);
                        
                        if (userProducts.selectedProducts.length === 0) {
                            responseMessage = 'You have no products selected.\n1. Add Products\n2. Back to Main Menu\n3. Exit';
                            sessionManager.updateSession(transactionID, { step: 'no_products' });
                        } else {
                            let productsList = 'Your Selected Products:\n';
                            userProducts.selectedProducts.forEach((product, index) => {
                                productsList += `${index + 1}. ${product.name} (${product.quantity}) - $${product.total}\n`;
                            });
                            productsList += `\nTotal: $${userProducts.targetAmount}\n1. Add More Products\n2. Back to Main Menu\n3. Exit`;
                            
                            responseMessage = productsList;
                            sessionManager.updateSession(transactionID, { step: 'view_products' });
                        }
                        break;
                    case '5': // Back to main menu
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    default:
                        responseMessage = 'Invalid choice\n1. Change PIN\n2. Update Profile\n3. View Details\n4. View Selected Products\n5. Back to Main Menu';
                }
                break;

            case 'no_products':
            case 'view_products':
                switch(input[level-1]) {
                    case '1':
                        if (session.step === 'no_products') {
                            const products = await Product.find();
                            const paginatedData = paginateProducts(products, 1);
                            const productList = buildProductListDisplay(paginatedData, 'Select maize product to add:');
                            
                            sessionManager.updateSession(transactionID, { 
                                step: 'add_more_products',
                                products: products,
                                currentProductPage: 1
                            });
                            responseMessage = productList;
                        } else {
                            const products = await Product.find();
                            const paginatedData = paginateProducts(products, 1);
                            const productList = buildProductListDisplay(paginatedData, 'Select another product:');
                            
                            sessionManager.updateSession(transactionID, { 
                                step: 'add_more_products',
                                products: products,
                                currentProductPage: 1
                            });
                            responseMessage = productList;
                        }
                        break;
                    case '2':
                        responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                        sessionManager.updateSession(transactionID, { step: 'main_menu' });
                        break;
                    case '3':
                        responseMessage = 'Thank you for using SEEDCO';
                        responseStage = 'COMPLETE';
                        sessionManager.clearSession(transactionID);
                        break;
                        default:
                            if (session.step === 'no_products') {
                                responseMessage = 'Invalid choice\n1. Add Products\n2. Back to Main Menu\n3. Exit';
                            } else {
                                responseMessage = 'Invalid choice\n1. Add More Products\n2. Back to Main Menu\n3. Exit';
                            }
                    }
                    break;
     
                case 'view_details':
                    switch(input[level-1]) {
                        case '1':
                            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                            sessionManager.updateSession(transactionID, { step: 'main_menu' });
                            break;
                        case '2':
                            responseMessage = 'Thank you for using SEEDCO';
                            responseStage = 'COMPLETE';
                            sessionManager.clearSession(transactionID);
                            break;
                        default:
                            responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                    }
                    break;
     
                case 'change_pin_current':
                    const userPin = await User.findById(session.userId);
                    if (input[level-1] !== userPin.pin) {
                        responseMessage = 'Invalid current PIN.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'invalid_current_pin' });
                    } else {
                        responseMessage = 'Enter new PIN:';
                        sessionManager.updateSession(transactionID, { step: 'change_pin_new' });
                    }
                    break;
     
                case 'invalid_current_pin':
                    switch(input[level-1]) {
                        case '1':
                            responseMessage = 'Enter current PIN:';
                            sessionManager.updateSession(transactionID, { step: 'change_pin_current' });
                            break;
                        case '2':
                            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                            sessionManager.updateSession(transactionID, { step: 'main_menu' });
                            break;
                        case '3':
                            responseMessage = 'Thank you for using SEEDCO';
                            responseStage = 'COMPLETE';
                            sessionManager.clearSession(transactionID);
                            break;
                        default:
                            responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                    }
                    break;
     
                case 'change_pin_new':
                    if (input[level-1].length !== 4 || isNaN(input[level-1])) {
                        responseMessage = 'Invalid PIN. Please enter 4 digits:';
                    } else {
                        sessionManager.updateSession(transactionID, { 
                            newPin: input[level-1],
                            step: 'change_pin_confirm'
                        });
                        responseMessage = 'Confirm new PIN:';
                    }
                    break;
        
                case 'change_pin_confirm':
                    if (input[level-1] === session.newPin) {
                        const user = await User.findById(session.userId);
                        user.pin = session.newPin;
                        await user.save();
                        await smsHelper.sendSMS(sourceNumber, 'Your PIN has been changed successfully.');
                        responseMessage = 'PIN changed successfully.\n1. Back to Main Menu\n2. Exit';
                        sessionManager.updateSession(transactionID, { step: 'pin_change_success' });
                    } else {
                        responseMessage = 'PINs do not match.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'pin_change_failed' });
                    }
                    break;
     
                case 'pin_change_success':
                case 'pin_change_failed':
                    switch(input[level-1]) {
                        case '1':
                            if (session.step === 'pin_change_failed') {
                                responseMessage = 'Enter new PIN:';
                                sessionManager.updateSession(transactionID, { step: 'change_pin_new' });
                            } else {
                                responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                                sessionManager.updateSession(transactionID, { step: 'main_menu' });
                            }
                            break;
                        case '2':
                            if (session.step === 'pin_change_failed') {
                                responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                                sessionManager.updateSession(transactionID, { step: 'main_menu' });
                            } else {
                                responseMessage = 'Thank you for using SEEDCO';
                                responseStage = 'COMPLETE';
                                sessionManager.clearSession(transactionID);
                            }
                            break;
                        case '3':
                            if (session.step === 'pin_change_failed') {
                                responseMessage = 'Thank you for using SEEDCO';
                                responseStage = 'COMPLETE';
                                sessionManager.clearSession(transactionID);
                            } else {
                                responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                            }
                            break;
                        default:
                            if (session.step === 'pin_change_success') {
                                responseMessage = 'Invalid choice\n1. Back to Main Menu\n2. Exit';
                            } else {
                                responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                            }
                    }
                    break;
     
                case 'update_profile_select':
                    switch(input[level-1]) {
                        case '1':
                            responseMessage = 'Enter new name:';
                            sessionManager.updateSession(transactionID, { 
                                step: 'update_name',
                                lastUpdateField: 'name'
                            });
                            break;
                        case '2':
                            responseMessage = 'Enter new district:';
                            sessionManager.updateSession(transactionID, { 
                                step: 'update_district',
                                lastUpdateField: 'district'
                            });
                            break;
                        case '3':
                            responseMessage = 'Account Management:\n1. Change PIN\n2. Update Profile\n3. View Details\n4. View Selected Products\n5. Back to Main Menu';
                            sessionManager.updateSession(transactionID, { step: 'account_management' });
                            break;
                        default:
                            responseMessage = 'Invalid choice\n1. Name\n2. District\n3. Back';
                    }
                    break;
     
                case 'update_name':
                    try {
                        const user = await User.findById(session.userId);
                        user.fullName = input[level-1];
                        await user.save();
                        await smsHelper.sendSMS(sourceNumber, 'Your name has been updated successfully.');
                        responseMessage = 'Name updated successfully.\n1. Update Other Details\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'update_success' });
                    } catch (error) {
                        console.error('Update Name Error:', error);
                        responseMessage = 'Failed to update name.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'update_failed' });
                    }
                    break;
     
                case 'update_district':
                    try {
                        const user = await User.findById(session.userId);
                        user.district = input[level-1];
                        await user.save();
                        await smsHelper.sendSMS(sourceNumber, 'Your district has been updated successfully.');
                        responseMessage = 'District updated successfully.\n1. Update Other Details\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'update_success' });
                    } catch (error) {
                        console.error('Update District Error:', error);
                        responseMessage = 'Failed to update district.\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                        sessionManager.updateSession(transactionID, { step: 'update_failed' });
                    }
                    break;
     
                case 'update_success':
                case 'update_failed':
                    switch(input[level-1]) {
                        case '1':
                            if (session.step === 'update_success') {
                                responseMessage = 'Select field to update:\n1. Name\n2. District\n3. Back';
                                sessionManager.updateSession(transactionID, { step: 'update_profile_select' });
                            } else {
                                if (session.lastUpdateField === 'name') {
                                    responseMessage = 'Enter new name:';
                                    sessionManager.updateSession(transactionID, { step: 'update_name' });
                                } else {
                                    responseMessage = 'Enter new district:';
                                    sessionManager.updateSession(transactionID, { step: 'update_district' });
                                }
                            }
                            break;
                        case '2':
                            responseMessage = 'Main Menu:\n1. Check Balance\n2. Top Up\n3. Add More Products\n4. Redeem Seeds\n5. Transaction History\n6. My Account\n7. Locate your Agronomist\n8. Exit';
                            sessionManager.updateSession(transactionID, { step: 'main_menu' });
                            break;
                        case '3':
                            responseMessage = 'Thank you for using SEEDCO';
                            responseStage = 'COMPLETE';
                            sessionManager.clearSession(transactionID);
                            break;
                        default:
                            if (session.step === 'update_success') {
                                responseMessage = 'Invalid choice\n1. Update Other Details\n2. Back to Main Menu\n3. Exit';
                            } else {
                                responseMessage = 'Invalid choice\n1. Try Again\n2. Back to Main Menu\n3. Exit';
                            }
                    }
                    break;
     
                default:
                    responseMessage = 'An error occurred. Please try again.';
                    responseStage = 'COMPLETE';
                    sessionManager.clearSession(transactionID);
            }

        // Format XML response according to Econet's requirements
        const responseObj = {
            messageResponse: {
                $: {
                    xmlns: 'http://econet.co.zw/intergration/messagingSchema'
                },
                transactionTime: new Date().toISOString(),
                transactionID: transactionID,
                sourceNumber: destinationNumber,
                destinationNumber: sourceNumber,
                message: responseMessage,
                stage: responseStage,
                channel: channel,
                applicationTransactionID: applicationTransactionID,
                transactionType: transactionType
            }
        };

        const builder = new xml2js.Builder({
            headless: true,
            renderOpts: { pretty: false },
            xmldec: { version: '1.0', encoding: 'UTF-8' }
        });

        const xmlResponse = builder.buildObject(responseObj);
        console.log('USSD Response:', { 
            transactionID, 
            responseMessage: responseMessage.substring(0, 100) + (responseMessage.length > 100 ? '...' : ''), 
            responseStage,
            transactionType
        });

        // Send XML response
        res.set('Content-Type', 'application/xml');
        res.send(xmlResponse);

        } catch (error) {
            console.error('USSD Processing Error:', error);
            
            // In case of error, send a graceful error response in the expected XML format
            const errorResponse = {
                messageResponse: {
                    $: {
                        xmlns: 'http://econet.co.zw/intergration/messagingSchema'
                    },
                    transactionTime: new Date().toISOString(),
                    transactionID: req.body.transactionID || '00000000',
                    sourceNumber: req.body.destinationNumber || '12345',
                    destinationNumber: req.body.sourceNumber || '0123456789',
                    message: 'System error. Please try again later.',
                    stage: 'COMPLETE',
                    channel: 'USSD',
                    applicationTransactionID: `APP.${Date.now()}`,
                    transactionType: 'SYSTEM_ERROR'
                }
            };

            const builder = new xml2js.Builder({
                headless: true,
                renderOpts: { pretty: false },
                xmldec: { version: '1.0', encoding: 'UTF-8' }
            });

            const xmlErrorResponse = builder.buildObject(errorResponse);

            res.set('Content-Type', 'application/xml');
            res.status(500).send(xmlErrorResponse);
        }
    };

// Helper function to get user target amount
async function getUserTargetAmount(userId) {
    try {
        const user = await User.findById(userId);
        return user ? user.targetAmount : 0;
    } catch (error) {
        console.error('Error getting target amount:', error);
        return 0;
    }
}

module.exports = exports;