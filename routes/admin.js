const express = require('express');
const adminController = require('../controllers/adminController');
const adminAuthController = require('../controllers/adminAuthController');
const { authenticateAdmin } = require('../middleware/auth');

const router = express.Router();

// Admin authentication
router.post('/login', adminAuthController.adminLogin);
router.post('/register', adminAuthController.registerAdmin);
// Add this route for creating initial admin (remove in production)
router.post('/create-initial', adminAuthController.createInitialAdmin);

// Protected admin routes - User management
router.get('/users', authenticateAdmin, adminController.getAllUsers);
router.get('/users/:phone', authenticateAdmin, adminController.getUserByPhone);
router.delete('/users/:phone', authenticateAdmin, adminController.deleteUser);
router.get('/users/target', authenticateAdmin, adminController.getUsersByTargetAmount);
router.get('/users/account/:accountNumber', authenticateAdmin, adminController.getUserByAccountNumber);

// Transaction management
router.get('/transactions', authenticateAdmin, adminController.getAllTransactions);
router.get('/transactions/stats', authenticateAdmin, adminController.getTransactionStats);
router.get('/transactions/search', authenticateAdmin, adminController.searchTransactions);
router.get('/transactions/:id', authenticateAdmin, adminController.getTransactionById);
router.patch('/transactions/:id', authenticateAdmin, adminController.updateTransactionStatus);
router.get('/transactions/user/:userId', authenticateAdmin, adminController.getUserTransactions);
router.get('/transactions/redemptions', authenticateAdmin, adminController.getRedemptionTransactions);

// Shop management
router.post('/shops', authenticateAdmin, adminController.createShop);
router.get('/shops', authenticateAdmin, adminController.getAllShops);
router.delete('/shops/:shopCode', authenticateAdmin, adminController.deleteShop);

// Product management
router.post('/products', authenticateAdmin, adminController.addProduct);
router.get('/products', authenticateAdmin, adminController.getAllProducts);
router.put('/products/:id', authenticateAdmin, adminController.updateProduct);
router.delete('/products/:id', authenticateAdmin, adminController.deleteProduct);

// Agronomist management
router.post('/agronomists', authenticateAdmin, adminController.addAgronomist);
router.get('/agronomists', authenticateAdmin, adminController.getAgronomists);
router.get('/agronomists/:id', authenticateAdmin, adminController.getAgronomistById);
router.put('/agronomists/:id', authenticateAdmin, adminController.updateAgronomist);
router.patch('/agronomists/:id', authenticateAdmin, adminController.updateAgronomistStatus);
router.delete('/agronomists/:id', authenticateAdmin, adminController.deleteAgronomist);

// Reports
router.get('/reports/savings', authenticateAdmin, adminController.getSavingsReport);
router.get('/reports/redemptions', authenticateAdmin, adminController.getRedemptionsReport);
router.get('/reports/savings/export', authenticateAdmin, adminController.exportSavingsReport);
router.get('/reports/redemptions/export', authenticateAdmin, adminController.exportRedemptionsReport);


// Dashboard
router.get('/dashboard/stats', authenticateAdmin, adminController.getDashboardStats);
router.get('/dashboard/charts', authenticateAdmin, adminController.getDashboardCharts);

module.exports = router;
