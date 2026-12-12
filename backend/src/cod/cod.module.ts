import { Module } from '@nestjs/common';
import { CODController } from './cod.controller';
import { CODService } from './cod.service';

@Module({ controllers: [CODController], providers: [CODService], exports: [CODService] })
export class CODModule {}
