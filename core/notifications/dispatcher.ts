import { randomUUID, createHmac } from 'node:crypto';
import type { IDatabaseAdapter } from '../storage/adapter.js';
import type { PubSubHub } from '../realtime/pubsub.js';
import { validateWebhookUrl, safeHttpRequest } from './ssrf.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';
import {
  ISmsSender,
  IWhatsAppSender,
  IPushSender,
  MockSmsSender,
  MockWhatsAppSender,
  MockPushSender
} from './transports.js';

export interface InAppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  created_at: string;
}

export interface WebhookPayload {
  event: string;
  data: any;
  timestamp: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

export interface IEmailSender {
  send(message: EmailMessage): Promise<void>;
}

export class MockEmailSender implements IEmailSender {
  public sentMessages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sentMessages.push(message);
  }
}

export interface SendNotificationOptions {
  channel: 'in_app' | 'webhook' | 'email' | 'sms' | 'whatsapp' | 'push';
  userId?: string;
  title?: string;
  message?: string;
  link?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  webhookEvent?: string;
  webhookData?: any;
  allowLocalhost?: boolean;
  emailTo?: string;
  emailSubject?: string;
  emailBody?: string;
  phoneTo?: string;
  pushTarget?: string;
  pushData?: Record<string, any>;
  mediaUrl?: string;
}

export class NotificationDispatcher {
  private emailSender: IEmailSender;
  private smsSender: ISmsSender;
  private whatsappSender: IWhatsAppSender;
  private pushSender: IPushSender;

  constructor(
    private adapter: IDatabaseAdapter,
    private pubsub?: PubSubHub,
    emailSender?: IEmailSender,
    smsSender?: ISmsSender,
    whatsappSender?: IWhatsAppSender,
    pushSender?: IPushSender
  ) {
    this.emailSender = emailSender || new MockEmailSender();
    this.smsSender = smsSender || new MockSmsSender();
    this.whatsappSender = whatsappSender || new MockWhatsAppSender();
    this.pushSender = pushSender || new MockPushSender();
  }

  async ensureTable(): Promise<void> {
    const ddl = `
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT,
        read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, read);
    `;
    await this.adapter.execute(ddl);
  }

  async send(options: SendNotificationOptions): Promise<any> {
    await this.ensureTable();

    if (options.channel === 'in_app') {
      if (!options.userId || !options.title) {
        throw new Error('In-app notifications require userId and title');
      }

      const id = randomUUID();
      const now = new Date().toISOString();

      await this.adapter.execute(
        `INSERT INTO notifications (id, user_id, title, message, link, read, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [id, options.userId, options.title, options.message || '', options.link || null, now]
      );

      const notification: InAppNotification = {
        id,
        user_id: options.userId,
        title: options.title,
        message: options.message || '',
        link: options.link,
        read: false,
        created_at: now
      };

      // Push in real-time over WebSocket to user's channel
      if (this.pubsub) {
        this.pubsub.publish(`user:${options.userId}`, 'notification:received', notification);
      }

      return notification;
    }

    if (options.channel === 'webhook') {
      if (!options.webhookUrl) {
        throw new Error('Webhook notifications require webhookUrl');
      }

      const payload: WebhookPayload = {
        event: options.webhookEvent || 'notification',
        data: options.webhookData || {},
        timestamp: new Date().toISOString()
      };

      const bodyStr = JSON.stringify(payload);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };

      if (options.webhookSecret) {
        const signature = createHmac('sha256', options.webhookSecret)
          .update(bodyStr)
          .digest('hex');
        headers['X-Nandi-Signature'] = `sha256=${signature}`;
      }

      const res = await safeHttpRequest(options.webhookUrl, {
        method: 'POST',
        headers,
        body: bodyStr,
        allowLocalhost: options.allowLocalhost ?? false
      });

      return { status: res.status, ok: res.ok };
    }

    if (options.channel === 'email') {
      if (!options.emailTo || !options.emailSubject) {
        throw new Error('Email notifications require emailTo and emailSubject');
      }

      await this.emailSender.send({
        to: options.emailTo,
        subject: options.emailSubject,
        text: options.emailBody,
        html: options.emailBody ? `<p>${options.emailBody}</p>` : undefined
      });

      return { sent: true, to: options.emailTo };
    }

    if (options.channel === 'sms') {
      const phone = options.phoneTo || options.userId;
      if (!phone || !options.message) {
        throw new Error('SMS notifications require phoneTo (or userId) and message');
      }
      await this.smsSender.sendSms(phone, options.message);
      return { sent: true, channel: 'sms', to: phone };
    }

    if (options.channel === 'whatsapp') {
      const phone = options.phoneTo || options.userId;
      if (!phone || !options.message) {
        throw new Error('WhatsApp notifications require phoneTo (or userId) and message');
      }
      await this.whatsappSender.sendWhatsApp(phone, options.message, options.mediaUrl);
      return { sent: true, channel: 'whatsapp', to: phone };
    }

    if (options.channel === 'push') {
      const target = options.pushTarget || options.userId;
      if (!target || !options.title) {
        throw new Error('Push notifications require pushTarget (token/topic/userId) and title');
      }
      await this.pushSender.sendPush(target, options.title, options.message || '', options.pushData);
      return { sent: true, channel: 'push', to: target };
    }

    throw new Error(`Unsupported notification channel: "${options.channel}"`);
  }

  async getUnread(userId: string): Promise<InAppNotification[]> {
    await this.ensureTable();
    const rows = await this.adapter.query<any>(
      `SELECT * FROM notifications WHERE user_id = ? AND read = 0 ORDER BY created_at DESC`,
      [userId]
    );

    return rows.map(r => ({
      ...r,
      read: r.read === 1 || r.read === true
    }));
  }

  async markAsRead(notificationId: string, userId: string): Promise<boolean> {
    await this.ensureTable();
    await this.adapter.execute(
      `UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?`,
      [notificationId, userId]
    );
    return true;
  }

  getEmailSender(): IEmailSender {
    return this.emailSender;
  }

  getSmsSender(): ISmsSender {
    return this.smsSender;
  }

  setSmsSender(sender: ISmsSender): void {
    this.smsSender = sender;
  }

  getWhatsAppSender(): IWhatsAppSender {
    return this.whatsappSender;
  }

  getPushSender(): IPushSender {
    return this.pushSender;
  }
}
