// backend/controllers/forgotPasswordController.js
// Uses the reset* fields on the User model (no separate PasswordReset model).
const crypto = require("crypto");
const bcrypt = require("bcryptjs") // if you use bcryptjs in your project, change this line to require("bcryptjs")
const User = require("../models/Users"); // adjust the file name if yours differs
const sendOtpEmail = require("../utils/sendOtpEmail");

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RESET_SESSION_MS = 30 * 60 * 1000; // a pending reset older than this is treated as abandoned
const MAX_OTP_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

// Password rules (keep in sync with the React page)
const getPasswordError = (password) => {
    if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters.";
    if (password.length > 64) return "Password must be at most 64 characters.";
    if (!/[a-z]/.test(password)) return "Password must include a lowercase letter.";
    if (!/[A-Z]/.test(password)) return "Password must include an uppercase letter.";
    if (!/\d/.test(password)) return "Password must include a number.";
    if (!/[^A-Za-z0-9]/.test(password)) return "Password must include a special character.";
    return null;
};

const generateOtp = () => String(crypto.randomInt(100000, 1000000)); // always 6 digits

const secondsLeft = (date) => Math.max(0, Math.ceil((date.getTime() - Date.now()) / 1000));

// Removes every pending-reset field from the user
const clearResetFields = (userId) =>
    User.updateOne(
        { _id: userId },
        { $unset: { resetOtpHash: "", resetPasswordHash: "", resetOtpExpiresAt: "", resetOtpLastSentAt: "", resetOtpAttempts: "" } }
    );

const cooldownWait = (user) =>
    user.resetOtpLastSentAt ? secondsLeft(new Date(user.resetOtpLastSentAt.getTime() + RESEND_COOLDOWN_MS)) : 0;

/* ------------------------------------------------------------------ */
/* POST /api/auth/forgot-password                                      */
/* body: { email, newPassword, confirmPassword }                       */
/* ------------------------------------------------------------------ */
exports.requestPasswordReset = async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        const { newPassword, confirmPassword } = req.body;

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }
        const pwdError = getPasswordError(newPassword);
        if (pwdError) return res.status(400).json({ message: pwdError });
        if (newPassword !== confirmPassword) {
            return res.status(400).json({ message: "Passwords do not match." });
        }

        const user = await User.findOne({ email }).select("+password");
        if (!user) {
            return res.status(404).json({ message: "No account is registered with this email." });
        }

        // Do not allow reusing the current password
        if (user.password && (await bcrypt.compare(newPassword, user.password))) {
            return res.status(400).json({ message: "New password must be different from your current password." });
        }

        // Cooldown (stops spamming the same inbox)
        const wait = cooldownWait(user);
        if (wait > 0) {
            return res.status(429).json({
                message: `Please wait ${wait}s before requesting another OTP.`,
                retryAfter: wait
            });
        }

        const otp = generateOtp();
        const [otpHash, passwordHash] = await Promise.all([
            bcrypt.hash(otp, 10),
            bcrypt.hash(newPassword, 10)
        ]);

        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    resetOtpHash: otpHash,
                    resetPasswordHash: passwordHash,
                    resetOtpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
                    resetOtpLastSentAt: new Date(),
                    resetOtpAttempts: 0
                }
            }
        );

        try {
            await sendOtpEmail({ to: user.email, name: user.name, otp, expiresInMinutes: 5 });
        } catch (mailErr) {
            console.error("Brevo send failed:", mailErr.message);
            await clearResetFields(user._id);
            return res.status(502).json({ message: "Could not send the OTP email. Please try again." });
        }

        return res.status(200).json({
            message: "OTP sent to your registered email.",
            expiresIn: OTP_EXPIRY_MS / 1000,
            resendAfter: RESEND_COOLDOWN_MS / 1000
        });
    } catch (err) {
        console.error("requestPasswordReset error:", err);
        return res.status(500).json({ message: "Something went wrong. Please try again." });
    }
};

/* ------------------------------------------------------------------ */
/* POST /api/auth/resend-otp                                           */
/* body: { email }                                                     */
/* ------------------------------------------------------------------ */
exports.resendOtp = async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }

        const user = await User.findOne({ email }).select("+resetPasswordHash");
        if (!user) {
            return res.status(404).json({ message: "No account is registered with this email." });
        }

        const sessionAlive =
            user.resetPasswordHash &&
            user.resetOtpLastSentAt &&
            Date.now() - user.resetOtpLastSentAt.getTime() < RESET_SESSION_MS;
        if (!sessionAlive) {
            if (user.resetPasswordHash) await clearResetFields(user._id);
            return res.status(400).json({ message: "Your session has expired. Please start again." });
        }

        const wait = cooldownWait(user);
        if (wait > 0) {
            return res.status(429).json({
                message: `Please wait ${wait}s before requesting another OTP.`,
                retryAfter: wait
            });
        }

        const otp = generateOtp();
        const otpHash = await bcrypt.hash(otp, 10);

        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    resetOtpHash: otpHash,
                    resetOtpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
                    resetOtpLastSentAt: new Date(),
                    resetOtpAttempts: 0
                }
            }
        );

        try {
            await sendOtpEmail({ to: user.email, name: user.name, otp, expiresInMinutes: 5 });
        } catch (mailErr) {
            console.error("Brevo resend failed:", mailErr.message);
            return res.status(502).json({ message: "Could not send the OTP email. Please try again." });
        }

        return res.status(200).json({
            message: "A new OTP has been sent.",
            expiresIn: OTP_EXPIRY_MS / 1000,
            resendAfter: RESEND_COOLDOWN_MS / 1000
        });
    } catch (err) {
        console.error("resendOtp error:", err);
        return res.status(500).json({ message: "Something went wrong. Please try again." });
    }
};

/* ------------------------------------------------------------------ */
/* POST /api/auth/verify-otp                                           */
/* body: { email, otp }                                                */
/* ------------------------------------------------------------------ */
exports.verifyOtpAndResetPassword = async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        const otp = String(req.body.otp || "").trim();

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }
        if (!/^\d{6}$/.test(otp)) {
            return res.status(400).json({ message: "Enter the 6-digit OTP." });
        }

        const user = await User.findOne({ email }).select("+resetOtpHash +resetPasswordHash");
        if (!user || !user.resetOtpHash || !user.resetPasswordHash || !user.resetOtpExpiresAt) {
            return res.status(400).json({ message: "OTP expired. Please request a new one." });
        }

        if (user.resetOtpExpiresAt.getTime() < Date.now()) {
            await clearResetFields(user._id);
            return res.status(400).json({ message: "OTP expired. Please request a new one." });
        }

        if ((user.resetOtpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
            await clearResetFields(user._id);
            return res.status(429).json({ message: "Too many wrong attempts. Please start again." });
        }

        const isMatch = await bcrypt.compare(otp, user.resetOtpHash);
        if (!isMatch) {
            const updated = await User.findOneAndUpdate(
                { _id: user._id },
                { $inc: { resetOtpAttempts: 1 } },
                { new: true }
            );
            const left = MAX_OTP_ATTEMPTS - (updated?.resetOtpAttempts || MAX_OTP_ATTEMPTS);
            if (left <= 0) {
                await clearResetFields(user._id);
                return res.status(429).json({ message: "Too many wrong attempts. Please start again." });
            }
            return res.status(400).json({ message: `Incorrect OTP. ${left} attempt(s) left.` });
        }

        // OTP correct: set the new (already bcrypt-hashed) password and clear the reset fields
        await User.updateOne(
            { _id: user._id },
            {
                $set: { password: user.resetPasswordHash },
                $unset: { resetOtpHash: "", resetPasswordHash: "", resetOtpExpiresAt: "", resetOtpLastSentAt: "", resetOtpAttempts: "" }
            }
        );

        return res.status(200).json({
            message: "Password changed successfully. Please log in with your new password."
        });
    } catch (err) {
        console.error("verifyOtpAndResetPassword error:", err);
        return res.status(500).json({ message: "Something went wrong. Please try again." });
    }
};