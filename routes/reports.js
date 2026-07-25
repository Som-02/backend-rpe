const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const xl = require("excel4node");

const AttendanceRecord = require("../models/AttendanceRecord");
const Employee = require("../models/Employee");
const AdminUser = require("../models/AdminUser");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { sendReportEmail } = require("../utils/emailService");

// POST /api/reports/send
// Admin generates an Excel report for a date range and emails it to themselves
router.post("/send", protect, adminOnly, async (req, res) => {
  try {
    const { fromMonth, toMonth, employeeId } = req.body;
    // fromMonth and toMonth are "YYYY-MM" strings e.g. "2026-01"

    if (!fromMonth || !toMonth)
      return res.status(400).json({ message: "fromMonth and toMonth required" });

    // Build date range — first day of fromMonth to last day of toMonth
    const fromDate = `${fromMonth}-01`;
    const toDate   = new Date(toMonth.split("-")[0], toMonth.split("-")[1], 0)
      .toISOString().split("T")[0]; // last day of toMonth

    // Build query
    const attendanceQuery = {
      date: { $gte: fromDate, $lte: toDate },
    };
    if (employeeId) attendanceQuery.employeeId = employeeId.toUpperCase();

    const records = await AttendanceRecord.find(attendanceQuery).sort({
    date: -1,
    employeeId: 1
});

    // Fetch employee names for display
    const employees = await Employee.find(
      employeeId ? { employeeId: employeeId.toUpperCase() } : { isActive: true }
    ).select("employeeId name email");

    const empMap = {};
    employees.forEach((e) => { empMap[e.employeeId] = e; });

    // Build Excel file using excel4node
    const wb = new xl.Workbook();
    const ws = wb.addWorksheet("Attendance Report");

    const headerStyle = wb.createStyle({
      font: { bold: true, color: "#FFFFFF", size: 11 },
      fill: { type: "pattern", patternType: "solid", fgColor: "#1a56db" },
      alignment: { horizontal: "center" },
    });

    const headers = [
      "Date", "Employee ID", "Name", "Email",
      "Status", "Check-in Time", "Check-in Location", "Check-in Tag",
      "Check-out Time", "Check-out Location", "Check-out Tag", "Device",
    ];

    // Write headers
    headers.forEach((h, i) => {
      ws.cell(1, i + 1).string(h).style(headerStyle);
      ws.column(i + 1).setWidth(20);
    });

    // Write data rows
    records.forEach((rec, rowIdx) => {
      const row = rowIdx + 2;
      const emp = empMap[rec.employeeId];

      ws.cell(row, 1).string(rec.date);
      ws.cell(row, 2).string(rec.employeeId);
      ws.cell(row, 3).string(emp?.name || "Unknown");
      ws.cell(row, 4).string(emp?.email || "");
      ws.cell(row, 5).string(rec.status || "absent");

      const fmt = (d) => d ? new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—";
      ws.cell(row, 6).string(fmt(rec.checkIn?.time));
      ws.cell(row, 7).string(rec.checkIn?.address || "—");
      ws.cell(row, 8).string(rec.checkIn?.tag || "—");
      ws.cell(row, 9).string(fmt(rec.checkOut?.time));
      ws.cell(row, 10).string(rec.checkOut?.address || "—");
      ws.cell(row, 11).string(rec.checkOut?.tag || "—");
      ws.cell(row, 12).string(rec.checkIn?.device || "—");
    });
    ws.autoFilter = {
  from: {
    row: 1,
    column: 1,
  },
  to: {
    row: records.length + 1,
    column: headers.length,
  },
};

    // Save the file temporarily on the server
    const fileName = `attendance_${fromMonth}_to_${toMonth}_${Date.now()}.xlsx`;
    const filePath = path.join(__dirname, "..", "temp", fileName);

    // Ensure temp directory exists
    if (!fs.existsSync(path.join(__dirname, "..", "temp"))) {
      fs.mkdirSync(path.join(__dirname, "..", "temp"));
    }

    await new Promise((resolve, reject) => {
      wb.write(filePath, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    // Get admin's report email (falls back to login email)
    const admin = await AdminUser.findById(req.user.id);
    const sendTo = admin.reportEmail || admin.email;

    await sendReportEmail({
      to: sendTo,
      subject: `Attendo Report — ${fromMonth} to ${toMonth}`,
      text: `Please find attached the attendance report for ${fromMonth} to ${toMonth}.`,
      attachmentPath: filePath,
      attachmentName: fileName,
    });

    // Delete temp file after sending
    fs.unlinkSync(filePath);

    res.json({ message: `Report sent to ${sendTo}` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
