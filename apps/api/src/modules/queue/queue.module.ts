import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { QueueGateway } from './queue.gateway';
import { QueueService } from './queue.service';
import { QueueController } from './queue.controller';

@Global()
@Module({
  imports: [ConfigModule, JwtModule.register({})],
  controllers: [QueueController],
  providers: [QueueGateway, QueueService],
  exports: [QueueGateway, QueueService],
})
export class QueueModule {}
