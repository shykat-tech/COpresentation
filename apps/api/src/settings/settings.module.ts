import { Controller, Get, Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AiService } from '../ai/ai.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly ai: AiService) {}

  /**
   * AI provider settings. Changing provider/model is locked for now; it will open
   * to admins once roles land (milestone: permissions).
   */
  @Get('ai')
  aiSettings() {
    return {
      provider: 'anthropic',
      providerName: 'Claude API',
      model: this.ai.model,
      connected: this.ai.configured,
      locked: true,
      lockedReason: 'Only admins will be able to change the AI provider or model.',
    };
  }
}

@Module({
  imports: [AiModule],
  controllers: [SettingsController],
})
export class SettingsModule {}
