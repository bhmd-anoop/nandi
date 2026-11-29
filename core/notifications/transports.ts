export interface ISmsSender {
  sendSms(to: string, message: string): Promise<void>;
}

export interface IWhatsAppSender {
  sendWhatsApp(to: string, message: string, mediaUrl?: string): Promise<void>;
}

export interface IPushSender {
  sendPush(tokenOrTopic: string, title: string, body: string, data?: Record<string, any>): Promise<void>;
}

// -------------------------------------------------------------
// SMS TRANSPORTS
// -------------------------------------------------------------
export class MockSmsSender implements ISmsSender {
  public sent: Array<{ to: string; message: string; timestamp: number }> = [];

  async sendSms(to: string, message: string): Promise<void> {
    this.sent.push({ to, message, timestamp: Date.now() });
  }
}

export class Msg91SmsSender implements ISmsSender {
  constructor(private authKey: string, private senderId = 'NANDI', private templateId?: string) {}

  async sendSms(to: string, message: string): Promise<void> {
    const cleanPhone = to.replace(/[^0-9]/g, '');
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        'authkey': this.authKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        template_id: this.templateId,
        sender: this.senderId,
        short_url: '0',
        mobiles: cleanPhone,
        message
      })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`MSG91 SMS failed (${res.status}): ${err}`);
    }
  }
}

export class TwilioSmsSender implements ISmsSender {
  constructor(private accountSid: string, private authToken: string, private fromNumber: string) {}

  async sendSms(to: string, message: string): Promise<void> {
    const auth = 'Basic ' + Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const params = new URLSearchParams({
      To: to,
      From: this.fromNumber,
      Body: message
    });

    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        'Authorization': auth,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Twilio SMS failed (${res.status}): ${err}`);
    }
  }
}

export class Fast2SmsSender implements ISmsSender {
  constructor(private apiKey: string) {}

  async sendSms(to: string, message: string): Promise<void> {
    const cleanPhone = to.replace(/[^0-9]/g, '');
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        'authorization': this.apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        route: 'q',
        message,
        language: 'english',
        flash: 0,
        numbers: cleanPhone
      })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Fast2SMS failed (${res.status}): ${err}`);
    }
  }
}

export interface SmsConfig {
  provider: 'mock' | 'msg91' | 'twilio' | 'fast2sms';
  auth_key?: string;
  sender_id?: string;
  template_id?: string;
  account_sid?: string;
  auth_token?: string;
  from_number?: string;
}

export function createSmsSender(config?: SmsConfig): ISmsSender {
  const provider = config?.provider || 'mock';
  switch (provider) {
    case 'msg91':
      return new Msg91SmsSender(
        config?.auth_key || process.env.MSG91_AUTH_KEY || '',
        config?.sender_id || process.env.MSG91_SENDER_ID || 'NANDI',
        config?.template_id || process.env.MSG91_TEMPLATE_ID
      );
    case 'twilio':
      return new TwilioSmsSender(
        config?.account_sid || process.env.TWILIO_ACCOUNT_SID || '',
        config?.auth_token || process.env.TWILIO_AUTH_TOKEN || '',
        config?.from_number || process.env.TWILIO_FROM_NUMBER || ''
      );
    case 'fast2sms':
      return new Fast2SmsSender(
        config?.auth_key || process.env.FAST2SMS_API_KEY || ''
      );
    case 'mock':
    default:
      return new MockSmsSender();
  }
}

// -------------------------------------------------------------
// WHATSAPP TRANSPORTS
// -------------------------------------------------------------
export class MockWhatsAppSender implements IWhatsAppSender {
  public sent: Array<{ to: string; message: string; mediaUrl?: string }> = [];

  async sendWhatsApp(to: string, message: string, mediaUrl?: string): Promise<void> {
    this.sent.push({ to, message, mediaUrl });
  }
}

export class MetaWhatsAppSender implements IWhatsAppSender {
  constructor(private accessToken: string, private phoneNumberId: string) {}

  async sendWhatsApp(to: string, message: string): Promise<void> {
    const cleanPhone = to.replace(/[^0-9]/g, '');
    const res = await fetch(`https://graph.facebook.com/v18.0/${this.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'text',
        text: { body: message }
      })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Meta WhatsApp API failed (${res.status}): ${err}`);
    }
  }
}

// -------------------------------------------------------------
// PUSH (FCM) TRANSPORTS
// -------------------------------------------------------------
export class MockPushSender implements IPushSender {
  public sent: Array<{ target: string; title: string; body: string; data?: any }> = [];

  async sendPush(tokenOrTopic: string, title: string, body: string, data?: Record<string, any>): Promise<void> {
    this.sent.push({ target: tokenOrTopic, title, body, data });
  }
}

export class FcmPushSender implements IPushSender {
  constructor(private projectId: string, private serviceAccountToken: string) {}

  async sendPush(tokenOrTopic: string, title: string, body: string, data?: Record<string, any>): Promise<void> {
    const isTopic = tokenOrTopic.startsWith('/topics/');
    const message: any = {
      notification: { title, body },
      data: data || {}
    };
    if (isTopic) {
      message.topic = tokenOrTopic.replace('/topics/', '');
    } else {
      message.token = tokenOrTopic;
    }

    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${this.projectId}/messages:send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.serviceAccountToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`FCM Push failed (${res.status}): ${err}`);
    }
  }
}
