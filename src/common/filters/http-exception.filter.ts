import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorResponse } from 'src/types/api-response.type';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();

    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';

    // Check if it's HttpException
    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();

      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
      } else if (this.isErrorResponse(res)) {
        // SAFE ACCESS
        message = res.message ?? message;
      }
    }

    response.status(statusCode).json({
      success: false,
      statusCode,
      path: request.url,
      method: request.method,
      message,
      timestamp: new Date().toISOString(),
    });
  }

  // Type Guard (IMPORTANT)
  private isErrorResponse(res: unknown): res is ErrorResponse {
    return typeof res === 'object' && res !== null;
  }
}
