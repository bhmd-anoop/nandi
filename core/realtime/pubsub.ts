import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

export interface RealtimeMessage {
  event: string;
  channel: string;
  data: any;
  timestamp: string;
}

export type SubscriptionHandler = (msg: RealtimeMessage) => void;

export class PubSubHub {
  private channels = new Map<string, Set<(msg: RealtimeMessage) => void>>();

  subscribe(channel: string, handler: (msg: RealtimeMessage) => void): () => void {
    if (!this.channels.has(channel)) {
      this.channels.set(channel, new Set());
    }
    this.channels.get(channel)!.add(handler);

    // Return unbind function
    return () => this.unsubscribe(channel, handler);
  }

  unsubscribe(channel: string, handler: (msg: RealtimeMessage) => void): void {
    const subs = this.channels.get(channel);
    if (subs) {
      subs.delete(handler);
      if (subs.size === 0) {
        this.channels.delete(channel);
      }
    }
  }

  publish(channel: string, event: string, data: any): void {
    const msg: RealtimeMessage = {
      event,
      channel,
      data,
      timestamp: new Date().toISOString()
    };

    const subs = this.channels.get(channel);
    if (subs) {
      for (const handler of subs) {
        try {
          handler(msg);
        } catch {
          // Keep other handlers running
        }
      }
    }

    // Also broadcast to global wildcard channel if different
    if (channel !== '*') {
      const wildcardSubs = this.channels.get('*');
      if (wildcardSubs) {
        for (const handler of wildcardSubs) {
          try {
            handler(msg);
          } catch {}
        }
      }
    }
  }

  clear(): void {
    this.channels.clear();
  }
}

/**
 * Pure Node.js RFC 6455 WebSocket Connection & Framing
 */
export class WebSocketClient {
  public id: string;
  private socket: Duplex;
  private subscriptions = new Set<string>();
  private hub: PubSubHub;
  private unbinds = new Map<string, () => void>();
  public isClosed = false;

  constructor(socket: Duplex, hub: PubSubHub) {
    this.id = randomUUID();
    this.socket = socket;
    this.hub = hub;

    this.socket.on('data', (chunk) => this.handleRawData(chunk));
    this.socket.on('close', () => this.close());
    this.socket.on('error', () => this.close());
  }

  send(data: any): void {
    if (this.isClosed) return;
    const jsonStr = typeof data === 'string' ? data : JSON.stringify(data);
    const frame = WebSocketClient.encodeFrame(jsonStr);
    this.socket.write(frame);
  }

  subscribe(channel: string): void {
    if (this.subscriptions.has(channel)) return;
    this.subscriptions.add(channel);

    const unbind = this.hub.subscribe(channel, (msg) => {
      this.send(msg);
    });
    this.unbinds.set(channel, unbind);
  }

  unsubscribe(channel: string): void {
    if (!this.subscriptions.has(channel)) return;
    this.subscriptions.delete(channel);
    const unbind = this.unbinds.get(channel);
    if (unbind) {
      unbind();
      this.unbinds.delete(channel);
    }
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;

    for (const unbind of this.unbinds.values()) {
      unbind();
    }
    this.unbinds.clear();
    this.subscriptions.clear();

    try {
      this.socket.end();
    } catch {}
  }

  private handleRawData(buffer: Buffer): void {
    try {
      const text = WebSocketClient.decodeFrame(buffer);
      if (!text) return;

      const parsed = JSON.parse(text);
      if (parsed.action === 'subscribe' && parsed.channel) {
        this.subscribe(parsed.channel);
        this.send({ status: 'subscribed', channel: parsed.channel });
      } else if (parsed.action === 'unsubscribe' && parsed.channel) {
        this.unsubscribe(parsed.channel);
        this.send({ status: 'unsubscribed', channel: parsed.channel });
      } else if (parsed.action === 'ping') {
        this.send({ action: 'pong', timestamp: new Date().toISOString() });
      }
    } catch {
      // Ignore unparseable frames
    }
  }

  /**
   * RFC 6455 Frame Encoding (Server to Client: unmasked text frame)
   */
  public static encodeFrame(payload: string): Buffer {
    const payloadBytes = Buffer.from(payload, 'utf8');
    const length = payloadBytes.length;

    let header: Buffer;
    if (length < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x81; // FIN + text opcode (0x1)
      header[1] = length;
    } else if (length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }

    return Buffer.concat([header, payloadBytes]);
  }

  /**
   * RFC 6455 Frame Decoding (Client to Server: masked frame)
   */
  public static decodeFrame(buffer: Buffer): string | null {
    if (buffer.length < 2) return null;

    const firstByte = buffer[0];
    const opcode = firstByte & 0x0f;

    // Opcode 8 = Connection Close
    if (opcode === 0x08) return null;

    const secondByte = buffer[1];
    const isMasked = (secondByte & 0x80) !== 0;
    let payloadLength = secondByte & 0x7f;
    let offset = 2;

    if (payloadLength === 126) {
      if (buffer.length < 4) return null;
      payloadLength = buffer.readUInt16BE(2);
      offset = 4;
    } else if (payloadLength === 127) {
      if (buffer.length < 10) return null;
      payloadLength = Number(buffer.readBigUInt64BE(2));
      offset = 10;
    }

    let mask: Buffer | null = null;
    if (isMasked) {
      if (buffer.length < offset + 4) return null;
      mask = buffer.subarray(offset, offset + 4);
      offset += 4;
    }

    const payload = buffer.subarray(offset, offset + payloadLength);
    if (isMasked && mask) {
      const unmasked = Buffer.alloc(payload.length);
      for (let i = 0; i < payload.length; i++) {
        unmasked[i] = payload[i] ^ mask[i % 4];
      }
      return unmasked.toString('utf8');
    }

    return payload.toString('utf8');
  }
}

/**
 * Handles HTTP Upgrade to WebSocket
 */
export function handleWebSocketUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  hub: PubSubHub
): WebSocketClient | null {
  const upgradeHeader = req.headers['upgrade'];
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    socket.destroy();
    return null;
  }

  const clientKey = req.headers['sec-websocket-key'];
  if (!clientKey) {
    socket.destroy();
    return null;
  }

  const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
  const acceptKey = createHash('sha1')
    .update(clientKey + GUID)
    .digest('base64');

  const responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`,
    '\r\n'
  ];

  socket.write(responseHeaders.join('\r\n'));

  const client = new WebSocketClient(socket, hub);
  return client;
}
