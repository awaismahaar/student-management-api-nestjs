import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { StudentService } from './student.service';
import {
  BulkEnrollDto,
  CreateStudentDto,
  EnrollCourseDto,
  QueryStudentDto,
  UpdateStudentDto,
} from './dto/student.dto';
import { ResponseMessage } from 'src/common/decorators/response-message.decorator';
import { Role } from './schemas/student.schema';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';

interface AuthenticatedRequest extends Request {
  user: { userId: string; email: string; role: Role };
}

@Controller('student')
@UseGuards(JwtAuthGuard)
export class StudentController {
  constructor(private readonly studentsService: StudentService) {}

  // ══════════════════════════════════════════════════════════════════════════
  //  ADMIN — aggregate / analytics
  // ══════════════════════════════════════════════════════════════════════════

  @Get('stats/dashboard')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getDashboardStats() {
    return this.studentsService.getDashboardStats();
  }

  @Get('stats/leaderboard')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getLeaderboard(@Query('limit') limit?: string) {
    return this.studentsService.getLeaderboard(limit ? +limit : 10);
  }

  /** GET /students/stats/courses */
  @Get('stats/courses')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getCourseStats() {
    return this.studentsService.getCourseStats();
  }

  /** GET /students/search — advanced search with $facet */
  @Get('search')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  search(@Query() query: QueryStudentDto) {
    return this.studentsService.searchStudents(query);
  }

  // Admin CRUD routes
  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  findAll(@Query() query: QueryStudentDto) {
    return this.studentsService.findAll(query);
  }

  @Post('create')
  @ResponseMessage('Student created successfully')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateStudentDto) {
    return this.studentsService.create(dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.studentsService.remove(id);
  }

  @Patch(':id/toggle-status')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  toggleStatus(@Param('id') id: string) {
    return this.studentsService.toggleStatus(id);
  }

  // Shared routes
  @Get('me')
  getMe(@CurrentUser('userId') userId: string) {
    return this.studentsService.getMyProfile(userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const { userId, role } = req.user;
    if (role === Role.STUDENT && userId !== id) {
      // Students may only view their own record — service will guard this too
      return this.studentsService.getMyProfile(userId);
    }
    return this.studentsService.findOne(id);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStudentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const { userId, role } = req.user;
    return this.studentsService.update(id, dto, userId, role);
  }

  @Post(':id/enroll')
  @ResponseMessage('Enroll successfully')
  @HttpCode(HttpStatus.OK)
  enroll(
    @Param('id') id: string,
    @Body() dto: EnrollCourseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const { userId, role } = req.user;
    return this.studentsService.enrollCourse(id, dto, userId, role);
  }

  @Post(':id/enroll/bulk')
  @HttpCode(HttpStatus.OK)
  bulkEnroll(
    @Param('id') id: string,
    @Body() dto: BulkEnrollDto,
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: Role,
  ) {
    return this.studentsService.bulkEnroll(id, dto, userId, role);
  }

  @Delete(':id/enroll/:courseId')
  @ResponseMessage('Unenroll successfully')
  unenroll(
    @Param('id') id: string,
    @Param('courseId') courseId: string,
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: Role,
  ) {
    return this.studentsService.unenrollCourse(id, courseId, userId, role);
  }
}
