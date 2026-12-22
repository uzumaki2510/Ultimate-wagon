const Wagon = require('../models/Wagon');
const Repair = require('../models/Repair');
const Inspection = require('../models/Inspection');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const ROH = require('../models/ROH');
const Certification = require('../models/Certification');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const PDFService = require('../services/pdfService');
const ExcelService = require('../services/excelService');
const { createAuditLog } = require('../utils/auditLogger');

// ── Dashboard Stats ──────────────────────────────────────────────────────────
const getDashboardStats = asyncHandler(async (req, res) => {
  const totalWagons = await Wagon.countDocuments();
  const pendingRepairs = await Repair.countDocuments({ status: { $in: ['Pending', 'In Progress'] } });
  const completedRepairs = await Repair.countDocuments({ status: { $in: ['Completed', 'Verified'] } });
  const sickLineWagons = await Wagon.countDocuments({ status: 'SICK_LINE' });

  const rohWagons = await ROH.countDocuments({ status: { $in: ['Scheduled', 'In Progress'] } });
  const inspectionsDue = await Wagon.countDocuments({ status: 'INSPECTION_PENDING' });
  const expiringCerts = await Certification.countDocuments({
    status: 'Valid',
    expiryDate: { $gte: new Date(), $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
  });

  // Monthly Activity (Repairs completed per month for the last 6 months)
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const monthlyActivity = await Repair.aggregate([
    { $match: { status: { $in: ['Completed', 'Verified'] }, completionDate: { $gte: sixMonthsAgo } } },
    { $group: {
        _id: { month: { $month: '$completionDate' }, year: { $year: '$completionDate' } },
        count: { $sum: 1 }
    }},
    { $sort: { '_id.year': 1, '_id.month': 1 } }
  ]);

  const formattedMonthlyActivity = monthlyActivity.map(m => ({
    name: `${m._id.month}/${m._id.year}`,
    repairs: m.count
  }));

  return ApiResponse.success(res, 'Dashboard stats', {
    totalWagons,
    pendingRepairs,
    completedRepairs,
    sickLineWagons,
    rohWagons,
    inspectionsDue,
    expiringCerts,
    monthlyActivity: formattedMonthlyActivity
  });
});

// ── Generic List Handlers for Previews ───────────────────────────────────────
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Each collection stores these fields differently, so filters depend on the type.
const buildFilters = async (type, query) => {
  const filters = {};
  if (query.wagonNumber) {
    const wagonNo = { $regex: escapeRegex(query.wagonNumber), $options: 'i' };
    if (type === 'wagons') {
      filters.wagonNo = wagonNo;
    } else if (type === 'repairs' || type === 'inspections') {
      filters.wagon = { $in: await Wagon.find({ wagonNo }).distinct('_id') };
    }
  }
  if (query.status) {
    if (type === 'inspections') filters.result = String(query.status);
    else if (type !== 'audit-logs') filters.status = String(query.status);
  }
  if (query.department) {
    if (type === 'employees') filters.department = String(query.department);
    if (type === 'audit-logs') filters['metadata.department'] = String(query.department);
  }
  if (query.action && type === 'audit-logs') filters.action = String(query.action);
  if (query.fromDate || query.toDate) {
    filters.createdAt = {};
    if (query.fromDate) filters.createdAt.$gte = new Date(query.fromDate);
    if (query.toDate) {
      const end = new Date(query.toDate);
      end.setHours(23, 59, 59, 999); // include the whole last day
      filters.createdAt.$lte = end;
    }
  }
  return filters;
};

const getWagonsReport = asyncHandler(async (req, res) => {
  const filters = await buildFilters('wagons', req.query);
  const wagons = await Wagon.find(filters).limit(100).lean();
  return ApiResponse.success(res, 'Wagons', wagons);
});

const getRepairsReport = asyncHandler(async (req, res) => {
  const filters = await buildFilters('repairs', req.query);
  const repairs = await Repair.find(filters).populate('wagon', 'wagonNo').limit(100).lean();
  return ApiResponse.success(res, 'Repairs', repairs);
});

const getInspectionsReport = asyncHandler(async (req, res) => {
  const filters = await buildFilters('inspections', req.query);
  const inspections = await Inspection.find(filters).populate('wagon', 'wagonNo').limit(100).lean();
  return ApiResponse.success(res, 'Inspections', inspections);
});

const getEmployeesReport = asyncHandler(async (req, res) => {
  const filters = await buildFilters('employees', req.query);
  const employees = await User.find(filters).limit(100).lean();
  return ApiResponse.success(res, 'Employees', employees);
});

const getAuditLogsReport = asyncHandler(async (req, res) => {
  const filters = await buildFilters('audit-logs', req.query);
  const logs = await AuditLog.find(filters).populate('performedBy', 'name email').limit(100).sort('-createdAt').lean();
  return ApiResponse.success(res, 'Audit Logs', logs);
});

// ── Export Generators ────────────────────────────────────────────────────────
const fetchDataForExport = async (type, query) => {
  const filters = await buildFilters(type, query);
  let headers = [];
  let rows = [];

  switch (type) {
    case 'wagons':
      headers = ['Wagon Number', 'Type', 'Status', 'Location', 'Owner'];
      const wagons = await Wagon.find(filters).lean();
      rows = wagons.map(w => [w.wagonNo, w.type, w.status, w.currentLocation, w.owner]);
      break;
    case 'repairs':
      headers = ['Repair No', 'Wagon Number', 'Category', 'Status', 'Date'];
      const repairs = await Repair.find(filters).populate('wagon', 'wagonNo').lean();
      rows = repairs.map(r => [r.repairNo, r.wagon?.wagonNo, r.category, r.status, new Date(r.createdAt).toLocaleDateString()]);
      break;
    case 'employees':
      headers = ['Name', 'Email', 'Role', 'Department', 'Status'];
      const employees = await User.find(filters).lean();
      rows = employees.map(e => [e.name, e.email, e.role, e.department, e.status]);
      break;
    case 'audit-logs':
      headers = ['Date', 'Action', 'Performed By'];
      const logs = await AuditLog.find(filters).populate('performedBy', 'name').lean();
      rows = logs.map(l => [new Date(l.createdAt).toLocaleString(), l.action, l.performedBy?.name || 'System']);
      break;
    case 'inspections':
      headers = ['Inspection No', 'Wagon Number', 'Type', 'Result', 'Inspector', 'Date'];
      const inspections = await Inspection.find(filters).populate('wagon', 'wagonNo').lean();
      rows = inspections.map(i => [i.inspectionNo, i.wagon?.wagonNo, i.type, i.result, i.inspectorName, new Date(i.date).toLocaleDateString()]);
      break;
    default:
      throw ApiError.badRequest('Invalid report type');
  }

  return { headers, rows };
};

const exportPDF = asyncHandler(async (req, res) => {
  const { type, ...filters } = req.body;
  const data = await fetchDataForExport(type, filters);
  
  await createAuditLog({ action: `Exported PDF Report: ${type}`, performedBy: req.user._id, role: req.user.role });

  const pdfBuffer = await PDFService.generateReport({
    title: `${type.toUpperCase()} REPORT`,
    user: req.user,
    headers: data.headers,
    rows: data.rows
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=wagon-whisper-${type}-report.pdf`);
  res.send(pdfBuffer);
});

const exportExcel = asyncHandler(async (req, res) => {
  const { type, ...filters } = req.body;
  const data = await fetchDataForExport(type, filters);

  await createAuditLog({ action: `Exported Excel Report: ${type}`, performedBy: req.user._id, role: req.user.role });

  const excelBuffer = await ExcelService.generateWorkbook({
    title: `${type.toUpperCase()} REPORT`,
    user: req.user,
    filters: filters,
    headers: data.headers,
    rows: data.rows
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=wagon-whisper-${type}-report.xlsx`);
  res.send(excelBuffer);
});

module.exports = {
  getDashboardStats,
  getWagonsReport,
  getRepairsReport,
  getInspectionsReport,
  getEmployeesReport,
  getAuditLogsReport,
  exportPDF,
  exportExcel
};
