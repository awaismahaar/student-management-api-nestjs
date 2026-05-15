/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  BulkEnrollDto,
  CreateStudentDto,
  EnrollCourseDto,
  QueryStudentDto,
  UpdateStudentDto,
} from './dto/student.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Role, Student, StudentDocument } from './schemas/student.schema';
import { Model, PipelineStage, Types } from 'mongoose';

@Injectable()
export class StudentService {
  constructor(
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
  ) {}

  // Reusable helper
  private sanitize(doc: any) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, __v, _id, ...rest } = doc;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return { id: _id, ...rest };
  }

  // Admin: list all students with optional filter + pagination

  async findAll(query: QueryStudentDto) {
    const {
      search,
      role,
      isActive,
      courseId,
      minGrade,
      maxGrade,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      page = 1,
      limit = 10,
    } = query;

    const filter: Record<string, any> = {};
    // Full-text search via $text index
    if (search) {
      filter.$text = { $search: search };
    }

    if (role !== undefined) filter.role = role;
    if (isActive !== undefined) filter.isActive = isActive;
    if (courseId) filter.enrolledCourses = courseId;

    if (minGrade !== undefined || maxGrade !== undefined) {
      filter.grade = {};
      if (minGrade !== undefined) filter.grade.$gte = minGrade;
      if (maxGrade !== undefined) filter.grade.$lte = maxGrade;
    }

    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, any> = {};
    if (search) sort.score = { $meta: 'textScore' }; // relevance sort
    sort[sortBy] = sortDir;

    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.studentModel
        .find(filter, search ? { score: { $meta: 'textScore' } } : {})
        .select('-password')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.studentModel.countDocuments(filter),
    ]);

    return {
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  // Get single student

  async findOne(id: string) {
    this.validateObjectId(id);
    const student = await this.studentModel.findById(id);
    if (!student) throw new NotFoundException(`Student #${id} not found`);
    return student.toJSON();
  }

  // Admin: create student
  async create(dto: CreateStudentDto) {
    const exists = await this.studentModel.exists({ email: dto.email });
    if (exists) throw new ConflictException('Email already registered');

    const student = await this.studentModel.create(dto);
    return student.toJSON();
  }

  // Admin can update anyone; Student can only update themselves
  async update(
    targetId: string,
    dto: UpdateStudentDto,
    requesterId: string,
    requesterRole: Role,
  ) {
    this.validateObjectId(targetId);
    const target = await this.studentModel.findById(targetId);
    if (!target) throw new NotFoundException(`Student #${targetId} not found`);

    if (requesterRole === Role.STUDENT && requesterId !== targetId) {
      throw new ForbiddenException('You can only edit your own profile');
    }
    if (dto.email && dto.email !== target.email) {
      const clash = await this.studentModel.findOne({ email: dto.email });
      if (clash) throw new ConflictException('Email already taken');
    }

    // Hash password through pre-save only if we use save()
    if (dto.password) dto.password = await bcrypt.hash(dto.password, 10);

    const updated = await this.studentModel.findByIdAndUpdate(
      targetId,
      { $set: dto },
      { new: true, runValidators: true },
    );
    return updated?.toJSON();
  }

  // Admin only: delete student

  async remove(id: string) {
    this.validateObjectId(id);
    const student = await this.studentModel.findByIdAndDelete(id);
    if (!student) throw new NotFoundException(`Student #${id} not found`);
    return { message: `Student #${id} deleted successfully` };
  }

  // Admin only: toggle active/inactive

  async toggleStatus(id: string) {
    this.validateObjectId(id);
    const student = await this.studentModel.findById(id);
    if (!student) throw new NotFoundException(`Student #${id} not found`);
    student.isActive = !student.isActive;
    await student.save();
    return student.toJSON();
  }

  // Enroll in course
  // Admin can enroll any student; student can enroll themselves

  async enrollCourse(
    targetId: string,
    dto: EnrollCourseDto,
    requesterId: string,
    requesterRole: Role,
  ) {
    this.validateObjectId(targetId);
    this.checkOwnership(targetId, requesterId, requesterRole, 'enroll');

    const updated = await this.studentModel.findByIdAndUpdate(
      targetId,
      { $addToSet: { enrolledCourses: dto.courseId } }, // $addToSet = no duplicates
      { new: true },
    );

    if (!updated) throw new NotFoundException(`Student #${targetId} not found`);
    return;
  }

  async unenrollCourse(
    targetId: string,
    courseId: string,
    requesterId: string,
    requesterRole: Role,
  ) {
    this.validateObjectId(targetId);
    this.checkOwnership(targetId, requesterId, requesterRole, 'unenroll');

    const updated = await this.studentModel.findByIdAndUpdate(
      targetId,
      { $pull: { enrolledCourses: courseId } },
      { new: true },
    );

    if (!updated) throw new NotFoundException(`Student #${targetId} not found`);
    return;
  }

  async bulkEnroll(
    targetId: string,
    dto: BulkEnrollDto,
    requesterId: string,
    requesterRole: Role,
  ) {
    this.validateObjectId(targetId);
    this.checkOwnership(targetId, requesterId, requesterRole, 'bulk-enroll');

    const updated = await this.studentModel.findByIdAndUpdate(
      targetId,
      { $addToSet: { enrolledCourses: { $each: dto.courseIds } } },
      { new: true },
    );

    if (!updated) throw new NotFoundException(`Student #${targetId} not found`);
    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  AGGREGATION PIPELINES
  // ══════════════════════════════════════════════════════════════════════════

  /** Dashboard metrics — counts, avg grade, top courses */
  async getDashboardStats() {
    const pipeline: PipelineStage[] = [
      {
        $facet: {
          // 1. Global counts
          overview: [
            {
              $group: {
                // groupBy

                _id: null, // if write "_id" then not same field in all documents
                totalStudents: { $sum: 1 },
                activeStudents: { $sum: { $cond: ['$isActive', 1, 0] } },
                avgGrade: { $avg: '$grade' },
                totalEnrolled: { $sum: { $size: '$enrolledCourses' } },
              },
            },
            { $project: { _id: 0 } }, // 0: exclude _id from output data
          ],

          // 2. Breakdown by role
          byRole: [
            { $group: { _id: '$role', count: { $sum: 1 } } },
            { $project: { role: '$_id', count: 1, _id: 0 } }, // rename _id with role
          ],

          // 3. Grade distribution buckets (0-1, 1-2, 2-3, 3-4)
          // buckets works on only numbers not null value
          gradeDistribution: [
            { $match: { grade: { $ne: null } } }, // filter $ne = null
            {
              $bucket: {
                groupBy: '$grade',
                boundaries: [0, 1, 2, 3, 4],
                default: 'ungraded',
                output: { count: { $sum: 1 }, avgGrade: { $avg: '$grade' } },
              },
            },
          ],

          // 4. Top 10 most popular courses
          topCourses: [
            { $unwind: '$enrolledCourses' },
            { $group: { _id: '$enrolledCourses', enrolled: { $sum: 1 } } },
            { $sort: { enrolled: -1 } },
            { $limit: 10 },
            { $project: { courseId: '$_id', enrolled: 1, _id: 0 } },
          ],

          // 5. Registrations per month (last 12 months)
          monthlyRegistrations: [
            {
              $match: {
                createdAt: {
                  $gte: new Date(
                    new Date().setFullYear(new Date().getFullYear() - 1),
                  ),
                },
              },
            },
            {
              $group: {
                _id: {
                  year: { $year: '$createdAt' },
                  month: { $month: '$createdAt' },
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { '_id.year': 1, '_id.month': 1 } },
            {
              $project: {
                _id: 0,
                period: {
                  $concat: [
                    { $toString: '$_id.year' },
                    '-',
                    { $toString: '$_id.month' },
                  ],
                },
                count: 1,
              },
            },
          ],
        },
      },
    ];

    const [result] = await this.studentModel.aggregate(pipeline);
    return {
      overview: result.overview[0] ?? {},
      byRole: result.byRole,
      gradeDistribution: result.gradeDistribution,
      topCourses: result.topCourses,
      monthlyRegistrations: result.monthlyRegistrations,
    };
  }

  /** Grade leaderboard — top N students with rank */
  async getLeaderboard(limit = 10) {
    const pipeline: PipelineStage[] = [
      { $match: { grade: { $ne: null }, isActive: true, role: Role.STUDENT } },
      { $sort: { grade: -1, firstName: 1 } },
      { $limit: limit },
      {
        $project: {
          _id: 1,
          firstName: 1,
          lastName: 1,
          email: 1,
          grade: 1,
          enrolledCourses: { $size: '$enrolledCourses' },
        },
      },
      {
        $setWindowFields: {
          sortBy: { grade: -1 },
          output: {
            rank: { $rank: {} },
          },
        },
      },
    ];

    return this.studentModel.aggregate(pipeline);
  }

  /** Course enrollment stats: how many students per course */
  async getCourseStats() {
    const pipeline: PipelineStage[] = [
      {
        $unwind: {
          path: '$enrolledCourses',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $group: {
          _id: '$enrolledCourses',
          totalStudents: { $sum: 1 },
          avgGrade: { $avg: '$grade' },
          activeStudents: { $sum: { $cond: ['$isActive', 1, 0] } },
          studentIds: { $push: '$_id' },
        },
      },
      { $sort: { totalStudents: -1 } },
      {
        $project: {
          _id: 0,
          courseId: '$_id',
          totalStudents: 1,
          activeStudents: 1,
          avgGrade: { $round: ['$avgGrade', 2] },
          studentIds: 1,
        },
      },
    ];

    return this.studentModel.aggregate(pipeline);
  }

  /** Advanced paginated search with $facet (data + total in 1 query) */
  async searchStudents(query: QueryStudentDto) {
    const {
      search,
      role,
      isActive,
      courseId,
      minGrade,
      maxGrade,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      page = 1,
      limit = 10,
    } = query;

    const matchStage: Record<string, any> = {};
    if (role !== undefined) matchStage.role = role;
    if (isActive !== undefined) matchStage.isActive = isActive;
    if (courseId) matchStage.enrolledCourses = courseId;
    if (minGrade !== undefined || maxGrade !== undefined) {
      matchStage.grade = {};
      if (minGrade !== undefined) matchStage.grade.$gte = minGrade;
      if (maxGrade !== undefined) matchStage.grade.$lte = maxGrade;
    }

    const pipeline: PipelineStage[] = [];

    // Text search must come first
    if (search) {
      pipeline.push({ $match: { $text: { $search: search } } });
      pipeline.push({ $addFields: { score: { $meta: 'textScore' } } });
    }

    if (Object.keys(matchStage).length) {
      pipeline.push({ $match: matchStage });
    }

    pipeline.push({
      $facet: {
        data: [
          {
            $sort: {
              [search ? 'score' : sortBy]: sortOrder === 'asc' ? 1 : -1,
            },
          },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { password: 0 } },
        ],
        total: [{ $count: 'count' }],
      },
    });

    const [result] = await this.studentModel.aggregate(pipeline);
    const total = result.total[0]?.count ?? 0;

    return {
      data: result.data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  //  INTERNAL (used by AuthService)

  /* async findByEmailWithPassword(
    email: string,
  ): Promise<StudentDocument | null> {
    return this.studentModel.findOne({ email }).select('+password');
  } */

  async getMyProfile(id: string) {
    return this.findOne(id);
  }

  //  HELPERS

  private validateObjectId(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`Invalid ID format: ${id}`);
    }
  }

  private checkOwnership(
    targetId: string,
    requesterId: string,
    role: Role,
    action: string,
  ) {
    if (role === Role.STUDENT && requesterId !== targetId) {
      throw new ForbiddenException(`You can only ${action} for yourself`);
    }
  }
}
