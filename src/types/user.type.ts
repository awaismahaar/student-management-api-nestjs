import { Role } from 'src/student/schemas/student.schema';

export type User = {
  id: number;
  name: string;
  email: string;
  password: string;
  role: Role;
};

export type PayloadJWT = {
  sub: string;
  email: string;
  role: Role;
};

export type RefreshMetadata = { ip: string; userAgent: string };
