const Wagon = require('../models/Wagon');
const Workflow = require('../models/Workflow');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { buildPaginationMeta } = require('../middleware/pagination');
const { getWagonHistory } = require('../services/wagonService');

// @desc    Create wagon
// @route   POST /api/v1/wagons
const createWagon = asyncHandler(async (req, res) => {
  req.body.createdBy = req.user._id;

  const existing = await Wagon.findOne({ wagonNo: req.body.wagonNo }, null, { withDeleted: true });
  if (existing) {
    if (existing.deletedAt) {
      throw ApiError.conflict(`Wagon ${req.body.wagonNo} is in the Deleted Register. Restore it instead.`);
    }
    throw ApiError.conflict(`Wagon ${req.body.wagonNo} already exists`);
  }

  const wagon = await Wagon.create(req.body);
  return ApiResponse.created(res, 'Wagon created', wagon);
});

// @desc    Get all wagons (paginated, filtered, searchable)
// @route   GET /api/v1/wagons
const getWagons = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = req.pagination;
  const { q, status, type, category, priority, owner } = req.query;

  const filter = {};
  if (q) {
    filter.$or = [
      { wagonNo: { $regex: q, $options: 'i' } },
      { owner: { $regex: q, $options: 'i' } },
      { type: { $regex: q, $options: 'i' } },
    ];
  }
  if (status) filter.status = status;
  if (type) filter.type = type;
  if (category) filter.category = category;
  if (priority) filter.priority = priority;
  if (owner) filter.owner = { $regex: owner, $options: 'i' };

  const [wagons, total] = await Promise.all([
    Wagon.find(filter).sort(sort).skip(skip).limit(limit)
      .populate('createdBy', 'name email')
      .lean(),
    Wagon.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, 'Wagons retrieved', wagons, buildPaginationMeta(total, page, limit));
});

// @desc    Get single wagon
// @route   GET /api/v1/wagons/:id
const getWagon = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findById(req.params.id).populate('createdBy', 'name email').lean();
  if (!wagon) throw ApiError.notFound('Wagon not found');
  return ApiResponse.success(res, 'Wagon retrieved', wagon);
});

// @desc    Update wagon
// @route   PUT /api/v1/wagons/:id
const updateWagon = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!wagon) throw ApiError.notFound('Wagon not found');
  return ApiResponse.success(res, 'Wagon updated', wagon);
});

// @desc    Delete wagon
// @route   DELETE /api/v1/wagons/:id
const deleteWagon = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findByIdAndUpdate(req.params.id, { deletedAt: new Date() }, { new: true });
  if (!wagon) throw ApiError.notFound('Wagon not found');
  return ApiResponse.success(res, 'Wagon moved to Deleted Register');
});

// @desc    List soft-deleted wagons
// @route   GET /api/v1/wagons/deleted
const getDeletedWagons = asyncHandler(async (req, res) => {
  const wagons = await Wagon.find({ deletedAt: { $ne: null } }).sort({ deletedAt: -1 }).lean();
  return ApiResponse.success(res, 'Deleted wagons retrieved', wagons);
});

// @desc    Restore a soft-deleted wagon
// @route   PUT /api/v1/wagons/:id/restore
const restoreWagon = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findOneAndUpdate(
    { _id: req.params.id, deletedAt: { $ne: null } }, { deletedAt: null }, { new: true }
  );
  if (!wagon) throw ApiError.notFound('Deleted wagon not found');
  return ApiResponse.success(res, 'Wagon restored', wagon);
});

// @desc    Permanently delete a wagon that is already in the Deleted Register
// @route   DELETE /api/v1/wagons/:id/permanent
const permanentlyDeleteWagon = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findOneAndDelete({ _id: req.params.id, deletedAt: { $ne: null } });
  if (!wagon) throw ApiError.notFound('Deleted wagon not found');
  await Workflow.deleteMany({ wagonId: wagon._id });
  return ApiResponse.success(res, 'Wagon permanently deleted');
});

// @desc    Get full wagon history
// @route   GET /api/v1/wagons/:id/history
const getWagonFullHistory = asyncHandler(async (req, res) => {
  const wagon = await Wagon.findById(req.params.id).lean();
  if (!wagon) throw ApiError.notFound('Wagon not found');

  const history = await getWagonHistory(req.params.id);
  return ApiResponse.success(res, 'Wagon history retrieved', { wagon, ...history });
});

// @desc    Advanced search
// @route   GET /api/v1/wagons/search
const searchWagons = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = req.pagination;
  const { q } = req.query;

  if (!q) {
    throw ApiError.badRequest('Search query (q) is required');
  }

  const filter = {
    $or: [
      { wagonNo: { $regex: q, $options: 'i' } },
      { owner: { $regex: q, $options: 'i' } },
      { type: { $regex: q, $options: 'i' } },
      { category: { $regex: q, $options: 'i' } },
      { currentLocation: { $regex: q, $options: 'i' } },
    ],
  };

  const [wagons, total] = await Promise.all([
    Wagon.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Wagon.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, 'Search results', wagons, buildPaginationMeta(total, page, limit));
});

module.exports = { createWagon, getWagons, getWagon, updateWagon, deleteWagon, getDeletedWagons, restoreWagon, permanentlyDeleteWagon, getWagonFullHistory, searchWagons };
