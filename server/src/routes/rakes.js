const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');
const rakeController = require('../controllers/rakeController');

router.use(protect);

router.post('/', authorize('rakes', 'C'), rakeController.createRake);
router.get('/', authorize('rakes', 'R'), rakeController.getRakes);
router.get('/:id', authorize('rakes', 'R'), rakeController.getRake);
router.put('/:id', authorize('rakes', 'U'), rakeController.updateRake);
router.delete('/:id', authorize('rakes', 'D'), rakeController.deleteRake);

module.exports = router;
