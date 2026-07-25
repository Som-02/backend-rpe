const mongoose = require("mongoose");

const leaveRequestSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  type:       { type: String, enum: ["casual", "sick", "paid"], required: true },
  halfDay:    { type: Boolean, default: false },
  fromDate:   { type: String, required: true }, // "YYYY-MM-DD"
  toDate:     { type: String, required: true },  // "YYYY-MM-DD"
  reason:     { type: String, required: true },
  status:     { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  actionedBy: { type: String, default: null },   // admin email
  actionedOn: { type: Date,   default: null },
}, { timestamps: true });

module.exports = mongoose.model("LeaveRequest", leaveRequestSchema);
