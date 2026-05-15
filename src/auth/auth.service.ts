import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { LoginDto } from './dto/login.dto';
import {
  Role,
  Student,
  StudentDocument,
} from 'src/student/schemas/student.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  RefreshToken,
  RefreshTokenDocument,
} from './schemas/refresh-token.schema';
import { ConfigService } from '@nestjs/config';
import { ChangePasswordDto } from './dto/refresh-token.dto';
import { PayloadJWT, RefreshMetadata } from 'src/types/user.type';

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(RefreshToken.name)
    private readonly refreshTokenModel: Model<RefreshTokenDocument>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  // Login
  async login(dto: LoginDto, meta: RefreshMetadata) {
    const student = await this.studentModel
      .findOne({ email: dto.email })
      .select('+password');

    if (!student) {
      throw new UnauthorizedException('User not exist!');
    }
    if (student.role === Role.STUDENT && !student.isActive)
      throw new UnauthorizedException('Account is disabled');

    const isMatch = await bcrypt.compare(dto.password, student.password);

    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Update lastLoginAt
    await this.studentModel.findByIdAndUpdate(student._id, {
      lastLoginAt: new Date(),
    });

    const tokens = await this.generateTokenPair(student);

    await this.storeRefreshToken(
      student._id.toString(),
      tokens.refreshToken,
      meta,
    );

    return {
      ...tokens,
      user: {
        id: student._id,
        firstName: student.firstName,
        lastName: student.lastName,
        email: student.email,
        role: student.role,
      },
    };
  }

  // Refresh access token
  async refresh(rawRefreshToken: string) {
    let payload: PayloadJWT;
    try {
      payload = this.jwtService.verify(rawRefreshToken, {
        secret: this.config.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const hashed = this.hashToken(rawRefreshToken);
    const stored = await this.refreshTokenModel.findOne({
      userId: payload.sub,
      token: hashed,
      isRevoked: false,
    });

    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token revoked or expired');
    }

    const student = await this.studentModel.findById(payload.sub).lean();
    if (!student || (student.role === Role.STUDENT && !student.isActive)) {
      throw new UnauthorizedException('Account not found or disabled');
    }

    // Rotate: revoke old, issue new
    await this.refreshTokenModel.findByIdAndUpdate(stored._id, {
      isRevoked: true,
    });
    const tokens = await this.generateTokenPair(student);
    await this.storeRefreshToken(String(student._id), tokens.refreshToken, {
      ip: stored.ipAddress,
      userAgent: stored.userAgent,
    });

    return tokens;
  }

  // Logout (revoke refresh token)
  async logout(userId: string, rawRefreshToken?: string) {
    if (rawRefreshToken) {
      const hashed = this.hashToken(rawRefreshToken);
      await this.refreshTokenModel.findOneAndUpdate(
        { userId, token: hashed },
        { isRevoked: true },
      );
    } else {
      // Revoke all sessions for this user
      await this.refreshTokenModel.updateMany({ userId }, { isRevoked: true });
    }
    return;
  }

  // Change password
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const student = await this.studentModel
      .findById(userId)
      .select('+password');
    if (!student) throw new NotFoundException('Student not found');

    const valid = await bcrypt.compare(dto.currentPassword, student.password);
    if (!valid)
      throw new UnauthorizedException('Current password is incorrect');

    student.password = dto.newPassword; // pre-save hook re-hashes
    await student.save();

    // Revoke all refresh tokens — force re-login everywhere
    await this.refreshTokenModel.updateMany({ userId }, { isRevoked: true });

    return { message: 'Password changed successfully' };
  }

  // Get active sessions
  async getSessions(userId: string) {
    return this.refreshTokenModel
      .find({ userId, isRevoked: false, expiresAt: { $gt: new Date() } })
      .select('-token')
      .sort({ createdAt: -1 })
      .lean();
  }

  // Private helpers
  private async generateTokenPair(student: StudentDocument) {
    const payload: PayloadJWT = {
      sub: student._id.toString(),
      email: student.email,
      role: student.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.config.get('jwt.secret'),
        expiresIn: this.config.get('jwt.expiresIn'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.config.get('jwt.refreshSecret'),
        expiresIn: this.config.get('jwt.refreshExpiresIn'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async storeRefreshToken(
    userId: string,
    rawToken: string,
    meta: RefreshMetadata,
  ) {
    const expiresInMs = parseDuration(
      this.config.get('jwt.refreshExpiresIn', '30d'),
    );

    await this.refreshTokenModel.create({
      userId,
      token: this.hashToken(rawToken),
      expiresAt: new Date(Date.now() + expiresInMs),
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

/** Convert "7d", "30d", "1h" etc. to milliseconds */
function parseDuration(dur: string): number {
  const units: Record<string, number> = {
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  const match = dur.match(/^(\d+)([smhd])$/);
  if (!match) return 7 * 86_400_000;
  return parseInt(match[1]) * units[match[2]];
}

// For Guards later
/*  validateUserById(id: string) {
    return this.studentsService.findOne(id);
  } */
