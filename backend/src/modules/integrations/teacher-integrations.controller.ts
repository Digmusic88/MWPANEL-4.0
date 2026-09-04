import { Controller, Get, Param, Query, Req, UseGuards } from "@nestjs/common";
import { Type } from "class-transformer";
import { IsInt, IsOptional, Matches, Max, Min } from "class-validator";
import { IntegrationApiKeyGuard } from "./integration-api-key.guard";
import { TeacherIntegrationResourcesService } from "./teacher-integration-resources.service";

class TeacherResourceQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "from debe usar YYYY-MM-DD" })
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "to debe usar YYYY-MM-DD" })
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

@Controller("secretaria/integrations/v1")
@UseGuards(IntegrationApiKeyGuard)
export class TeacherIntegrationsController {
  constructor(private readonly resources: TeacherIntegrationResourcesService) {}

  @Get("manifest")
  manifest(@Req() request: any) {
    return this.resources.manifest(request.integrationPrincipal);
  }

  @Get("me")
  me(@Req() request: any) {
    return this.resources.me(request.integrationPrincipal);
  }

  @Get("resources")
  list(@Req() request: any, @Query() query: TeacherResourceQueryDto) {
    return this.resources.listAll(request.integrationPrincipal, query);
  }

  @Get("resources/:resource")
  one(
    @Req() request: any,
    @Param("resource") resource: string,
    @Query() query: TeacherResourceQueryDto,
  ) {
    return this.resources.one(resource, request.integrationPrincipal, query);
  }
}
