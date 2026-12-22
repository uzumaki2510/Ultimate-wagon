const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');
const workflowController = require('../controllers/workflowController');

router.use(protect);

router.post('/', authorize('workflows', 'C'), workflowController.createWorkflow);
router.get('/', authorize('workflows', 'R'), workflowController.getWorkflows);
router.get('/:id', authorize('workflows', 'R'), workflowController.getWorkflow);
router.put('/:id', authorize('workflows', 'U'), workflowController.updateWorkflow);
router.delete('/:id', authorize('workflows', 'D'), workflowController.deleteWorkflow);

module.exports = router;
