// frontend/src/pages/ForgotPassword.jsx
// Uses the shared Auth.css (login/signup theme) + ForgotPassword.css (extras only).
// Icons use Font Awesome 6 classes (fa-solid ...), same as your Login/Signup pages.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../Styles/Auth.css";
import "../Styles/ForgotPassword.css";

const API = process.env.REACT_APP_API_URL || "http://localhost:5000";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RULES = [
    { id: "len", label: "8+ characters", test: (p) => p.length >= 8 },
    { id: "lower", label: "Lowercase letter", test: (p) => /[a-z]/.test(p) },
    { id: "upper", label: "Uppercase letter", test: (p) => /[A-Z]/.test(p) },
    { id: "num", label: "Number", test: (p) => /\d/.test(p) },
    { id: "special", label: "Special character", test: (p) => /[^A-Za-z0-9]/.test(p) }
];

// maps number of passed rules -> Auth.css strength classes (weak / fair / strong)
const getStrength = (count) => {
    if (count <= 2) return { cls: "weak", label: "Weak" };
    if (count <= 4) return { cls: "fair", label: "Fair" };
    return { cls: "strong", label: "Strong" };
};

async function postJson(path, body) {
    let res;
    try {
        res = await fetch(`${API}/api/auth${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    } catch {
        throw new Error("Cannot reach the server. Check your connection.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.message || "Something went wrong.");
        err.data = data;
        throw err;
    }
    return data;
}

const maskEmail = (email) => {
    const [name, domain] = email.split("@");
    if (!domain) return email;
    return `${name.slice(0, 2)}${"*".repeat(Math.max(1, name.length - 2))}@${domain}`;
};

const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

const FieldMsg = ({ type = "error", children }) => {
    const icon = type === "error" ? "fa-circle-exclamation" : type === "success" ? "fa-circle-check" : "fa-circle-info";
    return (
        <div className={`field-msg ${type}`}>
            <i className={`fa-solid ${icon}`} />
            {children}
        </div>
    );
};

export default function ForgotPassword() {
    const navigate = useNavigate();

    const [step, setStep] = useState("details"); // details | otp | success
    const [form, setForm] = useState({ email: "", password: "", confirm: "" });
    const [showPwd, setShowPwd] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [touched, setTouched] = useState({});
    const [otp, setOtp] = useState(Array(6).fill(""));
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");
    const [loading, setLoading] = useState(false);
    const [expiresLeft, setExpiresLeft] = useState(0);
    const [resendLeft, setResendLeft] = useState(0);

    const otpRefs = useRef([]);

    /* ---------- derived validation ---------- */
    const ruleResults = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(form.password) })), [form.password]);
    const passedCount = ruleResults.filter((r) => r.ok).length;
    const strength = getStrength(passedCount);

    const emailError = !form.email ? "Email is required." : !EMAIL_REGEX.test(form.email.trim()) ? "Enter a valid email address." : "";
    const passwordError = !form.password ? "Password is required." : passedCount < RULES.length ? "Password does not meet all requirements." : "";
    const confirmError = !form.confirm ? "Confirm your password." : form.confirm !== form.password ? "Passwords do not match." : "";
    const formValid = !emailError && !passwordError && !confirmError;

    /* ---------- timers ---------- */
    useEffect(() => {
        if (step !== "otp") return undefined;
        const id = setInterval(() => {
            setExpiresLeft((s) => (s > 0 ? s - 1 : 0));
            setResendLeft((s) => (s > 0 ? s - 1 : 0));
        }, 1000);
        return () => clearInterval(id);
    }, [step]);

    useEffect(() => {
        if (step === "otp") otpRefs.current[0]?.focus();
    }, [step]);

    useEffect(() => {
        if (step !== "success") return undefined;
        const id = setTimeout(() => navigate("/login", { state: { passwordChanged: true } }), 3500);
        return () => clearTimeout(id);
    }, [step, navigate]);

    /* ---------- handlers ---------- */
    const onChange = (e) => {
        setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
        setError("");
    };
    const onBlur = (e) => setTouched((t) => ({ ...t, [e.target.name]: true }));

    const handleContinue = async (e) => {
        e.preventDefault();
        setTouched({ email: true, password: true, confirm: true });
        if (!formValid) return;

        setLoading(true);
        setError("");
        setInfo("");
        try {
            const data = await postJson("/forgot-password", {
                email: form.email.trim(),
                newPassword: form.password,
                confirmPassword: form.confirm
            });
            setExpiresLeft(data.expiresIn || 300);
            setResendLeft(data.resendAfter || 60);
            setOtp(Array(6).fill(""));
            setStep("otp");
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleOtpChange = (index, value) => {
        const digit = value.replace(/\D/g, "").slice(-1);
        setOtp((prev) => {
            const next = [...prev];
            next[index] = digit;
            return next;
        });
        setError("");
        if (digit && index < 5) otpRefs.current[index + 1]?.focus();
    };

    const handleOtpKeyDown = (index, e) => {
        if (e.key === "Backspace" && !otp[index] && index > 0) otpRefs.current[index - 1]?.focus();
        else if (e.key === "ArrowLeft" && index > 0) otpRefs.current[index - 1]?.focus();
        else if (e.key === "ArrowRight" && index < 5) otpRefs.current[index + 1]?.focus();
    };

    const handleOtpPaste = (e) => {
        const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        const next = Array(6).fill("");
        pasted.split("").forEach((d, i) => (next[i] = d));
        setOtp(next);
        otpRefs.current[Math.min(pasted.length, 5)]?.focus();
    };

    const handleVerify = async (e) => {
        e.preventDefault();
        const code = otp.join("");
        if (code.length !== 6) {
            setError("Enter the 6-digit OTP.");
            return;
        }
        if (expiresLeft === 0) {
            setError("OTP expired. Please request a new one.");
            return;
        }
        setLoading(true);
        setError("");
        try {
            await postJson("/verify-otp", { email: form.email.trim(), otp: code });
            setStep("success");
        } catch (err) {
            setError(err.message);
            setOtp(Array(6).fill(""));
            otpRefs.current[0]?.focus();
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        if (resendLeft > 0 || loading) return;
        setLoading(true);
        setError("");
        setInfo("");
        try {
            const data = await postJson("/resend-otp", { email: form.email.trim() });
            setExpiresLeft(data.expiresIn || 300);
            setResendLeft(data.resendAfter || 60);
            setOtp(Array(6).fill(""));
            setInfo("A new OTP has been sent to your email.");
            otpRefs.current[0]?.focus();
        } catch (err) {
            if (err.data?.retryAfter) setResendLeft(err.data.retryAfter);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const stepNumber = step === "details" ? 1 : step === "otp" ? 2 : 3;

    return (
        <div className="auth-page">
            {/* ───────── Left brand panel ───────── */}
            <div className="auth-brand">
                <div className="auth-brand-logo">
                    <i className="fa-solid fa-train" />
                    RailGo
                </div>

                <div className="auth-brand-content">
                    <span className="auth-brand-tag">Account Security</span>
                    <h1>
                        Get back on <em>track</em> in minutes
                    </h1>
                    <p>Verify your email with a one-time password and set a new password to continue booking your train journeys.</p>

                    <div className="auth-brand-stats">
                        <div>
                            <strong>6-digit</strong>
                            <span>Email OTP</span>
                        </div>
                        <div>
                            <strong>5 min</strong>
                            <span>OTP validity</span>
                        </div>
                        <div>
                            <strong>Hashed</strong>
                            <span>Password storage</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ───────── Right form panel ───────── */}
            <div className="auth-form-panel">
                <div className="auth-form-wrap">
                    {/* logo shown only when the brand panel is hidden (mobile) */}
                    <div className="fp-mobile-logo">
                        <i className="fa-solid fa-train" /> RailGo
                    </div>

                    {/* stepper */}
                    <div className="fp-stepper" aria-label={`Step ${stepNumber} of 3`}>
                        {["Details", "Verify OTP", "Done"].map((label, i) => (
                            <div key={label} className={`fp-step ${stepNumber > i + 1 ? "done" : ""} ${stepNumber === i + 1 ? "active" : ""}`}>
                                <span className="fp-dot">{stepNumber > i + 1 ? <i className="fa-solid fa-check" /> : i + 1}</span>
                                <span className="fp-step-label">{label}</span>
                            </div>
                        ))}
                    </div>

                    {/* ---------------- STEP 1 ---------------- */}
                    {step === "details" && (
                        <form onSubmit={handleContinue} noValidate>
                            <div className="auth-form-header">
                                <h2>Forgot password?</h2>
                                <p>Enter your registered email and choose a new password. We'll send an OTP to confirm it's you.</p>
                            </div>

                            {error && (
                                <div className="auth-alert error" role="alert">
                                    <i className="fa-solid fa-circle-exclamation" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {/* email */}
                            <div className="auth-field">
                                <label htmlFor="email">Registered email</label>
                                <div className="auth-field-inner">
                                    <i className="fa-solid fa-envelope field-icon" />
                                    <input
                                        id="email"
                                        name="email"
                                        type="email"
                                        autoComplete="email"
                                        placeholder="you@example.com"
                                        className={touched.email ? (emailError ? "input-error" : "input-success") : ""}
                                        value={form.email}
                                        onChange={onChange}
                                        onBlur={onBlur}
                                    />
                                </div>
                                {touched.email && emailError && <FieldMsg>{emailError}</FieldMsg>}
                            </div>

                            {/* new password */}
                            <div className="auth-field">
                                <label htmlFor="password">New password</label>
                                <div className="auth-field-inner">
                                    <i className="fa-solid fa-lock field-icon" />
                                    <input
                                        id="password"
                                        name="password"
                                        type={showPwd ? "text" : "password"}
                                        autoComplete="new-password"
                                        placeholder="Create a strong password"
                                        className={touched.password ? (passwordError ? "input-error" : "input-success") : ""}
                                        value={form.password}
                                        onChange={onChange}
                                        onBlur={onBlur}
                                        maxLength={64}
                                    />
                                    <button type="button" className="pwd-toggle" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? "Hide password" : "Show password"}>
                                        <i className={`fa-solid ${showPwd ? "fa-eye-slash" : "fa-eye"}`} />
                                    </button>
                                </div>

                                {form.password && (
                                    <div className="pwd-strength" aria-live="polite">
                                        <div className="pwd-strength-bar">
                                            <div className={`pwd-strength-fill ${strength.cls}`} />
                                        </div>
                                        <span className={`pwd-strength-label ${strength.cls}`}>{strength.label}</span>
                                    </div>
                                )}

                                <ul className="fp-rules">
                                    {ruleResults.map((r) => (
                                        <li key={r.id} className={r.ok ? "ok" : ""}>
                                            <i className={`fa-solid ${r.ok ? "fa-circle-check" : "fa-circle"}`} />
                                            {r.label}
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            {/* confirm password */}
                            <div className="auth-field">
                                <label htmlFor="confirm">Confirm password</label>
                                <div className="auth-field-inner">
                                    <i className="fa-solid fa-shield-halved field-icon" />
                                    <input
                                        id="confirm"
                                        name="confirm"
                                        type={showConfirm ? "text" : "password"}
                                        autoComplete="new-password"
                                        placeholder="Re-enter your password"
                                        className={touched.confirm ? (confirmError ? "input-error" : "input-success") : ""}
                                        value={form.confirm}
                                        onChange={onChange}
                                        onBlur={onBlur}
                                        maxLength={64}
                                    />
                                    <button type="button" className="pwd-toggle" onClick={() => setShowConfirm((v) => !v)} aria-label={showConfirm ? "Hide password" : "Show password"}>
                                        <i className={`fa-solid ${showConfirm ? "fa-eye-slash" : "fa-eye"}`} />
                                    </button>
                                </div>
                                {touched.confirm && confirmError && <FieldMsg>{confirmError}</FieldMsg>}
                                {touched.confirm && !confirmError && <FieldMsg type="success">Passwords match</FieldMsg>}
                            </div>

                            <button type="submit" className="auth-submit" disabled={loading}>
                                {loading ? (
                                    <span className="btn-spinner" />
                                ) : (
                                    <>
                                        Continue <i className="fa-solid fa-arrow-right" />
                                    </>
                                )}
                            </button>

                            <p className="auth-switch">
                                Remembered your password? <Link to="/login">Sign in</Link>
                            </p>
                        </form>
                    )}

                    {/* ---------------- STEP 2 ---------------- */}
                    {step === "otp" && (
                        <form onSubmit={handleVerify} noValidate>
                            <div className="auth-form-header">
                                <h2>Verify OTP</h2>
                                <p>
                                    We sent a 6-digit code to <b>{maskEmail(form.email.trim())}</b>
                                </p>
                            </div>

                            {error && (
                                <div className="auth-alert error" role="alert">
                                    <i className="fa-solid fa-circle-exclamation" />
                                    <span>{error}</span>
                                </div>
                            )}
                            {info && (
                                <div className="auth-alert success" role="status">
                                    <i className="fa-solid fa-circle-check" />
                                    <span>{info}</span>
                                </div>
                            )}

                            <div className="fp-otp" onPaste={handleOtpPaste}>
                                {otp.map((digit, i) => (
                                    <input
                                        key={i}
                                        ref={(el) => (otpRefs.current[i] = el)}
                                        className={`fp-otp-box ${digit ? "filled" : ""} ${error ? "has-error" : ""}`}
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete={i === 0 ? "one-time-code" : "off"}
                                        maxLength={1}
                                        value={digit}
                                        onChange={(e) => handleOtpChange(i, e.target.value)}
                                        onKeyDown={(e) => handleOtpKeyDown(i, e)}
                                        onFocus={(e) => e.target.select()}
                                        aria-label={`OTP digit ${i + 1}`}
                                    />
                                ))}
                            </div>

                            <p className={`fp-expiry ${expiresLeft === 0 ? "expired" : ""}`}>
                                <i className="fa-regular fa-clock" />{" "}
                                {expiresLeft > 0 ? (
                                    <>
                                        OTP expires in <b>{formatTime(expiresLeft)}</b>
                                    </>
                                ) : (
                                    "OTP expired. Please resend."
                                )}
                            </p>

                            <button type="submit" className="auth-submit" disabled={loading || otp.join("").length !== 6 || expiresLeft === 0}>
                                {loading ? (
                                    <span className="btn-spinner" />
                                ) : (
                                    <>
                                        Verify &amp; Update Password <i className="fa-solid fa-check" />
                                    </>
                                )}
                            </button>

                            <div className="fp-resend">
                                Didn't get the code?{" "}
                                <button type="button" className="fp-link-btn" onClick={handleResend} disabled={resendLeft > 0 || loading}>
                                    {resendLeft > 0 ? `Resend OTP in ${resendLeft}s` : "Resend OTP"}
                                </button>
                            </div>

                            <p className="auth-switch">
                                <button
                                    type="button"
                                    className="fp-link-btn"
                                    onClick={() => {
                                        setStep("details");
                                        setError("");
                                        setInfo("");
                                    }}
                                >
                                    <i className="fa-solid fa-arrow-left" /> Change email or password
                                </button>
                            </p>
                        </form>
                    )}

                    {/* ---------------- STEP 3 ---------------- */}
                    {step === "success" && (
                        <div className="fp-success">
                            <div className="fp-success-icon">
                                <i className="fa-solid fa-check" />
                            </div>
                            <div className="auth-form-header">
                                <h2>Password changed!</h2>
                                <p>Your password has been updated successfully. Please log in again with your new password.</p>
                            </div>

                            <button className="auth-submit" onClick={() => navigate("/login", { state: { passwordChanged: true } })}>
                                Go to Login <i className="fa-solid fa-arrow-right" />
                            </button>

                            <p className="auth-switch">Redirecting you to login…</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}