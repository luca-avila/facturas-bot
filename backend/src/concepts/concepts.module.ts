import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ConceptsController } from './concepts.controller.js';
import { ConceptsService } from './concepts.service.js';

@Module({
  imports: [AuditModule],
  controllers: [ConceptsController],
  providers: [ConceptsService],
})
export class ConceptsModule {}
