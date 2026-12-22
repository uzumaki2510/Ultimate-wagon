const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');
const memoController = require('../controllers/memoController');

router.use(protect);

router.post('/', authorize('memos', 'C'), memoController.createMemo);
router.get('/', authorize('memos', 'R'), memoController.getMemos);
router.get('/:id', authorize('memos', 'R'), memoController.getMemo);
router.put('/:id', authorize('memos', 'U'), memoController.updateMemo);
router.delete('/:id', authorize('memos', 'D'), memoController.deleteMemo);

module.exports = router;
