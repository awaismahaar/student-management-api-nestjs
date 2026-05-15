import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Role } from '../schemas/student.schema';

// Create Student (Admin only)
export class CreateStudentDto {
  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @IsEmail()
  @Transform(({ value }: { value: string }) => value.toLowerCase().trim())
  email!: string;

  @IsString()
  @MinLength(8)
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/,
    {
      message:
        'Password must be at least 8 characters long and contain uppercase, lowercase, numbers, and special characters.',
    },
  )
  password!: string;

  @IsEnum(Role)
  @IsOptional()
  role?: Role; // defaults to Role.STUDENT

  @IsNumber()
  @Min(0)
  @Max(4)
  @IsOptional()
  grade?: number;
}

// Update Student
export class UpdateStudentDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @MinLength(8)
  @IsOptional()
  @MinLength(8)
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/,
    {
      message:
        'Password must be at least 8 characters long and contain uppercase, lowercase, numbers, and special characters.',
    },
  )
  password?: string;

  @IsNumber()
  @Min(0)
  @Max(4)
  @IsOptional()
  grade?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

// Query / filter students (Admin)
export class QueryStudentDto {
  @IsString()
  @IsOptional()
  search?: string; // full-text across name + email

  @IsEnum(Role)
  @IsOptional()
  role?: Role;

  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  isActive?: boolean;

  @IsString()
  @IsOptional()
  @IsIn(['firstName', 'lastName', 'email', 'grade', 'createdAt'])
  sortBy?: string;

  @IsString()
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @IsNumber()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @IsNumber()
  @Min(1)
  @Max(100)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @IsString()
  @IsOptional()
  courseId?: string; // filter by enrolled course

  @IsNumber()
  @Min(0)
  @Max(4)
  @IsOptional()
  @Type(() => Number)
  minGrade?: number;

  @IsNumber()
  @Min(0)
  @Max(4)
  @IsOptional()
  @Type(() => Number)
  maxGrade?: number;
}

// Enroll / unenroll
export class EnrollCourseDto {
  @IsString()
  @IsNotEmpty()
  courseId!: string;
}

// Bulk enroll
export class BulkEnrollDto {
  @IsArray()
  @IsString({ each: true })
  courseIds!: string[];
}
