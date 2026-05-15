import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { Model } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  Role,
  Student,
  StudentDocument,
} from 'src/student/schemas/student.schema';
import { PayloadJWT } from 'src/types/user.type';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private config: ConfigService,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.secret')!,
    });
  }

  async validate(payload: PayloadJWT) {
    // Re-validate against DB on every request — catches deactivated accounts
    const user = await this.studentModel
      .findById(payload.sub)
      .select('_id email role isActive')
      .lean();

    if (!user || (user.role === Role.STUDENT && !user.isActive)) {
      throw new UnauthorizedException('Account not found or deactivated');
    }
    return {
      userId: String(user._id),
      email: user.email,
      role: user.role,
    };
  }
}
