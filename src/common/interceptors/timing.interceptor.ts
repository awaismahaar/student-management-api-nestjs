import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { tap, Observable } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const now = Date.now();

    return next.handle().pipe(
      tap(() => {
        const delay = Date.now() - now;

        const request = context.switchToHttp().getRequest<Request>();
        const { method, originalUrl } = request;

        this.logger.log(`${method} ${originalUrl} - ${delay}ms`);
      }),
    );
  }
}
