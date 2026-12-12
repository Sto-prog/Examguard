import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ExamCryptoService } from './exam-crypto.service';
import { HmacExamGuard } from './hmac-request.guard';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [ExamCryptoService, HmacExamGuard, AuthRateLimitGuard],
  exports: [ExamCryptoService, HmacExamGuard, AuthRateLimitGuard],
})
export class SecurityModule {}
