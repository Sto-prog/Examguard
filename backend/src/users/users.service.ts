import { Injectable, NotFoundException } from '@nestjs/common';
import { AccountStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, fullName: true, role: true, status: true,
        student: { select: { registrationNumber: true, yearOfStudy: true, programme: { select: { id: true, name: true, school: { select: { id: true, name: true } } } } } },
        lecturer: { select: { staffNumber: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  pendingLecturers(institutionId: string) {
    return this.prisma.user.findMany({
      where: { institutionId, role: Role.LECTURER, status: AccountStatus.PENDING },
      select: { id: true, email: true, fullName: true, createdAt: true, lecturer: { select: { staffNumber: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async setLecturerStatus(institutionId: string, userId: string, status: AccountStatus.ACTIVE | AccountStatus.SUSPENDED) {
    const result = await this.prisma.user.updateMany({
      where: { id: userId, institutionId, role: Role.LECTURER },
      data: { status },
    });
    if (!result.count) throw new NotFoundException('Lecturer account not found.');
    return this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, fullName: true, status: true } });
  }
}
