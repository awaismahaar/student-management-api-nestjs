import { NestFactory, Reflector } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { TimingInterceptor } from './common/interceptors/timing.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const reflector = app.get(Reflector);
  const configService = app.get(ConfigService);

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new ResponseInterceptor(reflector),
    new TimingInterceptor(),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, //Removes extra fields not in DTO
      forbidNonWhitelisted: true, //Throws error instead of removing
      transform: true,
    }),
  );
  const port = configService.get<number>('port')!;
  await app.listen(port);
}
void bootstrap();
