export type MessageType = string | string[];

// Base structure
export interface BaseResponse {
  success: boolean;
  message: MessageType;
  statusCode: number;
}

// Success Response
export interface SuccessResponse<T = unknown> extends BaseResponse {
  success: true;
  data: T;
}

// Error Response
export interface ErrorResponse extends BaseResponse {
  success: false;
  path?: string;
  method?: string;
  timestamp: string;
}

// Union Type
export type ApiResponse<T = unknown> = SuccessResponse<T> | ErrorResponse;
