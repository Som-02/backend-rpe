const mongoose = require("mongoose");

const adminUserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  mustChangePassword: { type: Boolean, default: true },
  reportEmail: { type: String, default: null },
  fcmToken: { type: String, default: null },
}, { timestamps: true });

module.exports = mongoose.model("AdminUser", adminUserSchema);
