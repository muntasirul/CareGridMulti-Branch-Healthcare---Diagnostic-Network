import { Controller, Get, Param, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../../common/decorators/auth.decorators';

@ApiTags('Branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List all active CareGrid diagnostic & healthcare branches' })
  async listBranches() {
    return this.prisma.branch.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
  }

  @Public()
  @Get(':code')
  @ApiOperation({ summary: 'Retrieve branch details by branch code (e.g., DHK-01)' })
  async getBranch(@Param('code') code: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!branch) {
      throw new NotFoundException(`Branch ${code} not found.`);
    }
    return branch;
  }
}
