// backend/utils/sendOtpEmail.js
// Sends the OTP email through the Brevo (Sendinblue) transactional API.
// Requires Node 18+ (built-in fetch). On older Node: npm i node-fetch@2 and require it.

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

const buildHtml = (name, otp, minutes) => `
<div style="font-family:Arial,Helvetica,sans-serif;background:#f4f6fb;padding:24px">
  <div style="max-width:480px;margin:auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e8f2">
    <div style="background:#0b2447;padding:20px 24px;color:#ffffff;font-size:22px;font-weight:700">
      Rail<span style="color:#ff8a1f">Go</span>
    </div>
    <div style="padding:28px 24px;color:#1f2a44">
      <p style="margin:0 0 12px;font-size:16px">Hi ${name || "there"},</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.5">
        Use the OTP below to confirm your password change. It is valid for
        <b>${minutes} minutes</b>.
      </p>
      <div style="text-align:center;margin:24px 0">
        <span style="display:inline-block;letter-spacing:10px;font-size:32px;font-weight:700;
                     color:#0b2447;background:#fff4e8;border:2px dashed #ff8a1f;
                     padding:14px 22px;border-radius:12px">${otp}</span>
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#5b6784;line-height:1.5">
        Never share this OTP with anyone. RailGo will never ask for it.
        If you did not request a password change, you can safely ignore this email.
      </p>
    </div>
  </div>
</div>`;

async function sendOtpEmail({ to, name, otp, expiresInMinutes = 5 }) {
    const apiKey = process.env.BREVO_API_KEY;
    const senderEmail = process.env.BREVO_SENDER_EMAIL;
    const senderName = process.env.BREVO_SENDER_NAME || "RailGo";

    if (!apiKey || !senderEmail) {
        throw new Error("Brevo is not configured (BREVO_API_KEY / BREVO_SENDER_EMAIL missing)");
    }

    const res = await fetch(BREVO_URL, {
        method: "POST",
        headers: {
            accept: "application/json",
            "content-type": "application/json",
            "api-key": apiKey
        },
        body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [{ email: to, name: name || undefined }],
            subject: `${otp} is your RailGo password reset OTP`,
            htmlContent: buildHtml(name, otp, expiresInMinutes),
            textContent: `Your RailGo OTP is ${otp}. It is valid for ${expiresInMinutes} minutes. Do not share it with anyone.`
        })
    });

    if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Brevo API error ${res.status}: ${detail}`);
    }
    return true;
}

module.exports = sendOtpEmail;