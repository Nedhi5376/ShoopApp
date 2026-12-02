import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

import { backendConfig } from '../config';
import { hashCode } from '../utils/auth';

interface OtpRecord {
  hash: string;
  expiresAt: number;
  attempts: number;
}

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const otpStore = new Map<string, OtpRecord>();

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isSmtpConfigured(): boolean {
  const { host, user, pass } = backendConfig.smtp;
  return Boolean(host && user && pass);
}

/**
 * Generates a 6-digit PIN reset OTP, stores its SHA-256 hash, and sends it via SMTP if configured.
 */
export async function issuePinResetOtp(email: string): Promise<{
  delivery: 'smtp' | 'dev_log';
  expiresInMinutes: number;
  devOtp?: string;
}> {
  const normalized = normalizeEmail(email);
  const otp = String(crypto.randomInt(100000, 1000000));
  otpStore.set(normalized, {
    hash: hashCode(`${normalized}:${otp}`),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });

  if (backendConfig.resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${backendConfig.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: backendConfig.smtp.from || 'onboarding@resend.dev',
        to: [normalized],
        subject: 'Digital Shop Book — PIN Reset Code (OTP)',
        text: `Your Digital Shop Book PIN reset verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`,
        html: `<p>Your <strong>Digital Shop Book</strong> PIN reset verification code is:</p><h2 style="letter-spacing:4px;">${otp}</h2><p>This code expires in <strong>10 minutes</strong>.</p>`,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Email API error (${res.status}): ${errText}`);
    }
    return { delivery: 'smtp', expiresInMinutes: 10 };
  }

  if (isSmtpConfigured()) {
    const transporter = nodemailer.createTransport({
      host: backendConfig.smtp.host,
      port: backendConfig.smtp.port,
      secure: backendConfig.smtp.secure,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: {
        user: backendConfig.smtp.user,
        pass: backendConfig.smtp.pass,
      },
    });

    await transporter.sendMail({
      from: backendConfig.smtp.from,
      to: normalized,
      subject: 'Digital Shop Book — PIN Reset Code (OTP)',
      text: `Your Digital Shop Book PIN reset verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`,
      html: `<p>Your <strong>Digital Shop Book</strong> PIN reset verification code is:</p><h2 style="letter-spacing:4px;">${otp}</h2><p>This code expires in <strong>10 minutes</strong>.</p>`,
    });

    return { delivery: 'smtp', expiresInMinutes: 10 };
  }

  if (process.env.NODE_ENV !== 'test') {
    console.info(`[PIN-OTP] Dev OTP for ${normalized}: ${otp}`);
  }

  return {
    delivery: 'dev_log',
    expiresInMinutes: 10,
    ...(process.env.NODE_ENV === 'test' ? { devOtp: otp } : {}),
  };
}

/**
 * Verifies a 6-digit PIN reset OTP for the given email and invalidates it on success.
 */
export function verifyPinResetOtp(
  email: string,
  otp: string
): { ok: true } | { ok: false; code: 'OTP_EXPIRED' | 'INVALID_OTP' } {
  const normalized = normalizeEmail(email);
  const record = otpStore.get(normalized);
  if (!record || Date.now() > record.expiresAt) {
    otpStore.delete(normalized);
    return { ok: false, code: 'OTP_EXPIRED' };
  }

  const candidateHash = hashCode(`${normalized}:${otp.trim()}`);
  if (candidateHash !== record.hash) {
    record.attempts += 1;
    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      otpStore.delete(normalized);
      return { ok: false, code: 'OTP_EXPIRED' };
    }
    return { ok: false, code: 'INVALID_OTP' };
  }

  otpStore.delete(normalized);
  return { ok: true };
}
