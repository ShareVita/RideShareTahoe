import { Resend } from 'resend';
import type { CreateBatchEmailOptions, CreateEmailOptions } from 'resend';
import { createElement } from 'react';
import config from '@/config';
import striptags from 'striptags';
let resendClient: Resend;

const getResendClient = () => {
  if (resendClient) {
    return resendClient;
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not set');
  }

  resendClient = new Resend(apiKey);
  return resendClient;
};

/**
 * Validates email content to improve deliverability
 */
type ValidateEmailContent = (
  // eslint-disable-next-line no-unused-vars
  subject: string,
  // eslint-disable-next-line no-unused-vars
  text?: string,
  // eslint-disable-next-line no-unused-vars
  html?: string
) => string[];

const validateEmailContent: ValidateEmailContent = (subject, text, html) => {
  const spamTriggers: RegExp[] = [
    /free/gi,
    /urgent/gi,
    /act now/gi,
    /limited time/gi,
    /click here/gi,
    /guarantee/gi,
    /no obligation/gi,
    /winner/gi,
    /congratulations/gi,
    /earn money/gi,
  ];

  const warnings: string[] = [];

  // Check subject line
  if (subject.length > 50) {
    warnings.push('Subject line is too long (>50 chars)');
  }

  if (spamTriggers.some((trigger) => trigger.test(subject))) {
    warnings.push('Subject contains potential spam trigger words');
  }

  // Check for excessive caps
  if (subject.toUpperCase() === subject && subject.length > 5) {
    warnings.push('Subject is all caps');
  }

  // Check content
  if (html && spamTriggers.some((trigger) => trigger.test(html))) {
    warnings.push('Email content contains potential spam trigger words');
  }

  if (warnings.length > 0) {
    console.warn('Email deliverability warnings:', warnings);
  }

  return warnings;
};

// Rate limiting for Resend API (2 requests per second limit)
let lastEmailTime = 0;
const MIN_EMAIL_INTERVAL = 500; // 500ms = 2 requests per second

/**
 * Waits to respect Resend's rate limit of 2 requests per second
 */
const waitForRateLimit = async () => {
  const now = Date.now();
  const timeSinceLastEmail = now - lastEmailTime;

  if (timeSinceLastEmail < MIN_EMAIL_INTERVAL) {
    const waitTime = MIN_EMAIL_INTERVAL - timeSinceLastEmail;
    await new Promise((resolve) => setTimeout(resolve, waitTime));
  }

  lastEmailTime = Date.now();
};

type EmailParams = {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string;
  unsubscribeUrl?: string;
};

/**
 * Sends an email using the provided parameters with deliverability best practices.
 *
 * @async
 * @param {Object} params - The parameters for sending the email.
 * @param {string | string[]} params.to - The recipient's email address or an array of email addresses.
 * @param {string} params.subject - The subject of the email.
 * @param {string} params.text - The plain text content of the email.
 * @param {string} params.html - The HTML content of the email.
 * @param {string} [params.replyTo] - The email address to set as the "Reply-To" address.
 * @returns {Promise<Object>} A Promise that resolves with the email sending result data.
 */
export const sendEmail = async ({
  to,
  subject,
  text,
  html,
  replyTo,
  unsubscribeUrl,
}: EmailParams) => {
  // Wait to respect rate limit
  await waitForRateLimit();
  // Validate content for deliverability
  validateEmailContent(subject, text, html);
  // Ensure we have both text and HTML versions for better deliverability
  if (!text && html) {
    // Strip HTML tags for text version if not provided, using a robust library
    text = striptags(html)
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Ensure at least one of text or html is provided
  if (!text && !html) {
    throw new Error('Either text or html content must be provided to send an email.');
  }

  // Provide a React element as required by Resend's typings
  const reactContent = html
    ? createElement('div', { dangerouslySetInnerHTML: { __html: html } })
    : createElement('div', undefined, text as string);

  const emailData: CreateEmailOptions = {
    from: config.resend.fromAdmin,
    to,
    subject,
    text,
    html,
    replyTo,
    headers: {
      'X-Entity-Ref-ID': `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      ...(unsubscribeUrl
        ? {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          }
        : {}),
    },
    react: reactContent,
  };

  const { data, error } = await getResendClient().emails.send(emailData);

  if (error) {
    console.error('Error sending email:', error.name, error.message);
    // Resend returns a plain object, which callers recorded as "Unknown error". Throw a real
    // Error that keeps Resend's reason, such as daily_quota_exceeded.
    throw new Error(`${error.name}: ${error.message}`, { cause: error });
  }

  return data;
};

/**
 * Sends up to 100 emails in one request. Resend sends each address it accepts
 * and reports the others by index. A retry with the same `idempotencyKey`
 * within 24 hours returns the first result instead of sending again.
 *
 * Returns the Resend email ID for each email, in order, or null for one that
 * was rejected, with the reasons by index.
 */
export const sendBatch = async (emails: CreateBatchEmailOptions[], idempotencyKey: string) => {
  await waitForRateLimit();
  const { data, error } = await getResendClient().batch.send(emails, {
    idempotencyKey,
    batchValidation: 'permissive',
  });
  if (error) throw new Error(`${error.name}: ${error.message}`, { cause: error });

  const rejected = new Map(data.errors.map(({ index, message }) => [index, message]));
  // `data` lists only the accepted emails, in the order they were given.
  const accepted = data.data[Symbol.iterator]();
  const ids = emails.map((_email, index) =>
    rejected.has(index) ? null : (accepted.next().value?.id ?? null)
  );
  return { ids, rejected };
};
