import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { Repository } from 'typeorm';
import * as webpush from 'web-push';
import { Notification } from './entities/notification.entity';
import { PushSubscription } from './entities/push-subscription.entity';
import { NotificationType } from '../../common/enums/notification.enum';
import { UsersService } from '../users/users.service';
import { RemovePushSubscriptionDto, SavePushSubscriptionDto, VendorPushPayload } from './dto/push.dto';

const LOCAL_VAPID_FILE = '.vapid-local.json';

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private vapidReady = false;
  private publicKey = '';

  constructor(
    @InjectRepository(Notification) private readonly notes: Repository<Notification>,
    @InjectRepository(PushSubscription) private readonly pushes: Repository<PushSubscription>,
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {
    this.initVapid();
  }

  async onModuleInit() {
    await this.ensurePersistentVapid();
  }

  create(userId: string, type: NotificationType, title: string, body: string, metadata?: Record<string, unknown>) {
    return this.notes.save(this.notes.create({ userId, type, title, body, metadata: metadata ?? null }));
  }

  async notifyAdmins(type: NotificationType, title: string, body: string, metadata?: Record<string, unknown>) {
    const ids = await this.users.findAdminIds();
    await Promise.all(ids.map((id) => this.create(id, type, title, body, metadata)));
  }

  async list(userId: string, page = 1, limit = 20) {
    const [data, total] = await this.notes.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  async markRead(userId: string, id: string) {
    await this.notes.update({ id, userId }, { isRead: true });
    return { read: true };
  }

  async markAllRead(userId: string) {
    await this.notes.update({ userId, isRead: false }, { isRead: true });
    return { read: true };
  }

  unreadCount(userId: string, kind?: string) {
    if (kind === 'support') return this.supportUnreadCount(userId);
    return this.notes.count({ where: { userId, isRead: false } });
  }

  supportUnreadCount(userId: string) {
    return this.supportNotesQb(userId).andWhere('n.isRead = false').getCount();
  }

  async markSupportRead(userId: string) {
    const rows = await this.supportNotesQb(userId).andWhere('n.isRead = false').getMany();
    if (rows.length) {
      await this.notes.update(
        rows.map((row) => row.id),
        { isRead: true },
      );
    }
    return { read: true, count: rows.length };
  }

  private supportNotesQb(userId: string) {
    return this.notes
      .createQueryBuilder('n')
      .where('n.userId = :userId', { userId })
      .andWhere("(n.title ILIKE :q OR COALESCE(n.metadata->>'href', '') ILIKE :href)", {
        q: '%support%',
        href: '%/support%',
      });
  }

  vapidPublicKey() {
    return this.publicKey;
  }

  async savePush(userId: string, dto: SavePushSubscriptionDto, userAgent?: string) {
    const existing = await this.pushes.findOne({ where: { endpoint: dto.endpoint } });
    if (existing) {
      existing.userId = userId;
      existing.p256dh = dto.keys.p256dh;
      existing.auth = dto.keys.auth;
      existing.userAgent = userAgent ?? existing.userAgent;
      return this.pushes.save(existing);
    }
    return this.pushes.save(
      this.pushes.create({
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent ?? null,
      }),
    );
  }

  async removePush(userId: string, dto: RemovePushSubscriptionDto) {
    await this.pushes.delete({ userId, endpoint: dto.endpoint });
    return { removed: true };
  }

  async pushToUser(userId: string, payload: VendorPushPayload) {
    if (!this.vapidReady) {
      this.logger.warn(`VAPID not ready — skipped push to ${userId}`);
      return { sent: 0, total: 0 };
    }
    const rows = await this.pushes.find({ where: { userId } });
    if (!rows.length) {
      if (payload.ring) {
        this.logger.warn(`No push subscriptions found for vendor ${userId} — screen-off alert cannot be delivered`);
      }
      return { sent: 0, total: 0 };
    }
    const body = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url ?? '/vendors/my-orders',
      tag: payload.tag ?? 'vendor-order',
      ring: Boolean(payload.ring),
    });
    let sent = 0;
    await Promise.all(
      rows.map(async (row) => {
        try {
          await webpush.sendNotification(
            { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
            body,
            {
              TTL: payload.ring ? 300 : 600,
              urgency: 'high',
            },
          );
          sent += 1;
        } catch (error) {
          const status = this.pushStatus(error);
          const detail = this.pushBody(error);
          if (status === 404 || status === 410 || (status === 403 && detail.includes('VapidPkHashMismatch'))) {
            await this.pushes.delete(row.id);
            this.logger.warn(`Removed stale push subscription ${row.id} for ${userId} (HTTP ${status})`);
            return;
          }
          this.logger.warn(
            `Push failed for ${userId} (HTTP ${status || 'err'}): ${error instanceof Error ? error.message : 'unknown'}${detail ? ` — ${detail}` : ''}`,
          );
        }
      }),
    );
    return { sent, total: rows.length };
  }

  async getPushStatus(userId: string) {
    const count = await this.pushes.count({ where: { userId } });
    return { ready: this.vapidReady, count };
  }

  testPush(userId: string) {
    return this.pushToUser(userId, {
      title: 'Test order alert',
      body: 'If you hear this ring, new orders will alert you when your screen is off.',
      url: '/vendors/my-orders',
      tag: `test-alert-${Date.now()}`,
      ring: true,
    });
  }

  private async ensurePersistentVapid() {
    const subject = this.config.get<string>('VAPID_SUBJECT')?.trim() || 'mailto:hello@bookitall.com';
    const envPublic = this.config.get<string>('VAPID_PUBLIC_KEY')?.trim() || '';
    const envPrivate = this.config.get<string>('VAPID_PRIVATE_KEY')?.trim() || '';
    if (envPublic && envPrivate) {
      webpush.setVapidDetails(subject, envPublic, envPrivate);
      this.publicKey = envPublic;
      this.vapidReady = true;
      return;
    }
    try {
      await this.notes.manager.query(`
        CREATE TABLE IF NOT EXISTS app_vapid_keys (
          id integer PRIMARY KEY,
          public_key text NOT NULL,
          private_key text NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      const rows = (await this.notes.manager.query(
        `SELECT public_key AS "publicKey", private_key AS "privateKey" FROM app_vapid_keys WHERE id = 1 LIMIT 1`,
      )) as Array<{ publicKey?: string; privateKey?: string }>;
      if (rows[0]?.publicKey && rows[0]?.privateKey) {
        webpush.setVapidDetails(subject, rows[0].publicKey, rows[0].privateKey);
        this.publicKey = rows[0].publicKey;
        this.vapidReady = true;
        try {
          writeFileSync(join(process.cwd(), LOCAL_VAPID_FILE), JSON.stringify(rows[0]));
        } catch {
          // DB copy is authoritative.
        }
        this.logger.log('Loaded persistent VAPID keys from database');
        return;
      }
      const loaded = this.loadLocalVapid();
      await this.notes.manager.query(
        `INSERT INTO app_vapid_keys (id, public_key, private_key) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING`,
        [loaded.publicKey, loaded.privateKey],
      );
      webpush.setVapidDetails(subject, loaded.publicKey, loaded.privateKey);
      this.publicKey = loaded.publicKey;
      this.vapidReady = true;
      this.logger.log('Persisted VAPID keys to database');
    } catch (error) {
      this.logger.warn(`Could not sync VAPID keys with database: ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  private initVapid() {
    const subject = this.config.get<string>('VAPID_SUBJECT')?.trim() || 'mailto:hello@bookitall.com';
    let publicKey = this.config.get<string>('VAPID_PUBLIC_KEY')?.trim() || '';
    let privateKey = this.config.get<string>('VAPID_PRIVATE_KEY')?.trim() || '';
    if (!publicKey || !privateKey) {
      const loaded = this.loadLocalVapid();
      publicKey = loaded.publicKey;
      privateKey = loaded.privateKey;
    }
    if (!publicKey || !privateKey) {
      this.logger.warn('Could not load VAPID keys — vendor phone alerts are off');
      return;
    }
    webpush.setVapidDetails(subject, publicKey, privateKey);
    this.publicKey = publicKey;
    this.vapidReady = true;
  }

  private loadLocalVapid() {
    const file = join(process.cwd(), LOCAL_VAPID_FILE);
    try {
      if (existsSync(file)) {
        const saved = JSON.parse(readFileSync(file, 'utf8')) as { publicKey?: string; privateKey?: string };
        if (saved.publicKey && saved.privateKey) return { publicKey: saved.publicKey, privateKey: saved.privateKey };
      }
    } catch {
      // generate a fresh pair below
    }
    const generated = webpush.generateVAPIDKeys();
    try {
      writeFileSync(file, JSON.stringify(generated));
    } catch (error) {
      this.logger.warn(`Could not persist local VAPID keys: ${error instanceof Error ? error.message : 'unknown'}`);
    }
    return generated;
  }

  private pushStatus(error: unknown) {
    if (error && typeof error === 'object' && 'statusCode' in error) {
      return Number((error as { statusCode: number }).statusCode);
    }
    return 0;
  }

  private pushBody(error: unknown) {
    if (error && typeof error === 'object' && 'body' in error) {
      return String((error as { body?: unknown }).body ?? '').slice(0, 200);
    }
    return '';
  }
}
