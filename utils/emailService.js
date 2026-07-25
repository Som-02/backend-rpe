const nodemailer = require("nodemailer");

// Reusable transporter — uses Gmail SMTP with an app password (not your main Gmail password)
// To get an app password: Google Account → Security → 2-Step Verification → App Passwords
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const sendReportEmail = async ({ to, subject, text, attachmentPath, attachmentName }) => {
  const mailOptions = {
    from: `"Attendo Reports" <${process.env.GMAIL_USER}>`,
    to,
    subject,
    text,
    attachments: [
      {
        filename: attachmentName,
        path: attachmentPath,
      },
    ],
  };

  await transporter.sendMail(mailOptions);
};

module.exports = { sendReportEmail };
