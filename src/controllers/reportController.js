'use strict';

/**
 * Artha Personal Finance Tracker — Report Controller
 * HTTP layer for reports (FR-015): PDF and CSV export.
 */

const reportService = require('../services/reportService');

function exportCsv(req, res, next) {
  try {
    const { from, to } = req.query;
    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: 'from and to dates are required (YYYY-MM-DD)',
      });
    }
    const result = reportService.exportCsv(req.user, from, to);
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`
    );
    return res.send(result.content);
  } catch (err) {
    next(err);
  }
}

function exportPdf(req, res, next) {
  try {
    const { from, to, type = 'transactions' } = req.query;
    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: 'from and to dates are required (YYYY-MM-DD)',
      });
    }
    const result = reportService.exportPdf(req.user, from, to, type);
    res.setHeader('Content-Type', result.mimeType);
    if (result.isHtml) {
      // HTML fallback: browser renders it; user can print to PDF
      res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
      return res.send(result.content);
    }
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`
    );
    return res.send(result.content);
  } catch (err) {
    next(err);
  }
}

function summary(req, res, next) {
  try {
    const { from, to } = req.query;
    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: 'from and to dates are required (YYYY-MM-DD)',
      });
    }
    const result = reportService.getReportSummary(req.user, from, to);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = { exportCsv, exportPdf, summary };
