function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => (
    {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character] ?? character
  ));
}

interface BrandedEmailLayoutOptions {
  preheader: string;
  eyebrow: string;
  heading: string;
  greeting: string;
  bodyParagraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  expiryNotice?: string;
  securityNotice: string;
}

function renderBrandedEmail(options: BrandedEmailLayoutOptions): { html: string; text: string } {
  const safeGreeting = escapeHtml(options.greeting);
  const safeHeading = escapeHtml(options.heading);
  const safeEyebrow = escapeHtml(options.eyebrow);
  const safePreheader = escapeHtml(options.preheader);
  const safeSecurity = escapeHtml(options.securityNotice);
  const safeExpiry = options.expiryNotice ? escapeHtml(options.expiryNotice) : '';
  const safeCtaLabel = options.ctaLabel ? escapeHtml(options.ctaLabel) : '';
  const safeCtaUrl = options.ctaUrl ? escapeHtml(options.ctaUrl) : '';

  const htmlParagraphs = options.bodyParagraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#2e2948;">${escapeHtml(paragraph)}</p>`,
    )
    .join('');

  const ctaBlock =
    options.ctaLabel && options.ctaUrl
      ? `<div style="margin:28px 0 24px;">
          <a href="${safeCtaUrl}" style="display:inline-block;background:#6843d6;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.04em;padding:14px 24px;border-radius:10px;">
            ${safeCtaLabel}
          </a>
        </div>
        <div style="margin:0 0 20px;padding:14px 16px;background:#f7f4ff;border:1px solid #e4dcf7;border-radius:10px;">
          <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#524970;text-transform:uppercase;letter-spacing:0.05em;">
            Fallback link
          </p>
          <p style="margin:0;font-size:12px;line-height:1.55;word-break:break-all;color:#4a3f78;">
            <a href="${safeCtaUrl}" style="color:#5835c4;text-decoration:underline;">${safeCtaUrl}</a>
          </p>
        </div>`
      : '';

  const expiryBlock = safeExpiry
    ? `<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#4f476b;font-weight:600;">${safeExpiry}</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background:#f3f1fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#25213b;">
  <span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f1fa;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border:1px solid #e3ddf2;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#211842 0%,#4f31b3 100%);padding:24px 32px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#d6ccff;margin-bottom:6px;">
                ${safeEyebrow}
              </div>
              <div style="font-size:21px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;">
                ExamGuard
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px;font-size:23px;line-height:1.3;color:#1f1938;">${safeHeading}</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#2e2948;">${safeGreeting}</p>
              ${htmlParagraphs}
              ${ctaBlock}
              ${expiryBlock}
              <div style="margin-top:24px;padding-top:18px;border-top:1px solid #ece7f6;">
                <p style="margin:0;font-size:13px;line-height:1.6;color:#625a7c;">
                  ${safeSecurity}
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background:#faf8ff;padding:18px 32px;border-top:1px solid #ece7f6;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#787091;">
                ExamGuard &middot; Institutional Secure Examination Portal
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    'EXAMGUARD · INSTITUTIONAL SECURE EXAMINATION PORTAL',
    '',
    options.heading,
    '',
    options.greeting,
    '',
    ...options.bodyParagraphs,
    ...(options.ctaUrl ? ['', `${options.ctaLabel ?? 'Open link'}: ${options.ctaUrl}`] : []),
    ...(options.expiryNotice ? ['', options.expiryNotice] : []),
    '',
    `Security Notice: ${options.securityNotice}`,
  ];

  return { html, text: textLines.join('\n') };
}

export function buildVerificationEmail(params: {
  fullName: string;
  verifyUrl: string;
  expiryHours: number;
}): { subject: string; html: string; text: string } {
  const rendered = renderBrandedEmail({
    preheader: 'Verify your ExamGuard email address to complete stage one of registration.',
    eyebrow: 'EMAIL VERIFICATION',
    heading: 'Welcome to ExamGuard!',
    greeting: `Hello ${params.fullName},`,
    bodyParagraphs: [
      'Thank you for registering with ExamGuard.',
      'To complete the email verification stage of your registration, please click the button below. Once your email is verified, your account will enter the institution administrator approval queue.',
    ],
    ctaLabel: 'VERIFY EMAIL ADDRESS',
    ctaUrl: params.verifyUrl,
    expiryNotice: `This link expires in ${params.expiryHours} hour${params.expiryHours === 1 ? '' : 's'} and can only be used once.`,
    securityNotice: 'If you did not initiate this registration, you can safely ignore this email. No account access will be granted without verification and administrative approval.',
  });

  return {
    subject: 'Verify your ExamGuard email address',
    ...rendered,
  };
}

export function buildPasswordResetEmail(params: {
  fullName: string;
  resetUrl: string;
  expiryMinutes: number;
}): { subject: string; html: string; text: string } {
  const rendered = renderBrandedEmail({
    preheader: 'Reset your ExamGuard password using this time-limited link.',
    eyebrow: 'ACCOUNT SECURITY',
    heading: 'Reset your ExamGuard password',
    greeting: `Hello ${params.fullName},`,
    bodyParagraphs: [
      'We received a request to reset the password for your ExamGuard account.',
      'Click the button below to choose a new strong password. For your protection, completing a password reset will automatically sign out any active sessions.',
    ],
    ctaLabel: 'RESET PASSWORD',
    ctaUrl: params.resetUrl,
    expiryNotice: `This link is valid for ${params.expiryMinutes} minute${params.expiryMinutes === 1 ? '' : 's'} and can only be used once.`,
    securityNotice: 'If you did not request a password reset, you can safely ignore this email—your current password remains unchanged. If you suspect unauthorized activity, contact your institution administrator.',
  });

  return {
    subject: 'Reset your ExamGuard password',
    ...rendered,
  };
}

export function buildAccountApprovalEmail(params: {
  fullName: string;
  roleLabel: string;
  loginUrl: string;
}): { subject: string; html: string; text: string } {
  const rendered = renderBrandedEmail({
    preheader: 'Your ExamGuard account has been approved by the institution administrator.',
    eyebrow: 'ACCOUNT APPROVED',
    heading: 'Your ExamGuard account is approved',
    greeting: `Hello ${params.fullName},`,
    bodyParagraphs: [
      `Your ${params.roleLabel} account on ExamGuard has been verified and approved by your institution administrator.`,
      'You can now sign in using your institutional credentials and password.',
    ],
    ctaLabel: 'SIGN IN TO EXAMGUARD',
    ctaUrl: params.loginUrl,
    securityNotice: 'Keep your institutional credentials confidential and never share your password with anyone.',
  });

  return {
    subject: 'Your ExamGuard account has been approved',
    ...rendered,
  };
}

export function buildAccountRejectionEmail(params: {
  fullName: string;
  roleLabel: string;
  reason: string;
  portalUrl: string;
}): { subject: string; html: string; text: string } {
  const rendered = renderBrandedEmail({
    preheader: 'Update regarding your ExamGuard account application.',
    eyebrow: 'ACCOUNT APPLICATION UPDATE',
    heading: 'ExamGuard account application not approved',
    greeting: `Hello ${params.fullName},`,
    bodyParagraphs: [
      `Your ${params.roleLabel} account application on ExamGuard was reviewed by the institution administrator and could not be approved at this time.`,
      `Reason provided: ${params.reason}`,
      'If you believe this decision was made in error or have corrected your registration details, please contact your institution administrator or department coordinator.',
    ],
    ctaLabel: 'OPEN EXAMGUARD PORTAL',
    ctaUrl: params.portalUrl,
    securityNotice: 'This automated notice was sent to the email address registered with ExamGuard.',
  });

  return {
    subject: 'Update on your ExamGuard account application',
    ...rendered,
  };
}
