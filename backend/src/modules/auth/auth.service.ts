import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import type { SavedAddressRecord } from '../users/entities/user.entity';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { WalletService } from '../wallet/wallet.service';
import { FirebaseAuthService } from './firebase-auth.service';
import { GoogleAuthDto, PhoneAuthDto, RegisterDto, SavedAddressDto, UpdateProfileDto } from './dto/auth.dto';
import { REDIS_KEYS } from '../../common/constants/app.constants';
import { UserRole, UserStatus, isPanelRole } from '../../common/enums/user-role.enum';
import { normalizeMobile } from '../../common/utils/phone';
import { isPlaceholderEmail } from '../../common/utils/email';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly wallet: WalletService,
    private readonly firebaseAuth: FirebaseAuthService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.users.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const phoneTaken = await this.users.findByPhone(dto.phone);
    if (phoneTaken) {
      throw new ConflictException('This mobile number is already registered');
    }

    const role = dto.role ?? UserRole.CUSTOMER;
    if (isPanelRole(role)) {
      throw new UnauthorizedException('Cannot self-register as admin staff');
    }

    const user = await this.users.create({
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone,
      passwordHash: await bcrypt.hash(dto.password, 12),
      role,
      partnerType: dto.partnerType ?? null,
      businessName: dto.businessName ?? null,
      status: role === UserRole.CUSTOMER ? UserStatus.ACTIVE : UserStatus.PENDING_VERIFICATION,
    });
    await this.wallet.ensureWallet(user.id);
    return this.issueTokens(user.id, user.email, user.role);
  }

  async continueWithGoogle(dto: GoogleAuthDto) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone ? normalizeMobile(dto.phone) : '';
    if (!/^\d{10}$/.test(phone)) {
      throw new UnauthorizedException('Enter a 10-digit mobile number');
    }

    const byPhone = await this.users.findByPhone(phone);
    const byEmail = await this.users.findByEmail(email);

    if (byPhone && byEmail && byPhone.id !== byEmail.id) {
      await this.users.absorbUser(byPhone.id, byEmail.id);
    }

    let user = await this.users.findByPhone(phone);
    if (!user) {
      user = await this.users.findByEmail(email);
    }

    const fullName = dto.fullName?.trim() ?? '';
    if (!user && !fullName) {
      throw new UnauthorizedException('Enter your name');
    }

    if (!user) {
      user = await this.users.create({
        fullName,
        email,
        phone,
        passwordHash: await bcrypt.hash(`google:${email}:${Date.now()}`, 12),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
      });
      await this.wallet.ensureWallet(user.id);
    } else {
      if (isPanelRole(user.role)) {
        throw new UnauthorizedException('Admin staff must sign in at /admin/login');
      }
      if (user.status === UserStatus.SUSPENDED) {
        throw new UnauthorizedException('Account is suspended');
      }
      if (fullName) {
        user.fullName = fullName;
      }
      user.phone = phone;
      if (isPlaceholderEmail(user.email) || user.email === email) {
        user.email = email;
      }
      await this.users.save(user);
    }
    return this.issueTokens(user.id, user.email, user.role);
  }

  async phoneKnown(rawPhone: string) {
    const phone = normalizeMobile(rawPhone);
    if (!/^\d{10}$/.test(phone)) return { known: false };
    const user = await this.users.findByPhone(phone);
    return { known: Boolean(user) && !isPanelRole(user?.role) };
  }

  async continueWithPhone(dto: PhoneAuthDto) {
    const phone = normalizeMobile(dto.phone);
    if (!/^\d{10}$/.test(phone)) {
      throw new UnauthorizedException('Enter a 10-digit mobile number');
    }
    const fullName = dto.fullName?.trim() ?? '';
    const existing = await this.users.findByPhone(phone);
    if (!existing && !fullName) {
      throw new UnauthorizedException('Enter your name');
    }
    await this.assertPhoneVerified(phone, dto);

    let user = existing;
    if (!user) {
      try {
        user = await this.users.create({
          fullName,
          phone,
          passwordHash: await bcrypt.hash(`phone:${phone}:${Date.now()}`, 12),
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
        });
        await this.wallet.ensureWallet(user.id);
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        user = await this.users.findByPhone(phone);
        if (!user) throw error;
      }
    } else {
      if (isPanelRole(user.role)) {
        throw new UnauthorizedException('Admin staff must sign in at /admin/login');
      }
      if (user.status === UserStatus.SUSPENDED) {
        throw new UnauthorizedException('Account is suspended');
      }
      let dirty = false;
      if (fullName && user.fullName !== fullName) {
        user.fullName = fullName;
        dirty = true;
      }
      if (user.email && isPlaceholderEmail(user.email)) {
        user.email = null;
        dirty = true;
      }
      if (dirty) await this.users.save(user);
    }
    if (!user) {
      throw new UnauthorizedException('Could not sign in');
    }
    if (isPanelRole(user.role)) {
      throw new UnauthorizedException('Admin staff must sign in at /admin/login');
    }
    return this.issueTokens(user.id, user.email, user.role);
  }

  private async assertPhoneVerified(phone: string, dto: PhoneAuthDto) {
    const isProd = this.config.get<string>("NODE_ENV") === "production";
    const otp = dto.otp?.replace(/\D/g, "") ?? "";
    if (!isProd && otp === "123456") return;

    if (this.firebaseAuth.configured()) {
      if (!dto.idToken?.trim()) {
        throw new UnauthorizedException(
          isProd ? "Verify the OTP sent to your phone" : "Enter the test OTP 123456",
        );
      }
      const verifiedPhone = await this.firebaseAuth.verifiedPhoneFromIdToken(dto.idToken);
      if (verifiedPhone !== phone) {
        throw new UnauthorizedException("OTP was verified for a different number");
      }
      return;
    }
    throw new UnauthorizedException(isProd ? "Verify the OTP sent to your phone" : "Enter the test OTP 123456");
  }

  async login(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException('Account is suspended');
    }
    return this.issueTokens(user.id, user.email, user.role);
  }

  async refresh(userId: string, refreshToken: string) {
    const stored = await this.redis.get(REDIS_KEYS.refreshToken(userId));
    if (stored !== refreshToken) {
      try {
        const payload = await this.jwt.verifyAsync<{ id?: string; sub?: string }>(refreshToken, {
          secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        });
        const tokenUserId = payload.id ?? payload.sub;
        if (tokenUserId !== userId) {
          throw new UnauthorizedException('Invalid refresh token');
        }
      } catch {
        throw new UnauthorizedException('Invalid refresh token');
      }
    }
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Sign in again');
    }
    return this.issueTokens(user.id, user.email, user.role);
  }

  async logout(userId: string) {
    await this.redis.del(REDIS_KEYS.refreshToken(userId));
    await this.users.setOnline(userId, false);
    return { loggedOut: true };
  }

  async me(userId: string) {
    await this.users.setOnline(userId, true);
    const user = await this.users.getOrFail(userId);
    return this.users.toSafe(user);
  }

  async seen(userId: string) {
    await this.users.setOnline(userId, true);
    const user = await this.users.getOrFail(userId);
    return { lastSeenAt: user.lastSeenAt, isOnline: user.isOnline };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.users.getOrFail(userId);
    if (dto.nickname !== undefined) user.nickname = dto.nickname?.trim() || null;
    if (dto.email !== undefined) {
      const email = dto.email?.trim().toLowerCase() || null;
      if (email) {
        const taken = await this.users.findByEmail(email);
        if (taken && taken.id !== user.id) {
          throw new ConflictException('Email already registered');
        }
      }
      user.email = email;
    }
    if (dto.phone !== undefined) {
      const phone = dto.phone ? normalizeMobile(dto.phone) : null;
      if (phone) {
        const taken = await this.users.findByPhone(phone);
        if (taken && taken.id !== user.id) {
          throw new ConflictException('This mobile number is already registered');
        }
        user.phone = phone;
      }
    }
    if (dto.dateOfBirth !== undefined) {
      if (dto.dateOfBirth && new Date(`${dto.dateOfBirth}T00:00:00Z`) > new Date()) {
        throw new BadRequestException('Date of birth cannot be in the future');
      }
      user.dateOfBirth = dto.dateOfBirth || null;
    }
    if (dto.gender !== undefined) user.gender = dto.gender;
    if (dto.personalAddress !== undefined) user.personalAddress = dto.personalAddress?.trim() || null;
    if (dto.pincode !== undefined) user.pincode = dto.pincode || null;
    if (dto.addressLatitude !== undefined) user.addressLatitude = dto.addressLatitude;
    if (dto.addressLongitude !== undefined) user.addressLongitude = dto.addressLongitude;
    await this.users.save(user);
    return this.users.toSafe(user);
  }

  async updateAvatar(userId: string, filename: string) {
    const user = await this.users.getOrFail(userId);
    user.avatarUrl = `/uploads/avatars/${filename}`;
    await this.users.save(user);
    return this.users.toSafe(user);
  }

  private normalizeSavedAddress(dto: SavedAddressDto, id: string): SavedAddressRecord {
    const address = dto.address.trim();
    if (address.length < 3) {
      throw new BadRequestException('Enter a valid address');
    }
    return {
      id,
      label: dto.label,
      customLabel: dto.customLabel?.trim() || undefined,
      recipientName: dto.recipientName?.trim() || undefined,
      recipientPhone: dto.recipientPhone ? normalizeMobile(dto.recipientPhone) || undefined : undefined,
      houseNumber: dto.houseNumber?.trim() || undefined,
      landmark: dto.landmark?.trim() || undefined,
      state: dto.state?.trim() || undefined,
      pincode: dto.pincode?.replace(/\D/g, '').slice(0, 6) || undefined,
      address,
      lat: typeof dto.lat === 'number' && Number.isFinite(dto.lat) ? dto.lat : null,
      lng: typeof dto.lng === 'number' && Number.isFinite(dto.lng) ? dto.lng : null,
      isDefault: Boolean(dto.isDefault),
    };
  }

  async addSavedAddress(userId: string, dto: SavedAddressDto) {
    const user = await this.users.getOrFail(userId);
    const list = Array.isArray(user.savedAddresses) ? [...user.savedAddresses] : [];
    if (list.length >= 20) {
      throw new BadRequestException('You can save up to 20 addresses.');
    }
    const next = this.normalizeSavedAddress(dto, randomUUID());
    const makeDefault = next.isDefault || list.length === 0;
    const updated = makeDefault
      ? [{ ...next, isDefault: true }, ...list.map((item) => ({ ...item, isDefault: false }))]
      : [...list, { ...next, isDefault: false }];
    user.savedAddresses = updated;
    if (makeDefault && !user.personalAddress) {
      user.personalAddress = [next.houseNumber, next.address, next.state].filter(Boolean).join(', ');
      if (next.pincode) user.pincode = next.pincode;
      if (next.lat != null) user.addressLatitude = next.lat;
      if (next.lng != null) user.addressLongitude = next.lng;
    }
    await this.users.save(user);
    return this.users.toSafe(user);
  }

  async updateSavedAddress(userId: string, addressId: string, dto: SavedAddressDto) {
    const user = await this.users.getOrFail(userId);
    const list = Array.isArray(user.savedAddresses) ? [...user.savedAddresses] : [];
    const index = list.findIndex((item) => item.id === addressId);
    if (index === -1) {
      throw new NotFoundException('Saved address not found');
    }
    const next = this.normalizeSavedAddress(dto, addressId);
    const makeDefault = next.isDefault || list[index].isDefault;
    const updated = list.map((item, i) => {
      if (i === index) return { ...next, isDefault: Boolean(makeDefault) };
      return makeDefault ? { ...item, isDefault: false } : item;
    });
    user.savedAddresses = updated;
    await this.users.save(user);
    return this.users.toSafe(user);
  }

  async removeSavedAddress(userId: string, addressId: string) {
    const user = await this.users.getOrFail(userId);
    const list = Array.isArray(user.savedAddresses) ? user.savedAddresses : [];
    const filtered = list.filter((item) => item.id !== addressId);
    if (filtered.length === list.length) {
      throw new NotFoundException('Saved address not found');
    }
    if (filtered.length > 0 && !filtered.some((item) => item.isDefault)) {
      filtered[0] = { ...filtered[0], isDefault: true };
    }
    user.savedAddresses = filtered;
    await this.users.save(user);
    return this.users.toSafe(user);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.users.getOrFail(userId);
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('New password must be different');
    }
    await this.users.updatePassword(userId, await bcrypt.hash(newPassword, 12));
    return { updated: true };
  }

  private async issueTokens(userId: string, email: string | null, role: UserRole) {
    const payload = { id: userId, sub: userId, email: email || undefined, role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: (this.config.get<string>('JWT_ACCESS_TTL') ?? '15m') as '15m',
    });
    const refreshToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: (this.config.get<string>('JWT_REFRESH_TTL') ?? '7d') as '7d',
    });
    await this.redis.set(REDIS_KEYS.refreshToken(userId), refreshToken, 60 * 60 * 24 * 90);
    await this.users.setOnline(userId, true);
    const user = await this.users.getOrFail(userId);
    return {
      accessToken,
      refreshToken,
      user: this.users.toSafe(user),
    };
  }
}
