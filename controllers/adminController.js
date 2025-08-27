const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Agronomist = require('../models/Agronomist');
const XLSX = require('xlsx');

/**
 * Get all registered users
 */
exports.getAllUsers = async (req, res) => {
    try {
        const users = await User.find().select('-pin'); // Hide PIN for security
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching users' });
    }
};

/**
 * Get user by phone number
 */
exports.getUserByPhone = async (req, res) => {
    try {
        const user = await User.findOne({ phone: req.params.phone }).select('-pin');
        if (!user) return res.status(404).json({ message: 'User not found' });

        res.json(user);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching user' });
    }
};

/**
 * Get all transactions
 */
// Add/update these methods in your adminController.js file

/**
 * Get all transactions with pagination and filtering
 */
exports.getAllTransactions = async (req, res) => {
    try {
        const { page = 1, limit = 50, type, status, startDate, endDate } = req.query;
        
        // Build query filters
        const filter = {};
        
        if (type && type !== 'all') {
            filter.type = type;
        }
        
        if (status && status !== 'all') {
            filter.status = status;
        }
        
        if (startDate && endDate) {
            filter.date = {
                $gte: new Date(startDate),
                $lte: new Date(endDate + 'T23:59:59.999Z')
            };
        }
        
        // Count total matching documents for pagination
        const total = await Transaction.countDocuments(filter);
        
        // Execute query with pagination
        const transactions = await Transaction.find(filter)
            .sort({ date: -1 })
            .skip((page - 1) * limit)
            .limit(Number(limit))
            .populate('userId', 'phone fullName')
            .populate('shopId', 'name location shopCode')
            .populate('productId', 'name price code');
        
        res.json({
            transactions,
            pagination: {
                total,
                page: Number(page),
                limit: Number(limit),
                pages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Error fetching transactions:', error);
        res.status(500).json({ message: 'Error fetching transactions' });
    }
};

/**
 * Get transactions by specific search criteria 
 */
exports.searchTransactions = async (req, res) => {
    try {
        const { query, field = 'all' } = req.query;
        
        if (!query) {
            return res.status(400).json({ message: 'Search query is required' });
        }
        
        let filter = {};
        
        // Build search filter based on field
        if (field === 'phone' || field === 'all') {
            const users = await User.find({ phone: { $regex: query, $options: 'i' } }).select('_id');
            const userIds = users.map(user => user._id);
            
            if (field === 'phone') {
                filter.userId = { $in: userIds };
            } else {
                filter.$or = [{ userId: { $in: userIds } }];
            }
        }
        
        if (field === 'reference' || field === 'all') {
            const referenceFilter = { reference: { $regex: query, $options: 'i' } };
            
            if (filter.$or) {
                filter.$or.push(referenceFilter);
            } else if (field === 'reference') {
                filter = referenceFilter;
            } else {
                filter.$or = [referenceFilter];
            }
        }
        
        // Execute search query
        const transactions = await Transaction.find(filter)
            .sort({ date: -1 })
            .limit(50)
            .populate('userId', 'phone fullName')
            .populate('shopId', 'name location shopCode')
            .populate('productId', 'name price code');
        
        res.json(transactions);
    } catch (error) {
        console.error('Transaction Search Error:', error);
        res.status(500).json({ message: 'Error searching transactions' });
    }
};

/**
 * Get transaction details by ID
 */
exports.getTransactionById = async (req, res) => {
    try {
        const transaction = await Transaction.findById(req.params.id)
            .populate('userId', '-pin')
            .populate('shopId')
            .populate('productId');
        
        if (!transaction) {
            return res.status(404).json({ message: 'Transaction not found' });
        }
        
        res.json(transaction);
    } catch (error) {
        console.error('Transaction Detail Error:', error);
        res.status(500).json({ message: 'Error fetching transaction details' });
    }
};

/**
 * Update transaction status
 */
exports.updateTransactionStatus = async (req, res) => {
    try {
        const { status } = req.body;
        
        if (!status) {
            return res.status(400).json({ message: 'Status is required' });
        }
        
        const validStatuses = ['PENDING', 'COMPLETED', 'FAILED', 'PENDING SUBSCRIBER VALIDATION'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: 'Invalid status value' });
        }
        
        const transaction = await Transaction.findByIdAndUpdate(
            req.params.id,
            { status },
            { new: true }
        );
        
        if (!transaction) {
            return res.status(404).json({ message: 'Transaction not found' });
        }
        
        // Handle special case when marking a topup as completed
        if (transaction.type === 'topup' && status === 'COMPLETED') {
            const user = await User.findById(transaction.userId);
            if (user) {
                user.balance += transaction.amount;
                await user.save();
            }
        }
        
        res.json(transaction);
    } catch (error) {
        console.error('Transaction Update Error:', error);
        res.status(500).json({ message: 'Error updating transaction status' });
    }
};
/**
 * Get transactions for a specific user
 */
exports.getUserTransactions = async (req, res) => {
    try {
        const transactions = await Transaction.find({ userId: req.params.userId });
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching transactions' });
    }
};

/**
 * Create a new shop
 */
exports.createShop = async (req, res) => {
    try {
        const { shopCode, name, location } = req.body;

        if (!shopCode || !name || !location) {
            return res.status(400).json({ message: 'All fields are required' });
        }

        const existingShop = await Shop.findOne({ shopCode });
        if (existingShop) {
            return res.status(400).json({ message: 'Shop code already exists' });
        }

        const shop = new Shop({ shopCode, name, location });
        await shop.save();

        res.status(201).json({ message: 'Shop created successfully', shop });
    } catch (error) {
        res.status(500).json({ message: 'Error creating shop' });
    }
};

/**
 * Get all shops
 */
exports.getAllShops = async (req, res) => {
    try {
        const shops = await Shop.find();
        res.json(shops);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching shops' });
    }
};

/**
 * Add a new product
 */
exports.addProduct = async (req, res) => {
    try {
        const { name, price, code, description, stock } = req.body;

        console.log('Add Product Request:', req.body); // Debug log

        // Validate required fields
        if (!name || !price || !code) {
            return res.status(400).json({ 
                message: 'Name, price, and code are required' 
            });
        }

        // Validate price
        if (isNaN(price) || Number(price) < 0) {
            return res.status(400).json({ 
                message: 'Valid price is required' 
            });
        }

        // Validate stock (default to 0 if not provided)
        const stockValue = stock !== undefined ? Number(stock) : 0;
        if (isNaN(stockValue) || stockValue < 0) {
            return res.status(400).json({ 
                message: 'Valid stock quantity is required' 
            });
        }

        // Check if product code already exists
        const existingProduct = await Product.findOne({ 
            code: code.toUpperCase() 
        });
        
        if (existingProduct) {
            return res.status(400).json({ 
                message: 'Product code already exists' 
            });
        }

        // Generate product code if needed (auto-increment)
        let productCode = code.toUpperCase();
        
        // Create the product
        const product = new Product({
            name: name.trim(),
            price: Number(price),
            code: productCode,
            description: description ? description.trim() : '',
            stock: stockValue
        });

        console.log('Creating product:', product); // Debug log

        await product.save();

        console.log('Product created successfully:', product._id); // Debug log

        res.status(201).json({ 
            message: 'Product added successfully', 
            product 
        });

    } catch (error) {
        console.error('Add Product Error:', error);
        
        // Handle MongoDB duplicate key error
        if (error.code === 11000) {
            const field = Object.keys(error.keyPattern)[0];
            return res.status(400).json({ 
                message: `${field} already exists` 
            });
        }
        
        // Handle validation errors
        if (error.name === 'ValidationError') {
            const messages = Object.values(error.errors).map(err => err.message);
            return res.status(400).json({ 
                message: messages.join(', ') 
            });
        }
        
        res.status(500).json({ 
            message: 'Error adding product',
            error: error.message 
        });
    }
};

/**
 * Get all products
 */
exports.getAllProducts = async (req, res) => {
    try {
        const products = await Product.find();
        res.json(products);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching products' });
    }
};

/**
 * Delete a user by phone number
 */
exports.deleteUser = async (req, res) => {
    try {
        const user = await User.findOneAndDelete({ phone: req.params.phone });

        if (!user) return res.status(404).json({ message: 'User not found' });

        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting user' });
    }
};

/**
 * Delete a shop
 */
exports.deleteShop = async (req, res) => {
    try {
        const shop = await Shop.findOneAndDelete({ shopCode: req.params.shopCode });

        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        res.json({ message: 'Shop deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting shop' });
    }
};
// Add a new function to see users by target amount
exports.getUsersByTargetAmount = async (req, res) => {
    try {
        const minAmount = parseFloat(req.query.min) || 0;
        const maxAmount = parseFloat(req.query.max) || Infinity;
        
        const users = await User.find({
            targetAmount: { $gte: minAmount, $lte: maxAmount }
        }).select('-pin');
        
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching users by target amount' });
    }
};

// Add a function to get redemption transactions
exports.getRedemptionTransactions = async (req, res) => {
    try {
        const redemptions = await Transaction.find({ type: 'redemption' })
            .populate('userId', 'phone fullName')
            .populate('shopId', 'name location')
            .sort({ date: -1 });
        
        res.json(redemptions);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching redemption transactions' });
    }
};
// exports.getDashboardStats = async (req, res) => {
//     try {
//         // Get overall statistics
//         const totalUsers = await User.countDocuments();
//         const totalShops = await Shop.countDocuments();
//         const totalProducts = await Product.countDocuments();
        
//         // Get transaction statistics
//         const topupTotal = await Transaction.aggregate([
//             { $match: { type: 'topup', status: 'completed' } },
//             { $group: { _id: null, total: { $sum: '$amount' } } }
//         ]);
        
//         const redemptionTotal = await Transaction.aggregate([
//             { $match: { type: 'redemption', status: 'completed' } },
//             { $group: { _id: null, total: { $sum: '$amount' } } }
//         ]);
        
//         // Get users with target amounts but not enough balance
//         const pendingUsers = await User.countDocuments({ 
//             $expr: { $gt: ['$targetAmount', '$balance'] }
//         });
        
//         // Get users ready for redemption
//         const readyForRedemptionUsers = await User.countDocuments({
//             $expr: { $lte: ['$targetAmount', '$balance'] },
//             targetAmount: { $gt: 0 }
//         });
        
//         res.json({
//             users: {
//                 total: totalUsers,
//                 pending: pendingUsers,
//                 readyForRedemption: readyForRedemptionUsers
//             },
//             shops: totalShops,
//             products: totalProducts,
//             transactions: {
//                 topupTotal: topupTotal.length > 0 ? topupTotal[0].total : 0,
//                 redemptionTotal: redemptionTotal.length > 0 ? redemptionTotal[0].total : 0
//             }
//         });
//     } catch (error) {
//         console.error('Dashboard Stats Error:', error);
//         res.status(500).json({ message: 'Error fetching dashboard statistics' });
//     }
// };
// Add these functions to your adminController.js file

/**
 * Add a new agronomist
 */
exports.addAgronomist = async (req, res) => {
    try {
        const { name, phone, province, specialization, active } = req.body;
        
        // Validate required fields
        if (!name || !phone || !province) {
            return res.status(400).json({ message: 'Name, phone, and province are required' });
        }
        
        // Check if phone number already exists
        const existingAgronomist = await Agronomist.findOne({ phone });
        if (existingAgronomist) {
            return res.status(400).json({ message: 'An agronomist with this phone number already exists' });
        }
        
        // Create new agronomist
        const agronomist = new Agronomist({
            name,
            phone,
            province,
            specialization: specialization || '',
            active: active !== undefined ? active : true
        });
        
        await agronomist.save();
        res.status(201).json({ message: 'Agronomist added successfully', agronomist });
    } catch (error) {
        console.error('Add Agronomist Error:', error);
        res.status(500).json({ message: 'Error adding agronomist' });
    }
};

/**
 * Get all agronomists with optional province filter
 */
exports.getAgronomists = async (req, res) => {
    try {
        const { province, active } = req.query;
        
        // Build filter object
        let filter = {};
        
        if (province) {
            filter.province = province;
        }
        
        if (active !== undefined) {
            filter.active = active === 'true';
        }
        
        const agronomists = await Agronomist.find(filter).sort({ name: 1 });
        res.json(agronomists);
    } catch (error) {
        console.error('Get Agronomists Error:', error);
        res.status(500).json({ message: 'Error fetching agronomists' });
    }
};

/**
 * Get agronomist by ID
 */
exports.getAgronomistById = async (req, res) => {
    try {
        const agronomist = await Agronomist.findById(req.params.id);
        
        if (!agronomist) {
            return res.status(404).json({ message: 'Agronomist not found' });
        }
        
        res.json(agronomist);
    } catch (error) {
        console.error('Get Agronomist Error:', error);
        res.status(500).json({ message: 'Error fetching agronomist' });
    }
};

/**
 * Update an agronomist
 */
exports.updateAgronomist = async (req, res) => {
    try {
        const { name, phone, province, specialization, active } = req.body;
        
        // Find the agronomist first
        const agronomist = await Agronomist.findById(req.params.id);
        
        if (!agronomist) {
            return res.status(404).json({ message: 'Agronomist not found' });
        }
        
        // Check if updating to a phone number that already exists
        if (phone !== agronomist.phone) {
            const existingAgronomist = await Agronomist.findOne({ phone });
            if (existingAgronomist) {
                return res.status(400).json({ message: 'An agronomist with this phone number already exists' });
            }
        }
        
        // Update fields
        if (name) agronomist.name = name;
        if (phone) agronomist.phone = phone;
        if (province) agronomist.province = province;
        if (specialization !== undefined) agronomist.specialization = specialization;
        if (active !== undefined) agronomist.active = active;
        
        await agronomist.save();
        res.json({ message: 'Agronomist updated successfully', agronomist });
    } catch (error) {
        console.error('Update Agronomist Error:', error);
        res.status(500).json({ message: 'Error updating agronomist' });
    }
};

/**
 * Delete an agronomist
 */
exports.deleteAgronomist = async (req, res) => {
    try {
        const agronomist = await Agronomist.findByIdAndDelete(req.params.id);
        
        if (!agronomist) {
            return res.status(404).json({ message: 'Agronomist not found' });
        }
        
        res.json({ message: 'Agronomist deleted successfully' });
    } catch (error) {
        console.error('Delete Agronomist Error:', error);
        res.status(500).json({ message: 'Error deleting agronomist' });
    }
};

/**
 * Update agronomist active status
 */
exports.updateAgronomistStatus = async (req, res) => {
    try {
        const { active } = req.body;
        
        if (active === undefined) {
            return res.status(400).json({ message: 'Active status is required' });
        }
        
        const agronomist = await Agronomist.findByIdAndUpdate(
            req.params.id,
            { active },
            { new: true }
        );
        
        if (!agronomist) {
            return res.status(404).json({ message: 'Agronomist not found' });
        }
        
        res.json({ message: 'Status updated successfully', agronomist });
    } catch (error) {
        console.error('Update Status Error:', error);
        res.status(500).json({ message: 'Error updating status' });
    }
};
exports.getUserByAccountNumber = async (req, res) => {
    try {
        const { accountNumber } = req.params;
        
        const user = await User.findOne({ accountNumber }).select('-pin');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json(user);
    } catch (error) {
        console.error('Error fetching user by account number:', error);
        res.status(500).json({ message: 'Error fetching user' });
    }
};
exports.getDashboardStats = async (req, res) => {
    try {
        // Get user stats
        const totalUsers = await User.countDocuments();
        const activeUsers = await User.countDocuments({ lastActive: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } }) || totalUsers;
        
        // Calculate user trend (month-over-month growth)
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        const userCountLastMonth = await User.countDocuments({ createdAt: { $lte: lastMonth } });
        const userTrend = userCountLastMonth > 0 
            ? Math.round(((totalUsers - userCountLastMonth) / userCountLastMonth) * 100) 
            : 0;
        
        // Get transaction counts and amounts
        const allTransactions = await Transaction.countDocuments();
        const topupTransactions = await Transaction.countDocuments({ type: 'topup' });
        const redemptionTransactions = await Transaction.countDocuments({ type: 'redemption' });
        
        // Get pending EcoCash transactions
        const pendingEcocashTransactions = await Transaction.countDocuments({ 
            type: 'topup', 
            status: 'PENDING SUBSCRIBER VALIDATION' 
        });
        
        // Get total transaction amounts
        const totalAmountResult = await Transaction.aggregate([
            { $match: { status: 'COMPLETED' } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const totalAmount = totalAmountResult.length > 0 ? totalAmountResult[0].total : 0;
        
        // Get total EcoCash amount
        const ecocashAmountResult = await Transaction.aggregate([
            { $match: { type: 'topup', status: 'COMPLETED' } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const totalEcocashAmount = ecocashAmountResult.length > 0 ? ecocashAmountResult[0].total : 0;
        
        // Get shop and product counts
        const totalShops = await Shop.countDocuments();
        const totalProducts = await Product.countDocuments();
        
        // Target amount metrics
        const pendingTargetUsers = await User.countDocuments({
            $expr: { $lt: ['$balance', '$targetAmount'] },
            targetAmount: { $gt: 0 }
        });
        
        const readyForRedemptionUsers = await User.countDocuments({
            $expr: { $gte: ['$balance', '$targetAmount'] },
            targetAmount: { $gt: 0 }
        });
        
        const targetAmountResult = await User.aggregate([
            { $group: { _id: null, total: { $sum: '$targetAmount' } } }
        ]);
        const totalTargetAmount = targetAmountResult.length > 0 ? targetAmountResult[0].total : 0;
        
        // Get recent transactions
        const recentTransactions = await Transaction.find()
            .sort({ date: -1 })
            .limit(10)
            .populate('userId', 'phone fullName')
            .populate('shopId', 'name location')
            .populate('productId', 'name price');
        
        res.json({
            totalUsers,
            activeUsers,
            userTrend,
            totalTransactions: allTransactions,
            totalEcocashTransactions: topupTransactions,
            pendingEcocashTransactions,
            totalAmount,
            totalEcocashAmount,
            totalShops,
            totalProducts,
            pendingTargetUsers,
            readyForRedemptionUsers,
            totalTargetAmount,
            redemptionCount: redemptionTransactions,
            recentTransactions
        });
    } catch (error) {
        console.error('Dashboard Stats Error:', error);
        res.status(500).json({ message: 'Error fetching dashboard statistics' });
    }
};

exports.getDashboardCharts = async (req, res) => {
    try {
        // Transaction data for the last 30 days
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        const transactionData = await Transaction.aggregate([
            {
                $match: {
                    date: { $gte: thirtyDaysAgo },
                    status: 'COMPLETED'
                }
            },
            {
                $group: {
                    _id: {
                        date: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
                        type: "$type"
                    },
                    amount: { $sum: "$amount" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { "_id.date": 1 } }
        ]);
        
        // Process data for chart format
        const dateMap = new Map();
        
        transactionData.forEach(item => {
            const date = item._id.date;
            const type = item._id.type;
            
            if (!dateMap.has(date)) {
                dateMap.set(date, {
                    date,
                    topupAmount: 0,
                    redemptionAmount: 0,
                    ecocashAmount: 0,
                    totalAmount: 0
                });
            }
            
            const entry = dateMap.get(date);
            
            if (type === 'topup') {
                entry.topupAmount = item.amount;
                entry.ecocashAmount = item.amount; // For backward compatibility
            } else if (type === 'redemption') {
                entry.redemptionAmount = item.amount;
            }
            
            entry.totalAmount += item.amount;
        });
        
        // Convert map to array
        const transactions = Array.from(dateMap.values());
        
        // Product popularity data
        const productPopularity = await User.aggregate([
            { $match: { "selectedProducts.0": { $exists: true } } },
            { $unwind: "$selectedProducts" },
            {
                $group: {
                    _id: "$selectedProducts.productId",
                    name: { $first: "$selectedProducts.name" },
                    count: { $sum: 1 },
                    totalQuantity: { $sum: "$selectedProducts.quantity" }
                }
            },
            { $sort: { totalQuantity: -1 } },
            { $limit: 10 }
        ]);
        
        res.json({
            transactions,
            productPopularity
        });
    } catch (error) {
        console.error('Dashboard Charts Error:', error);
        res.status(500).json({ message: 'Error fetching dashboard chart data' });
    }
};
exports.getSavingsReport = async (req, res) => {
    try {
        const users = await User.find()
            .select('fullName phone balance targetAmount selectedProducts');
        
        // Add progress calculation
        const savingsData = users.map(user => {
            const progress = user.targetAmount > 0 
                ? (user.balance / user.targetAmount) * 100 
                : 0;
            
            return {
                ...user.toJSON(),
                progress: Math.min(100, progress)
            };
        });
        
        res.json(savingsData);
    } catch (error) {
        console.error('Savings Report Error:', error);
        res.status(500).json({ message: 'Error fetching savings report' });
    }
};

/**
 * Get data for redemptions report
 */
exports.getRedemptionsReport = async (req, res) => {
    try {
        // Apply date filters if provided
        const query = { type: 'redemption' };
        if (req.query.startDate && req.query.endDate) {
            const startDate = new Date(req.query.startDate);
            const endDate = new Date(req.query.endDate);
            endDate.setHours(23, 59, 59, 999); // End of day
            
            query.date = { $gte: startDate, $lte: endDate };
        }
        
        // Get redemption transactions
        const redemptions = await Transaction.find(query)
            .populate('userId', 'fullName phone')
            .populate('shopId', 'name location')
            .sort({ date: -1 });
        
        // Get shop stats
        const shopStats = await Transaction.aggregate([
            { $match: { type: 'redemption' } },
            {
                $group: {
                    _id: "$shopId",
                    totalRedemptions: { $sum: 1 },
                    totalAmount: { $sum: "$amount" }
                }
            },
            {
                $lookup: {
                    from: 'shops',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'shop'
                }
            },
            { $unwind: "$shop" },
            { $sort: { totalRedemptions: -1 } }
        ]);
        
        res.json({
            redemptions,
            shopStats,
            totalRedemptions: redemptions.length
        });
    } catch (error) {
        console.error('Redemptions Report Error:', error);
        res.status(500).json({ message: 'Error fetching redemptions report' });
    }
};
// Add this method to your adminController.js file
exports.getTransactionStats = async (req, res) => {
    try {
        // Count various transaction types
        const totalCount = await Transaction.countDocuments();
        const ecocashCount = await Transaction.countDocuments({ type: 'topup' });
        const pendingEcocash = await Transaction.countDocuments({ 
            type: 'topup', 
            status: { $in: ['PENDING', 'PENDING SUBSCRIBER VALIDATION'] }
        });
        const completedEcocash = await Transaction.countDocuments({ 
            type: 'topup', 
            status: 'COMPLETED'
        });
        const failedEcocash = await Transaction.countDocuments({ 
            type: 'topup', 
            status: 'FAILED'
        });
        
        // Count redemptions
        const redemptionCount = await Transaction.countDocuments({ type: 'redemption' });
        
        // Calculate total amounts
        const totalAmountResult = await Transaction.aggregate([
            { $match: { status: 'COMPLETED' } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const totalAmount = totalAmountResult.length > 0 ? totalAmountResult[0].total : 0;
        
        // Calculate redemption amounts
        const redemptionAmountResult = await Transaction.aggregate([
            { $match: { type: 'redemption', status: 'COMPLETED' } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const redemptionAmount = redemptionAmountResult.length > 0 ? redemptionAmountResult[0].total : 0;
        
        res.json({
            totalCount,
            ecocashCount,
            pendingEcocash,
            completedEcocash,
            failedEcocash,
            redemptionCount,
            redemptionAmount,
            totalAmount
        });
    } catch (error) {
        console.error('Transaction Stats Error:', error);
        res.status(500).json({ message: 'Error fetching transaction statistics' });
    }
};
/**
 * Delete a product
 */
exports.deleteProduct = async (req, res) => {
    try {
        const product = await Product.findByIdAndDelete(req.params.id);

        if (!product) {
            return res.status(404).json({ message: 'Product not found' });
        }

        res.json({ message: 'Product deleted successfully' });
    } catch (error) {
        console.error('Delete Product Error:', error);
        res.status(500).json({ message: 'Error deleting product' });
    }
};

/**
 * Update a product
 */
exports.updateProduct = async (req, res) => {
    try {
        const { name, price, code, description, stock } = req.body;

        // Validate input
        if (!name || !price || !code) {
            return res.status(400).json({ message: 'Name, price, and code are required' });
        }

        if (isNaN(price) || price < 0) {
            return res.status(400).json({ message: 'Valid price is required' });
        }

        if (isNaN(stock) || stock < 0) {
            return res.status(400).json({ message: 'Valid stock quantity is required' });
        }

        // Check if code already exists for another product
        const existingProduct = await Product.findOne({ 
            code: code.toUpperCase(),
            _id: { $ne: req.params.id }
        });
        
        if (existingProduct) {
            return res.status(400).json({ message: 'Product code already exists' });
        }

        const product = await Product.findByIdAndUpdate(
            req.params.id,
            {
                name,
                price: Number(price),
                code: code.toUpperCase(),
                description: description || '',
                stock: Number(stock)
            },
            { new: true }
        );

        if (!product) {
            return res.status(404).json({ message: 'Product not found' });
        }

        res.json({ message: 'Product updated successfully', product });
    } catch (error) {
        console.error('Update Product Error:', error);
        
        if (error.code === 11000) {
            return res.status(400).json({ 
                message: 'Product code already exists' 
            });
        }
        
        res.status(500).json({ message: 'Error updating product' });
    }
};
/**
 * Export savings report to Excel
 */
exports.exportSavingsReport = async (req, res) => {
    try {
        // Get the same data as the regular savings report
        const users = await User.find()
            .select('fullName phone balance targetAmount selectedProducts createdAt');
        
        // Transform data for Excel
        const excelData = users.map(user => {
            const progress = user.targetAmount > 0 
                ? (user.balance / user.targetAmount) * 100 
                : 0;
            
            return {
                'Full Name': user.fullName,
                'Phone': user.phone,
                'Account Number': user.accountNumber || 'N/A',
                'Target Amount': user.targetAmount,
                'Current Balance': user.balance,
                'Progress (%)': Math.min(100, progress).toFixed(2),
                'Registration Date': user.createdAt ? user.createdAt.toISOString().split('T')[0] : 'N/A',
                'Products Count': user.selectedProducts ? user.selectedProducts.length : 0
            };
        });

        // Create workbook
        const workbook = XLSX.utils.book_new();
        const worksheet = XLSX.utils.json_to_sheet(excelData);
        
        // Add the worksheet to the workbook
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Savings Report');
        
        // Generate Excel file buffer
        const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        
        // Set headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=savings-report.xlsx');
        
        // Send the file
        res.send(excelBuffer);
        
    } catch (error) {
        console.error('Export Savings Report Error:', error);
        res.status(500).json({ message: 'Error exporting savings report' });
    }
};

/**
 * Export redemptions report to Excel
 */
exports.exportRedemptionsReport = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        
        // Build query
        const query = { type: 'redemption' };
        if (startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999);
            query.date = { $gte: start, $lte: end };
        }
        
        // Get redemption transactions
        const redemptions = await Transaction.find(query)
            .populate('userId', 'fullName phone accountNumber')
            .populate('shopId', 'name location shopCode')
            .populate('productId', 'name price code')
            .sort({ date: -1 });
        
        // Transform data for Excel
        const excelData = redemptions.map(redemption => ({
            'Date': redemption.date ? redemption.date.toISOString().split('T')[0] : 'N/A',
            'Time': redemption.date ? redemption.date.toTimeString().split(' ')[0] : 'N/A',
            'User Name': redemption.userId?.fullName || 'N/A',
            'Phone': redemption.userId?.phone || 'N/A',
            'Account Number': redemption.userId?.accountNumber || 'N/A',
            'Shop Name': redemption.shopId?.name || 'N/A',
            'Shop Location': redemption.shopId?.location || 'N/A',
            'Shop Code': redemption.shopId?.shopCode || 'N/A',
            'Product Name': redemption.productId?.name || 'N/A',
            'Product Code': redemption.productId?.code || 'N/A',
            'Amount': redemption.amount || 0,
            'Status': redemption.status || 'N/A',
            'Reference': redemption.reference || 'N/A'
        }));

        // Create workbook
        const workbook = XLSX.utils.book_new();
        const worksheet = XLSX.utils.json_to_sheet(excelData);
        
        // Add the worksheet to the workbook
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Redemptions Report');
        
        // Generate Excel file buffer
        const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        
        // Set headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=redemptions-report.xlsx');
        
        // Send the file
        res.send(excelBuffer);
        
    } catch (error) {
        console.error('Export Redemptions Report Error:', error);
        res.status(500).json({ message: 'Error exporting redemptions report' });
    }
};
