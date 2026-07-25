require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cron = require("node-cron");

const connectDB = require("./config/db");
const AdminUser = require("./models/AdminUser");
const Employee = require("./models/Employee");
const AttendanceRecord = require("./models/AttendanceRecord");
const OfficeBranch = require("./models/OfficeBranch");
const bcrypt = require("bcrypt");

// Route files
const authRoutes       = require("./routes/auth");
const employeeRoutes   = require("./routes/employees");
const attendanceRoutes = require("./routes/attendance");
const leaveRoutes      = require("./routes/leave");
const branchRoutes     = require("./routes/branches");
const reportRoutes     = require("./routes/reports");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use("/api/auth",       authRoutes);
app.use("/api/employees",  employeeRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/leave",      leaveRoutes);
app.use("/api/branches",   branchRoutes);
app.use("/api/reports",    reportRoutes);

// Health check
app.get("/", (req, res) => res.json({ message: "Attendo backend running" }));

// ─── Bootstrap first admin account ───────────────────────────────────────────
// Runs once on server start. If no admin exists yet, creates one from .env values.
// After the boss changes their password, mustChangePassword becomes false.
const bootstrapAdmin = async () => {
  const existing = await AdminUser.countDocuments();
  if (existing > 0) return; // already set up, skip

  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_TEMP_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_TEMP_PASSWORD) {
    console.log("No admin bootstrap vars found in .env — skipping auto-create");
    return;
  }

  const hash = await bcrypt.hash(ADMIN_TEMP_PASSWORD, 10);
  await AdminUser.create({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL.toLowerCase(),
    passwordHash: hash,
    mustChangePassword: true,
  });

  console.log(`✅ First admin created: ${ADMIN_EMAIL} (temp password from .env)`);
  console.log("⚠️  Tell the admin to change their password on first login.");
};

// ─── Daily cron: mark absent for anyone who never checked in ─────────────────
// Runs at 11:59 PM every day — marks all employees with no record today as absent
cron.schedule("59 23 * * *", async () => {
  try {
    const today = new Date().toISOString().split("T")[0];
    const employees = await Employee.find({ isActive: true });

    for (const emp of employees) {
      await AttendanceRecord.findOneAndUpdate(
        { employeeId: emp.employeeId, date: today },
        { $setOnInsert: { employeeId: emp.employeeId, date: today, status: "absent" } },
        { upsert: true }
      );
    }

    console.log(`[CRON] Marked absent for ${today}`);
  } catch (err) {
    console.error("[CRON] Error marking absent:", err.message);
  }
});

// ─── Attendance reminder cron ─────────────────────────────────────────────────
// Sends push notifications to employees who haven't checked in yet
// Runs every 5 minutes and checks branch office start times
// Firebase push notification logic would go here using firebase-admin SDK
// (stub for now — implement once firebase-admin is set up)
cron.schedule("*/5 * * * *", async () => {
  try {
    const now = new Date();
    const today = now.toISOString().split("T")[0];
    const branches = await OfficeBranch.find();

    for (const branch of branches) {
      const [startH, startM] = branch.officeStart.split(":").map(Number);
      const startMins = startH * 60 + startM;
      const nowMins   = now.getHours() * 60 + now.getMinutes();

      // Send reminders at start+5, start+10, start+15 minutes only
      const diff = nowMins - startMins;
      if (![5, 10, 15].includes(diff)) continue;

      const employees = await Employee.find({ isActive: true, fcmToken: { $ne: null } });

      for (const emp of employees) {
        const record = await AttendanceRecord.findOne({ employeeId: emp.employeeId, date: today });
        if (!record?.checkIn?.time) {
          // TODO: send FCM push notification to emp.fcmToken
          console.log(`[REMINDER] ${emp.name} hasn't checked in yet (${diff} min after start)`);
        }
      }
    }
  } catch (err) {
    console.error("[CRON] Reminder error:", err.message);
  }
});

// ─── Start server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

connectDB().then(async () => {
  await bootstrapAdmin();
  app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
});
