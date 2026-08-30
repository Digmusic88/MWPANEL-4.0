import { Controller, Get, Patch, Post, Put, Param, Query, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { RubricCriterionKnowledgeService } from './services/rubric-criterion-knowledge.service';
import {
  ReplaceRubricCriterionLinksDto, SuggestRubricCriterionKnowledgeDto,
  SuggestRubricDto, ReplaceRubricLinksDto,
} from './dto/rubric-criterion-knowledge.dto';

@ApiTags('Rúbrica: criterios↔saberes')
@Controller('rubric-criterion-knowledge')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RubricCriterionKnowledgeController {
  constructor(private readonly service: RubricCriterionKnowledgeService) {}

  @Get('subjects/:subjectId/basic-knowledge')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  listBySubject(@Param('subjectId') subjectId: string, @Query('rubricId') rubricId?: string) {
    return this.service.listBasicKnowledgeForSubject(subjectId, rubricId);
  }

  @Get('subjects-with-knowledge')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  subjectsWithKnowledge() {
    return this.service.listSubjectsWithKnowledge();
  }

  @Post('rubrics/:rubricId/suggest-all')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  suggestAll(@Param('rubricId') rubricId: string, @Body() dto: SuggestRubricDto) {
    return this.service.suggestForRubric(rubricId, dto.subjectId);
  }

  @Put('rubrics/:rubricId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  replaceAll(@Param('rubricId') rubricId: string, @Body() dto: ReplaceRubricLinksDto, @Request() req: any) {
    return this.service.replaceLinksForRubric(rubricId, dto.links, req.user.id, dto.weights);
  }

  @Get(':criterionId/detail')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  getDetailForCriterion(@Param('criterionId') criterionId: string) {
    return this.service.getDetailForCriterion(criterionId);
  }

  @Get(':criterionId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  getForCriterion(@Param('criterionId') criterionId: string) {
    return this.service.getConfirmedForCriterion(criterionId);
  }

  @Patch(':criterionId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  replaceLinks(@Param('criterionId') criterionId: string, @Body() dto: ReplaceRubricCriterionLinksDto, @Request() req) {
    return this.service.replaceLinks(criterionId, dto.basicKnowledgeIds, req.user.id);
  }

  @Post(':criterionId/suggest')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  suggest(@Param('criterionId') criterionId: string, @Body() dto: SuggestRubricCriterionKnowledgeDto) {
    return this.service.suggestForCriterion(dto.subjectId, dto.description);
  }
}
