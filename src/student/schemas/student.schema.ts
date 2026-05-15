/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum Role {
  ADMIN = 'admin',
  STUDENT = 'student',
}

export type StudentDocument = Student & Document;

@Schema({
  timestamps: true, // auto createdAt / updatedAt
  toJSON: {
    virtuals: true,
    transform: (_doc, ret: any) => {
      ret.id = ret._id;
      delete ret._id;
      delete ret.firstName;
      delete ret.lastName;
      delete ret.__v;
      delete ret.password;
      return ret;
    },
  },
  toObject: {
    virtuals: true,
  },
}) // adds createdAt + updatedAt automatically
export class Student {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 50 })
  firstName!: string;

  @Prop({ required: true, trim: true, maxlength: 50 })
  lastName!: string;

  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  })
  email!: string;

  @Prop({ required: true, minlength: 8, select: false })
  password!: string;

  @Prop({ type: String, enum: Role, default: Role.STUDENT, index: true })
  role!: Role;

  @Prop({ type: [String], default: [] })
  enrolledCourses!: string[];

  @Prop({ type: Number, min: 0, max: 4, default: null })
  grade?: number | null;

  @Prop({ default: true, index: true })
  isActive!: boolean;

  @Prop({ type: Date, default: null })
  lastLoginAt!: Date | null;
}

export const StudentSchema = SchemaFactory.createForClass(Student);

// Virtual: fullName
StudentSchema.virtual('fullName').get(function (this: StudentDocument) {
  return `${this.firstName} ${this.lastName}`;
});

// Performance tip
// Compound indexes for common query patterns
StudentSchema.index({ email: 1 }); // fast login lookups
StudentSchema.index({ role: 1, isActive: 1 }); // admin list filter
StudentSchema.index({ firstName: 'text', lastName: 'text', email: 'text' }); // full-text search
StudentSchema.index({ grade: -1 }); // leaderboard / sorting
StudentSchema.index({ createdAt: -1 }); // latest first
StudentSchema.index({ enrolledCourses: 1 }); // course enrollment queries

// Pre-save hook: hash password only when modified
import * as bcrypt from 'bcrypt';

StudentSchema.pre('save', async function (this: StudentDocument) {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

// Instance method: compare password
StudentSchema.methods.comparePassword = async function (
  this: StudentDocument,
  plain: string,
): Promise<boolean> {
  return bcrypt.compare(plain, this.password);
};
