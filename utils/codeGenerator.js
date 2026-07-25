const crypto = require("crypto");
const Employee = require("../models/Employee");

// Generates a 6-digit numeric code that is unique across all active tempCodes
const generateUniqueCode = async () => {
  let code;
  let isUnique = false;

  while (!isUnique) {
    // crypto.randomInt is cryptographically secure, unlike Math.random
    code = String(crypto.randomInt(100000, 999999));
    const existing = await Employee.findOne({ tempCode: code });
    if (!existing) isUnique = true;
  }

  return code;
};

module.exports = { generateUniqueCode };
