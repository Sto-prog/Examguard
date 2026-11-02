import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InstitutionsService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}
  async current() {
    const slug = this.config.get<string>('INSTITUTION_SLUG');
    const institution = await this.prisma.institution.findFirst({
      where: { isActive: true, ...(slug ? { slug } : {}) },
      select: { id: true, name: true, slug: true, emailDomain: true },
    });
    if (!institution) throw new NotFoundException('Institution has not been configured.');
    return institution;
  }
}
