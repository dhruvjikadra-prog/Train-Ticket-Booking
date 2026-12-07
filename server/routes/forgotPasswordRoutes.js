// backend/routes/forgotPasswordRoutes.js
const express = require("express");
const router = express.Router();
const {
    requestPasswordReset,
    resendOtp,
    verifyOtpAndResetPassword
} = require("../controllers/forgotPasswordController");

// Optional but recommended: npm i express-rate-limit
// const rateLimit = require("express-rate-limit");
// const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
// router.use(limiter);

router.post("/forgot-password", requestPasswordReset);
router.post("/resend-otp", resendOtp);
router.post("/verify-otp", verifyOtpAndResetPassword);

module.exports = router;

// In server.js / app.js add:
//   app.use("/api/auth", require("./routes/forgotPasswordRoutes"));