const express = require('express');
const router = express.Router();
const masterDataController = require('../controllers/masterDataController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');

router.get('/', protect, authorize('masterData', 'R'), masterDataController.getAllMasterData);
router.post('/', protect, authorize('masterData', 'C'), masterDataController.createMasterData);
router.put('/:id', protect, authorize('masterData', 'U'), masterDataController.updateMasterData);
router.delete('/:id', protect, authorize('masterData', 'D'), masterDataController.deleteMasterData);

module.exports = router;
