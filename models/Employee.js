const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema({
  employeeId: { type: String, required: true, unique: true, uppercase: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  tempCode: { type: String, default: null },
  isActive: { type: Boolean, default: true },
  fcmToken: { type: String, default: null },
  leaveBalance: {
    casual: { total: { type: Number, default: 12 }, used: { type: Number, default: 0 } },
    sick:   { total: { type: Number, default: 8  }, used: { type: Number, default: 0 } },
    paid:   { total: { type: Number, default: 15 }, used: { type: Number, default: 0 } },
  },
}, { timestamps: true });

module.exports = mongoose.model("Employee", employeeSchema);
